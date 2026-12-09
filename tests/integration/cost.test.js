import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, makeOrg, addMember, prisma, day } from "./helpers";
import { saveTransaction, listTransactions, saveSupplier, saveSubscription, assignLicense, saveEmployee, saveBudget, budgetsWithSpend, deleteTransaction } from "@/server/cost/spend";
import { savePurchaseOrder, submitPurchaseOrder, decidePurchaseOrder, recordReceipt, saveSupplierInvoice, decideSupplierInvoice, markSupplierInvoicePaid, getPurchaseOrder } from "@/server/cost/procurement";
import { previewImport, commitImport, importHistory } from "@/server/cost/imports";
import { runDetection } from "@/server/cost/detection";
import { listFindings, dismissFinding, convertFinding, transitionOpportunity, submitVerification, decideVerification, getOpportunity, saveOpportunity } from "@/server/cost/savings";
import { costOverview } from "@/server/cost/dashboard";
import { generateReport } from "@/server/reports";
import { syncSystemRoles } from "@/server/roles-sync";

let A, B, cfo, proc, deptMgr, emp, auditor, it_, eng, sales, supplier;

beforeAll(async () => {
  await resetDb();
  A = await makeOrg("CostCo");
  B = await makeOrg("OtherCo");
  eng = await prisma.department.findFirst({ where: { orgId: A.org.id, name: "Engineering" } });
  sales = await prisma.department.create({ data: { orgId: A.org.id, name: "Sales" } });
  await prisma.exchangeRate.create({ data: { orgId: A.org.id, currency: "EUR", rateToBase: "1.10", effectiveDate: day(-1000), createdById: A.owner.id } });
  cfo = await addMember(A.org, "CFO");
  proc = await addMember(A.org, "PROCUREMENT_MANAGER");
  deptMgr = await addMember(A.org, "DEPARTMENT_MANAGER", { departmentId: eng.id });
  emp = await addMember(A.org, "EMPLOYEE");
  auditor = await addMember(A.org, "AUDITOR");
  it_ = await addMember(A.org, "IT_ADMIN");
  supplier = await saveSupplier(A.ownerCtx, { name: "Acme Supplies PLC", category: "PROCUREMENT" });
});

const tx = (over = {}) => ({ date: day(-5), description: "Office supplies", amount: "100.00", currency: "USD", category: "PROCUREMENT", isOneTime: false, ...over });

describe("permissions, department scope and tenancy", () => {
  it("employees have no cost access; auditors are read-only", async () => {
    await expect(costOverview(emp.ctx)).rejects.toThrow(/permission/i);
    await expect(costOverview(auditor.ctx)).resolves.toBeTruthy();
    await expect(saveTransaction(auditor.ctx, tx())).rejects.toThrow(/permission/i);
  });

  it("department managers see only their own department", async () => {
    await saveTransaction(A.ownerCtx, tx({ description: "Eng laptops", departmentId: eng.id }));
    await saveTransaction(A.ownerCtx, tx({ description: "Sales gifts", departmentId: sales.id }));
    const mine = await listTransactions(deptMgr.ctx);
    expect(mine.rows.map((r) => r.description)).toEqual(["Eng laptops"]);
    const all = await listTransactions(cfo.ctx);
    expect(all.rows.length).toBe(2);
    await expect(savePurchaseOrder(deptMgr.ctx, { supplierId: supplier.id, departmentId: sales.id, orderDate: day(0), currency: "USD", items: [{ description: "x", quantity: "1", unitPrice: "1" }] })).rejects.toThrow(/own department/);
  });

  it("organizations are isolated", async () => {
    expect((await listTransactions(B.ownerCtx)).rows).toHaveLength(0);
    await expect(saveTransaction(B.ownerCtx, tx({ supplierId: supplier.id }))).rejects.toThrow(/not found/i);
  });

  it("stores original currency and converted base amount; refuses unknown rates", async () => {
    const t = await saveTransaction(A.ownerCtx, tx({ amount: "100.00", currency: "EUR", description: "Paris hotel", category: "TRAVEL" }));
    expect(String(t.amount)).toBe("100");
    expect(t.currency).toBe("EUR");
    expect(String(t.baseAmount)).toBe("110");
    await expect(saveTransaction(A.ownerCtx, tx({ currency: "ETB" }))).rejects.toThrow(/No exchange rate/);
  });

  it("deletion is soft, needs a reason and is audited", async () => {
    const t = await saveTransaction(A.ownerCtx, tx({ description: "Mistake" }));
    await expect(deleteTransaction(A.ownerCtx, { id: t.id, reason: "" })).rejects.toThrow(/reason/);
    await deleteTransaction(A.ownerCtx, { id: t.id, reason: "Entered twice" });
    const row = await prisma.spendTransaction.findUnique({ where: { id: t.id } });
    expect(row.deletedAt).not.toBeNull();
    expect(await prisma.auditLog.count({ where: { orgId: A.org.id, action: "spend.delete" } })).toBe(1);
  });

  it("role sync adds new roles to older organizations without removing grants", async () => {
    await prisma.role.deleteMany({ where: { orgId: B.org.id, key: "CFO" } });
    const changes = await syncSystemRoles(prisma, B.org.id);
    expect(changes).toContain("created CFO");
    expect(await syncSystemRoles(prisma, B.org.id)).toEqual([]);
  });
});

describe("procurement and three-way matching", () => {
  let po;
  it("PO approval is segregated from its creator", async () => {
    po = await savePurchaseOrder(proc.ctx, { supplierId: supplier.id, orderDate: day(-20), currency: "USD", items: [{ description: "A4 Paper", quantity: "10", unitPrice: "5.00" }, { description: "Toner", quantity: "2", unitPrice: "80.00" }] });
    expect(String(po.total)).toBe("210");
    await submitPurchaseOrder(proc.ctx, po.id);
    await expect(decidePurchaseOrder(proc.ctx, { id: po.id, decision: "APPROVED" })).rejects.toThrow(/created/);
    await decidePurchaseOrder(cfo.ctx, { id: po.id, decision: "APPROVED" });
  });

  it("receipts cannot exceed ordered quantities", async () => {
    const full = await getPurchaseOrder(proc.ctx, po.id);
    const [paper, toner] = full.items;
    await expect(recordReceipt(proc.ctx, { purchaseOrderId: po.id, receivedAt: day(-15), items: [{ purchaseOrderItemId: paper.id, quantityReceived: "11" }] })).rejects.toThrow(/exceed/);
    await recordReceipt(proc.ctx, { purchaseOrderId: po.id, receivedAt: day(-15), items: [{ purchaseOrderItemId: paper.id, quantityReceived: "10" }, { purchaseOrderItemId: toner.id, quantityReceived: "1" }] });
  });

  it("flags overbilling, blocks duplicate numbers, requires justification to approve", async () => {
    const full = await getPurchaseOrder(proc.ctx, po.id);
    const [paper, toner] = full.items;
    const inv = await saveSupplierInvoice(proc.ctx, {
      supplierId: supplier.id, purchaseOrderId: po.id, invoiceNumber: "INV-0042", invoiceDate: day(-10), currency: "USD",
      items: [{ description: "A4 Paper", purchaseOrderItemId: paper.id, quantity: "10", unitPrice: "6.00", taxPct: 15 }, { description: "Toner", purchaseOrderItemId: toner.id, quantity: "2", unitPrice: "80.00", taxPct: 15 }],
    });
    expect(inv.status).toBe("DISCREPANCY");
    expect(inv.matchResult.issues.map((i) => i.code).sort()).toEqual(["PRICE_ABOVE_PO", "QTY_NOT_RECEIVED"]);
    expect(String(inv.total)).toBe("253");
    await expect(saveSupplierInvoice(proc.ctx, { supplierId: supplier.id, invoiceNumber: "inv 42", invoiceDate: day(-9), currency: "USD", items: [{ description: "x", quantity: "1", unitPrice: "1", taxPct: 0 }] })).rejects.toThrow(/already recorded/);
    await expect(decideSupplierInvoice(proc.ctx, { id: inv.id, decision: "APPROVED", note: "ok" })).rejects.toThrow(/permission|recorded/i);
    await expect(decideSupplierInvoice(cfo.ctx, { id: inv.id, decision: "APPROVED" })).rejects.toThrow(/Explain/);
    await decideSupplierInvoice(cfo.ctx, { id: inv.id, decision: "APPROVED", note: "Supplier price change agreed by phone; credit note requested for toner" });
    await markSupplierInvoicePaid(A.ownerCtx, { id: inv.id, paidAt: day(-2) });
    const ledger = await prisma.spendTransaction.findFirst({ where: { reference: `SINV:${inv.id}` } });
    expect(String(ledger.amount)).toBe("253");
  });
});

describe("imports", () => {
  it("previews with errors and duplicates, commits only valid rows, keeps history", async () => {
    const csv = ["date,description,amount,currency,supplier,department,category,reference", "2026-10-01,Fuel October,250.00,USD,Total Energies,Operations,FUEL,F-1", "2026-10-01,Fuel October,250.00,USD,Total Energies,Operations,FUEL,F-1", "2026-13-40,Broken,abc,USD,,,,", "2026-10-03,Hotel,90.00,EUR,Hilton,Sales,TRAVEL,H-7"].join("\n");
    const job = await previewImport(A.ownerCtx, { type: "TRANSACTIONS", filename: "bank.csv", buffer: Buffer.from(csv) });
    expect([job.totalRows, job.validRows, job.errorRows, job.duplicateRows]).toEqual([4, 2, 1, 1]);
    expect(await prisma.spendTransaction.count({ where: { importJobId: job.id } })).toBe(0);
    const r = await commitImport(A.ownerCtx, { id: job.id });
    expect(r.created).toBe(2);
    const hotel = await prisma.spendTransaction.findFirst({ where: { reference: "H-7" } });
    expect([String(hotel.amount), hotel.currency, String(hotel.baseAmount), hotel.source]).toEqual(["90", "EUR", "99", "IMPORT"]);
    await expect(commitImport(A.ownerCtx, { id: job.id })).rejects.toThrow(/already/);
    // Re-importing the same file flags rows as existing duplicates
    const again = await previewImport(A.ownerCtx, { type: "TRANSACTIONS", filename: "bank.csv", buffer: Buffer.from(csv) });
    expect(again.validRows).toBe(0);
    expect((await importHistory(A.ownerCtx)).length).toBe(2);
  });

  it("rejects unsupported files and missing columns", async () => {
    await expect(previewImport(A.ownerCtx, { type: "TRANSACTIONS", filename: "x.exe", buffer: Buffer.from("MZ") })).rejects.toThrow(/csv or .xlsx/i);
    await expect(previewImport(A.ownerCtx, { type: "TRANSACTIONS", filename: "x.xlsx", buffer: Buffer.from("not a zip") })).rejects.toThrow(/not a valid/);
    await expect(previewImport(A.ownerCtx, { type: "TRANSACTIONS", filename: "x.csv", buffer: Buffer.from("date,amount\n2026-01-01,5") })).rejects.toThrow(/Missing required column/);
    await expect(previewImport(cfo.ctx.perms.has("cost.manage") ? emp.ctx : emp.ctx, { type: "TRANSACTIONS", filename: "x.csv", buffer: Buffer.from("a") })).rejects.toThrow(/permission/i);
  });
});

describe("full savings workflow: detect → opportunity → approve → implement → verify", () => {
  let sub, finding, opp, saasVendor;
  it("detects cross-department license leakage from IT and HR data", async () => {
    saasVendor = await saveSupplier(A.ownerCtx, { name: "Zoom Video", category: "SOFTWARE" });
    sub = await saveSubscription(A.ownerCtx, { name: "Zoom Business", vendor: "Zoom", supplierId: saasVendor.id, departmentId: sales.id, billingCycle: "MONTHLY", cost: "8000.00", currency: "USD", seatsPurchased: 10, autoRenew: false });
    for (const e of ["a@costco.test", "b@costco.test", "left@costco.test"]) await assignLicense(A.ownerCtx, { subscriptionId: sub.id, email: e });
    await saveEmployee(A.ownerCtx, { name: "Left Person", email: "left@costco.test", status: "TERMINATED", terminatedAt: day(-30), departmentId: sales.id });
    const r = await runDetection(A.org, { actorId: A.owner.id });
    expect(r.created).toBeGreaterThan(0);
    const findings = await listFindings(cfo.ctx);
    const types = findings.map((f) => f.type);
    expect(types).toEqual(expect.arrayContaining(["UNASSIGNED_SEATS", "LEAVER_LICENSES"]));
    expect(types).not.toContain("INACTIVE_LICENSES"); // no activity data → no inactivity claims
    finding = findings.find((f) => f.type === "UNASSIGNED_SEATS");
    expect(Number(finding.impactAmount)).toBe(7 * 800 * 12);
    const leaver = findings.find((f) => f.type === "LEAVER_LICENSES");
    expect(leaver.departments).toEqual(expect.arrayContaining(["IT", "HR"]));
  });

  it("re-running detection is idempotent and preserves dismissals", async () => {
    const leaver = (await listFindings(cfo.ctx)).find((f) => f.type === "LEAVER_LICENSES");
    await dismissFinding(cfo.ctx, { id: leaver.id, reason: "License already revoked in the vendor console" });
    const r = await runDetection(A.org);
    expect(r.created).toBe(0);
    expect((await prisma.costFinding.findUnique({ where: { id: leaver.id } })).status).toBe("DISMISSED");
  });

  it("department managers cannot see other departments' findings", async () => {
    expect((await listFindings(deptMgr.ctx)).some((f) => f.departmentId === sales.id)).toBe(false);
  });

  it("moves through the lifecycle with permission checks", async () => {
    opp = await convertFinding(cfo.ctx, { findingId: finding.id, ownerId: it_.user.id });
    expect([opp.targetType, opp.targetId, opp.status]).toEqual(["Subscription", sub.id, "NEW"]);
    expect(Number(opp.estimatedMonthlySavings)).toBe(5600);
    await transitionOpportunity(it_.ctx, { id: opp.id, to: "UNDER_REVIEW" });
    await expect(transitionOpportunity(it_.ctx, { id: opp.id, to: "APPROVED" })).rejects.toThrow(/permission/);
    await expect(transitionOpportunity(cfo.ctx, { id: opp.id, to: "VERIFIED" })).rejects.toThrow(/verification/);
    await transitionOpportunity(cfo.ctx, { id: opp.id, to: "APPROVED" });
    await transitionOpportunity(it_.ctx, { id: opp.id, to: "IN_PROGRESS" });
    await transitionOpportunity(it_.ctx, { id: opp.id, to: "IMPLEMENTED" });
    const events = (await getOpportunity(cfo.ctx, opp.id)).events;
    expect(events.map((e) => e.toStatus).filter(Boolean)).toEqual(["NEW", "UNDER_REVIEW", "APPROVED", "IN_PROGRESS", "IMPLEMENTED"]);
    await expect(prisma.opportunityEvent.update({ where: { id: events[0].id }, data: { comment: "tampered" } })).rejects.toThrow();
  });

  it("estimated savings are never reported as verified", async () => {
    const o = await costOverview(cfo.ctx);
    expect(o.savings.estimated.implemented).toBe(5600 * 12);
    expect(o.savings.verified.net).toBe(0);
  });

  it("verifies realized savings from the ledger, independently, without double counting", async () => {
    // Baseline: 8000/month for 3 months; after: 5500/month for 3 months (spec example)
    const months = [-6, -5, -4, -3, -2, -1].map((m) => {
      const d = new Date();
      return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, 15));
    });
    for (let i = 0; i < 6; i++) await saveTransaction(A.ownerCtx, tx({ date: months[i], description: "Zoom", supplierId: saasVendor.id, amount: i < 3 ? "8000.00" : "5500.00", category: "SOFTWARE" }));
    const som = (dt) => new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), 1));
    const eom = (dt) => new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0));
    const input = { opportunityId: opp.id, method: "SPEND_COMPARISON", baselineStart: som(months[0]), baselineEnd: eom(months[2]), verifyStart: som(months[3]), verifyEnd: eom(months[5]), volumeFactor: 1, oneTimeSavings: "0", implementationCost: "500" };
    const { verification, calculation } = await submitVerification(it_.ctx, input);
    expect(calculation.monthlyReduction).toBeGreaterThan(2400);
    expect(calculation.monthlyReduction).toBeLessThan(2600);
    expect(calculation.netSavings).toBeCloseTo(calculation.recurringRealized - 500, 2);
    // the owner/submitter cannot verify their own savings; an independent verifier can
    await expect(decideVerification(it_.ctx, { id: verification.id, decision: "VERIFIED" })).rejects.toThrow(/permission/i);
    await decideVerification(cfo.ctx, { id: verification.id, decision: "VERIFIED", note: "Matches vendor invoices" });
    expect((await getOpportunity(cfo.ctx, opp.id)).status).toBe("VERIFIED");
    const o = await costOverview(cfo.ctx);
    expect(o.savings.verified.net).toBeCloseTo(calculation.netSavings, 2);
    expect(o.savings.verified.annualizedRecurring).toBeCloseTo(calculation.annualizedRecurring, 2);

    // A second opportunity claiming the same cost for an overlapping period is refused
    const dup = await saveOpportunity(cfo.ctx, { title: "Zoom renegotiation", description: "Same cost", category: "SOFTWARE", targetType: "Subscription", targetId: sub.id, currentMonthlyCost: "8000", estimatedMonthlySavings: "1000", estimatedOneTimeSavings: "0", estimatedImplementationCost: "0", confidence: 50, risk: "LOW", difficulty: "LOW", recommendedAction: "Renegotiate", ownerId: it_.user.id });
    for (const to of ["UNDER_REVIEW", "APPROVED", "IN_PROGRESS", "IMPLEMENTED"]) await transitionOpportunity(cfo.ctx, { id: dup.id, to });
    const v2 = await submitVerification(cfo.ctx, { ...input, opportunityId: dup.id });
    await expect(decideVerification(A.ownerCtx, { id: v2.verification.id, decision: "VERIFIED" })).rejects.toThrow(/Double counting/);
  });

  it("manual verification reproduces the spec example and requires evidence", async () => {
    const o = await saveOpportunity(cfo.ctx, { title: "Courier contract", description: "Switch courier", category: "TRANSPORT", currentMonthlyCost: "8000", estimatedMonthlySavings: "2500", estimatedOneTimeSavings: "0", estimatedImplementationCost: "0", confidence: 70, risk: "LOW", difficulty: "LOW", recommendedAction: "Switch", ownerId: it_.user.id });
    for (const to of ["UNDER_REVIEW", "APPROVED", "IN_PROGRESS", "IMPLEMENTED"]) await transitionOpportunity(cfo.ctx, { id: o.id, to });
    const base = { opportunityId: o.id, method: "MANUAL_EVIDENCE", baselineStart: day(-200), baselineEnd: day(-110), verifyStart: day(-100), verifyEnd: day(-10), baselineMonthly: "8000", actualMonthly: "5500", volumeFactor: 1, oneTimeSavings: "0", implementationCost: "0" };
    await expect(submitVerification(cfo.ctx, { ...base, evidence: "trust me" })).rejects.toThrow(/evidence/);
    const { calculation } = await submitVerification(cfo.ctx, { ...base, evidence: "Old contract invoices Jan–Mar vs new contract invoices Apr–Jun, attached in DMS #4411" });
    expect(calculation.monthlyReduction).toBe(2500);
    expect(calculation.annualizedRecurring).toBe(30000);
    await expect(submitVerification(cfo.ctx, { ...base, verifyEnd: day(30), evidence: "x".repeat(30) })).rejects.toThrow(/future/);
  });
});

describe("budgets and reports", () => {
  it("computes budget actuals from the ledger and exports scoped reports", async () => {
    await saveBudget(A.ownerCtx, { name: "Engineering Q", departmentId: eng.id, periodStart: day(-30), periodEnd: day(30), amount: "50" });
    const b = (await budgetsWithSpend(cfo.ctx)).find((x) => x.name === "Engineering Q");
    expect(b.spent).toBe(100);
    expect(b.utilizationPct).toBe(200);
    const rep = await generateReport(deptMgr.ctx, "cost-spend", {});
    expect(rep.rows.every((r) => r.department === "Engineering")).toBe(true);
    await expect(generateReport(emp.ctx, "cost-spend", {})).rejects.toThrow(/permission/i);
    const exec = await generateReport(cfo.ctx, "cost-executive", {});
    expect(exec.note).toMatch(/never added together/);
  });
});
