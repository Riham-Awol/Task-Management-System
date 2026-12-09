import { prisma } from "@/lib/db";
import { AppError, NotFoundError } from "@/lib/errors";
import { requirePerm } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { normalizeName, normalizeEmail } from "@/lib/cost/normalize";
import { parseCSV, validateImport, dedupeKey } from "@/lib/cost/imports";
import { D } from "@/lib/calc/money";
import { baseConverter, seesAll } from "./common";
import { supplierByName } from "./spend";

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const XLSX_MAGIC = [0x50, 0x4b, 0x03, 0x04]; // zip

/** Turn an uploaded file (Buffer) into a table of cells. Only CSV and XLSX are accepted. */
export async function readTable(filename, buffer) {
  if (!buffer?.length) throw new AppError("The file is empty.");
  if (buffer.length > MAX_IMPORT_BYTES) throw new AppError("File is larger than 5 MB. Split it into smaller files.");
  const lower = String(filename).toLowerCase();
  if (lower.endsWith(".xlsx")) {
    if (!XLSX_MAGIC.every((b, i) => buffer[i] === b)) throw new AppError("This is not a valid .xlsx file.");
    const { default: readXlsx } = await import("read-excel-file/node");
    try {
      const rows = await readXlsx(buffer);
      return rows.map((r) => r.map((c) => (c === null ? "" : c instanceof Date ? c : String(c)))).filter((r) => r.some((c) => String(c).trim() !== ""));
    } catch {
      throw new AppError("Could not read the spreadsheet. Save it as .xlsx or CSV and try again.");
    }
  }
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    const text = buffer.toString("utf8");
    if (text.includes("\u0000")) throw new AppError("This does not look like a text CSV file.");
    return parseCSV(text);
  }
  throw new AppError("Upload a .csv or .xlsx file.");
}

async function existingKeys(ctx, type) {
  const o = ctx.orgId;
  const keys = new Set();
  const add = (k) => k && keys.add(k);
  switch (type) {
    case "TRANSACTIONS": {
      const since = new Date(Date.now() - 3 * 365 * 86400000);
      const rows = await prisma.spendTransaction.findMany({ where: { orgId: o, deletedAt: null, date: { gte: since } }, select: { date: true, amount: true, currency: true, description: true, reference: true, supplier: { select: { name: true } } } });
      for (const r of rows) {
        if (r.reference) add(`ref:${r.reference.toLowerCase()}`);
        add(dedupeKey("TRANSACTIONS", { date: r.date.toISOString().slice(0, 10), amount: D(r.amount).toFixed(2), currency: r.currency, supplier: r.supplier?.name, description: r.description }));
      }
      break;
    }
    case "SUPPLIERS":
      for (const s of await prisma.supplier.findMany({ where: { orgId: o, deletedAt: null }, select: { name: true } })) add(dedupeKey(type, s));
      break;
    case "SUBSCRIPTIONS":
      for (const s of await prisma.subscription.findMany({ where: { orgId: o, status: "ACTIVE" }, select: { name: true, vendor: true, department: { select: { name: true } } } })) add(dedupeKey(type, { ...s, department: s.department?.name }));
      break;
    case "EMPLOYEES":
      // Existing people are UPDATED by an import (e.g. status → TERMINATED), not duplicated.
      break;
    case "LICENSES":
      for (const l of await prisma.subscriptionLicense.findMany({ where: { subscription: { orgId: o }, removedAt: null, lastActiveAt: null }, select: { assigneeEmail: true, subscription: { select: { name: true } } } })) add(dedupeKey(type, { email: l.assigneeEmail, subscription: l.subscription.name }));
      break;
    case "BUDGETS":
      for (const b of await prisma.costBudget.findMany({ where: { orgId: o }, select: { name: true, periodStart: true } })) add(dedupeKey(type, { name: b.name, period_start: b.periodStart.toISOString().slice(0, 10) }));
      break;
  }
  return keys;
}

/** Validate a file and store a PREVIEW job. Nothing is written to cost data yet. */
export async function previewImport(ctx, { type, filename, buffer }) {
  requirePerm(ctx, "cost.manage");
  if (!seesAll(ctx)) throw new AppError("Imports need organization-wide cost access.");
  const table = await readTable(filename, buffer);
  if (table.length < 2) throw new AppError("The file needs a header row and at least one data row.");
  const currencies = [ctx.org.baseCurrency, ...(await prisma.exchangeRate.findMany({ where: { orgId: ctx.orgId }, distinct: ["currency"], select: { currency: true } })).map((r) => r.currency)];
  const result = validateImport(type, table, { currencies, existingKeys: await existingKeys(ctx, type) });
  if (result.missing.length) throw new AppError(`Missing required column(s): ${result.missing.join(", ")}. Download the template to see the expected headers.`);
  if (result.tooMany) throw new AppError("Too many rows (max 5,000 per file). Split the file.");
  const rows = result.rows.map((r) => ({ ...r, data: Object.fromEntries(Object.entries(r.data).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])) }));
  const job = await prisma.importJob.create({
    data: {
      orgId: ctx.orgId, type, filename: String(filename).slice(0, 200), status: "PREVIEW", createdById: ctx.userId,
      totalRows: rows.length, errorRows: rows.filter((r) => r.errors.length).length, duplicateRows: rows.filter((r) => r.duplicateOf).length,
      validRows: rows.filter((r) => !r.errors.length && !r.duplicateOf).length,
      rows: { rows, unknownColumns: result.unknown },
    },
  });
  return job;
}

export async function cancelImport(ctx, id) {
  requirePerm(ctx, "cost.manage");
  const job = await prisma.importJob.findFirst({ where: { id, orgId: ctx.orgId, status: "PREVIEW" } });
  if (!job) throw new NotFoundError("Import not found.");
  await prisma.importJob.update({ where: { id }, data: { status: "CANCELLED" } });
}

/** Commit the valid, non-duplicate rows of a preview. Rows with errors are never imported. */
export async function commitImport(ctx, { id, includeDuplicates = false }) {
  requirePerm(ctx, "cost.manage");
  const job = await prisma.importJob.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!job) throw new NotFoundError("Import not found.");
  if (job.status !== "PREVIEW") throw new AppError("This import was already committed or cancelled.");
  const rows = job.rows.rows.filter((r) => !r.errors.length && (includeDuplicates || !r.duplicateOf));
  if (!rows.length) throw new AppError("There are no valid rows to import.");
  const [depts, branches] = await Promise.all([prisma.department.findMany({ where: { orgId: ctx.orgId } }), prisma.branch.findMany({ where: { orgId: ctx.orgId } })]);
  const deptByName = new Map(depts.map((d) => [normalizeName(d.name), d.id]));
  const branchByName = new Map(branches.map((b) => [normalizeName(b.name), b.id]));
  const conv = await baseConverter(ctx.orgId, ctx.org.baseCurrency);
  const supCache = new Map();
  const warnings = [];

  const deptId = async (tx, name) => {
    if (!name) return null;
    const k = normalizeName(name);
    if (!deptByName.has(k)) {
      const d = await tx.department.create({ data: { orgId: ctx.orgId, name: String(name).trim() } });
      deptByName.set(k, d.id);
      warnings.push(`Created department "${name}".`);
    }
    return deptByName.get(k);
  };
  const branchId = async (tx, name) => {
    if (!name) return null;
    const k = normalizeName(name);
    if (!branchByName.has(k)) {
      const b = await tx.branch.create({ data: { orgId: ctx.orgId, name: String(name).trim() } });
      branchByName.set(k, b.id);
      warnings.push(`Created branch "${name}".`);
    }
    return branchByName.get(k);
  };

  let created = 0, updated = 0;
  await prisma.$transaction(
    async (tx) => {
      for (const { data: d, line } of rows) {
        switch (job.type) {
          case "TRANSACTIONS": {
            const { baseAmount, fxRate } = (() => {
              try { return conv.toBase(d.amount, d.currency); } catch (e) { throw new AppError(`Row ${line}: ${e.message}`); }
            })();
            await tx.spendTransaction.create({ data: { orgId: ctx.orgId, date: new Date(`${d.date}T00:00:00Z`), description: d.description, supplierId: await supplierByName(tx, ctx.orgId, d.supplier, supCache), departmentId: await deptId(tx, d.department), branchId: await branchId(tx, d.branch), category: d.category || "OTHER", amount: d.amount, currency: d.currency, baseAmount, baseCurrency: ctx.org.baseCurrency, fxRate, isOneTime: !!d.one_time, reference: d.reference, source: "IMPORT", importJobId: job.id, createdById: ctx.userId } });
            created++;
            break;
          }
          case "SUPPLIERS":
            await tx.supplier.create({ data: { orgId: ctx.orgId, name: d.name, normalizedName: normalizeName(d.name), taxId: d.tax_id, email: d.email, phone: d.phone, category: d.category || "OTHER", paymentTerms: d.payment_terms } });
            created++;
            break;
          case "SUBSCRIPTIONS":
            await tx.subscription.create({ data: { orgId: ctx.orgId, name: d.name, vendor: d.vendor, supplierId: await supplierByName(tx, ctx.orgId, d.vendor, supCache), cost: d.cost, currency: d.currency, billingCycle: d.billing_cycle || "MONTHLY", seatsPurchased: d.seats ?? 0, renewalDate: d.renewal_date ? new Date(`${d.renewal_date}T00:00:00Z`) : null, departmentId: await deptId(tx, d.department), functionTag: d.function ? d.function.toLowerCase() : null, plan: d.plan, ownerEmail: d.owner_email, prices: { create: { cost: d.cost, currency: d.currency, effectiveDate: new Date(), note: "Imported" } } } });
            created++;
            break;
          case "LICENSES": {
            const subs = await tx.subscription.findMany({ where: { orgId: ctx.orgId, status: "ACTIVE" }, select: { id: true, name: true } });
            const sub = subs.find((s) => normalizeName(s.name) === normalizeName(d.subscription));
            if (!sub) { warnings.push(`Row ${line}: no active subscription named "${d.subscription}" — skipped.`); break; }
            const email = normalizeEmail(d.email);
            const lastActiveAt = d.last_active ? new Date(`${d.last_active}T00:00:00Z`) : null;
            const ex = await tx.subscriptionLicense.findUnique({ where: { subscriptionId_assigneeEmail: { subscriptionId: sub.id, assigneeEmail: email } } });
            // Activity is only recorded when the file actually contains it — never inferred.
            const activity = lastActiveAt ? { lastActiveAt, activitySource: "IMPORT" } : {};
            if (ex) { await tx.subscriptionLicense.update({ where: { id: ex.id }, data: { removedAt: null, assigneeName: d.name || ex.assigneeName, ...activity } }); updated++; }
            else { await tx.subscriptionLicense.create({ data: { subscriptionId: sub.id, assigneeEmail: email, assigneeName: d.name, ...activity } }); created++; }
            break;
          }
          case "EMPLOYEES": {
            const fields = { name: d.name, departmentId: await deptId(tx, d.department), branchId: await branchId(tx, d.branch), employmentType: d.type || "EMPLOYEE", status: d.status || "ACTIVE", terminatedAt: d.status === "TERMINATED" && d.terminated_at ? new Date(`${d.terminated_at}T00:00:00Z`) : null };
            const ex = await tx.employee.findUnique({ where: { orgId_email: { orgId: ctx.orgId, email: d.email } } });
            if (ex) { await tx.employee.update({ where: { id: ex.id }, data: fields }); updated++; }
            else { await tx.employee.create({ data: { ...fields, orgId: ctx.orgId, email: d.email } }); created++; }
            break;
          }
          case "BUDGETS":
            await tx.costBudget.create({ data: { orgId: ctx.orgId, name: d.name, amount: d.amount, periodStart: new Date(`${d.period_start}T00:00:00Z`), periodEnd: new Date(`${d.period_end}T00:00:00Z`), departmentId: await deptId(tx, d.department), branchId: await branchId(tx, d.branch), category: d.category || null } });
            created++;
            break;
        }
      }
      await tx.importJob.update({ where: { id: job.id }, data: { status: "COMMITTED", committedAt: new Date(), validRows: created + updated, rows: { ...job.rows, warnings } } });
      await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, action: "import.commit", entityType: "ImportJob", entityId: job.id, summary: `Imported ${job.filename} (${job.type.toLowerCase()}): ${created} created, ${updated} updated, ${job.errorRows} rows with errors skipped` });
    },
    { timeout: 120000 },
  );
  return { created, updated, warnings };
}

export async function importHistory(ctx) {
  return prisma.importJob.findMany({ where: { orgId: ctx.orgId }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, type: true, filename: true, status: true, totalRows: true, validRows: true, errorRows: true, duplicateRows: true, createdById: true, createdAt: true, committedAt: true } });
}
