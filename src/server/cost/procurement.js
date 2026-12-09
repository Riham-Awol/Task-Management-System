import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { requirePerm } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { notify, usersWithPermission } from "@/lib/notify";
import { D, round2 } from "@/lib/calc/money";
import { itemKey, normalizeInvoiceNumber } from "@/lib/cost/normalize";
import { threeWayMatch, validateInvoiceArithmetic } from "@/lib/cost/match";
import { costScope, resolveDepartment, assertInOrg, baseConverter } from "./common";

const audit = (ctx, tx, a) => writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, ...a });

// ═════════════ purchase orders ═════════════
async function nextPoNumber(tx, orgId) {
  const year = new Date().getUTCFullYear();
  const count = await tx.purchaseOrder.count({ where: { orgId, number: { startsWith: `PO-${year}-` } } });
  return `PO-${year}-${String(count + 1).padStart(4, "0")}`;
}

export async function savePurchaseOrder(ctx, data) {
  requirePerm(ctx, "procurement.manage");
  if (!data.items?.length) throw new AppError("Add at least one item.");
  const departmentId = await resolveDepartment(ctx, data.departmentId);
  await assertInOrg("supplier", ctx.orgId, data.supplierId, "Supplier");
  const projectId = await assertInOrg("project", ctx.orgId, data.projectId, "Project");
  const items = data.items.map((it, i) => {
    const lineTotal = round2(D(it.quantity).times(D(it.unitPrice)));
    return { description: it.description, itemKey: itemKey(it.description), quantity: String(it.quantity), unitPrice: it.unitPrice, lineTotal: lineTotal.toFixed(2), order: i };
  });
  const total = round2(items.reduce((s, i) => s.plus(D(i.lineTotal)), D(0))).toFixed(2);
  const header = { supplierId: data.supplierId, departmentId, projectId, orderDate: data.orderDate, currency: data.currency, notes: data.notes, total };
  return prisma.$transaction(async (tx) => {
    if (data.id) {
      const po = await tx.purchaseOrder.findFirst({ where: costScope(ctx, { id: data.id }) });
      if (!po) throw new NotFoundError("Purchase order not found.");
      if (!["DRAFT", "REJECTED"].includes(po.status)) throw new AppError("Only draft or rejected purchase orders can be edited.");
      await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: po.id } });
      const u = await tx.purchaseOrder.update({ where: { id: po.id }, data: { ...header, status: "DRAFT", items: { create: items } } });
      await audit(ctx, tx, { action: "po.update", entityType: "PurchaseOrder", entityId: po.id, summary: `Edited ${po.number}: ${po.total} → ${total} ${data.currency}`, before: { total: String(po.total) }, after: { total } });
      return u;
    }
    const number = await nextPoNumber(tx, ctx.orgId);
    const po = await tx.purchaseOrder.create({ data: { ...header, orgId: ctx.orgId, number, createdById: ctx.userId, items: { create: items } } });
    await audit(ctx, tx, { action: "po.create", entityType: "PurchaseOrder", entityId: po.id, summary: `Created ${number} for ${total} ${data.currency}` });
    return po;
  });
}

export async function submitPurchaseOrder(ctx, id) {
  requirePerm(ctx, "procurement.manage");
  const po = await prisma.purchaseOrder.findFirst({ where: costScope(ctx, { id }) });
  if (!po) throw new NotFoundError("Purchase order not found.");
  if (po.status !== "DRAFT") throw new AppError("Only drafts can be submitted.");
  await prisma.purchaseOrder.update({ where: { id }, data: { status: "PENDING_APPROVAL" } });
  await audit(ctx, prisma, { action: "po.submit", entityType: "PurchaseOrder", entityId: id, summary: `Submitted ${po.number} for approval` });
  const approvers = (await usersWithPermission(ctx.orgId, "procurement.approve")).filter((u) => u !== po.createdById);
  await notify(prisma, { orgId: ctx.orgId, userIds: approvers, type: "APPROVAL", title: `Purchase order ${po.number} needs approval`, body: `${po.total} ${po.currency}`, link: `/o/${ctx.org.slug}/cost/procurement/${id}` });
}

export async function decidePurchaseOrder(ctx, { id, decision, note }) {
  requirePerm(ctx, "procurement.approve");
  const po = await prisma.purchaseOrder.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!po) throw new NotFoundError("Purchase order not found.");
  if (po.status !== "PENDING_APPROVAL") throw new AppError("This purchase order is not awaiting approval.");
  if (po.createdById === ctx.userId) throw new ForbiddenError("You cannot approve a purchase order you created.");
  if (decision === "REJECTED" && !String(note || "").trim()) throw new AppError("Give a reason for rejecting.");
  await prisma.purchaseOrder.update({ where: { id }, data: { status: decision, approvedById: ctx.userId, approvedAt: new Date(), decisionNote: note } });
  await audit(ctx, prisma, { action: decision === "APPROVED" ? "po.approve" : "po.reject", entityType: "PurchaseOrder", entityId: id, summary: `${decision === "APPROVED" ? "Approved" : "Rejected"} ${po.number}${note ? `: ${note}` : ""}` });
  await notify(prisma, { orgId: ctx.orgId, userIds: [po.createdById], type: "APPROVAL", title: `${po.number} ${decision.toLowerCase()}`, body: note, link: `/o/${ctx.org.slug}/cost/procurement/${id}` });
}

export async function recordReceipt(ctx, { purchaseOrderId, receivedAt, note, items }) {
  requirePerm(ctx, "procurement.manage");
  const po = await prisma.purchaseOrder.findFirst({ where: costScope(ctx, { id: purchaseOrderId }), include: { items: { include: { receiptItems: true } } } });
  if (!po) throw new NotFoundError("Purchase order not found.");
  if (!["APPROVED", "RECEIVED"].includes(po.status)) throw new AppError("Goods can only be received against an approved purchase order.");
  const lines = items.filter((i) => D(i.quantityReceived).gt(0));
  if (!lines.length) throw new AppError("Enter a received quantity for at least one item.");
  for (const l of lines) {
    const pi = po.items.find((x) => x.id === l.purchaseOrderItemId);
    if (!pi) throw new NotFoundError("Item is not on this purchase order.");
    const already = pi.receiptItems.reduce((s, r) => s.plus(D(r.quantityReceived)), D(0));
    if (already.plus(D(l.quantityReceived)).gt(D(pi.quantity))) throw new AppError(`"${pi.description}": receiving ${l.quantityReceived} would exceed the ordered quantity (${pi.quantity}, already received ${already}).`);
  }
  return prisma.$transaction(async (tx) => {
    const r = await tx.goodsReceipt.create({ data: { orgId: ctx.orgId, purchaseOrderId, receivedAt, receivedById: ctx.userId, note, items: { create: lines.map((l) => ({ purchaseOrderItemId: l.purchaseOrderItemId, quantityReceived: String(l.quantityReceived) })) } } });
    const fresh = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId }, include: { receiptItems: true } });
    const complete = fresh.every((pi) => pi.receiptItems.reduce((s, x) => s.plus(D(x.quantityReceived)), D(0)).gte(D(pi.quantity)));
    if (complete) await tx.purchaseOrder.update({ where: { id: purchaseOrderId }, data: { status: "RECEIVED" } });
    await audit(ctx, tx, { action: "po.receive", entityType: "PurchaseOrder", entityId: purchaseOrderId, summary: `Recorded goods receipt for ${po.number}${complete ? " (fully received)" : ""}` });
    return r;
  });
}

export async function closePurchaseOrder(ctx, { id, reason }) {
  requirePerm(ctx, "procurement.manage");
  const po = await prisma.purchaseOrder.findFirst({ where: costScope(ctx, { id }) });
  if (!po) throw new NotFoundError("Purchase order not found.");
  if (po.status === "CLOSED") throw new AppError("Already closed.");
  await prisma.purchaseOrder.update({ where: { id }, data: { status: "CLOSED" } });
  await audit(ctx, prisma, { action: "po.close", entityType: "PurchaseOrder", entityId: id, summary: `Closed ${po.number}${reason ? `: ${reason}` : ""}` });
}

// ═════════════ supplier invoices ═════════════
/** Run the three-way match for an invoice against its PO, receipts and other invoices. */
export async function matchInvoice(db, invoice) {
  let po = null, receipts = [], alreadyInvoiced = {};
  if (invoice.purchaseOrderId) {
    po = await db.purchaseOrder.findUnique({ where: { id: invoice.purchaseOrderId }, include: { items: true } });
    receipts = await db.goodsReceipt.findMany({ where: { purchaseOrderId: invoice.purchaseOrderId }, include: { items: true } });
    const others = await db.supplierInvoiceItem.findMany({ where: { purchaseOrderItemId: { not: null }, invoice: { purchaseOrderId: invoice.purchaseOrderId, id: { not: invoice.id }, status: { not: "REJECTED" } } } });
    for (const o of others) alreadyInvoiced[o.purchaseOrderItemId] = D(alreadyInvoiced[o.purchaseOrderItemId] || 0).plus(D(o.quantity)).toString();
  }
  return threeWayMatch({ po, receipts, invoice, alreadyInvoiced });
}

export async function saveSupplierInvoice(ctx, data) {
  requirePerm(ctx, "procurement.manage");
  if (!data.items?.length) throw new AppError("Add at least one line.");
  if (data.dueDate && data.dueDate < data.invoiceDate) throw new AppError("Due date must be on or after the invoice date.");
  await assertInOrg("supplier", ctx.orgId, data.supplierId, "Supplier");
  let departmentId = await resolveDepartment(ctx, data.departmentId);
  let po = null;
  if (data.purchaseOrderId) {
    po = await prisma.purchaseOrder.findFirst({ where: { id: data.purchaseOrderId, orgId: ctx.orgId }, include: { items: true } });
    if (!po) throw new NotFoundError("Purchase order not found.");
    if (po.supplierId !== data.supplierId) throw new AppError("The purchase order belongs to a different supplier.");
    departmentId = departmentId || po.departmentId;
  }
  const items = data.items.map((it, i) => {
    if (it.purchaseOrderItemId && !po?.items.some((p) => p.id === it.purchaseOrderItemId)) throw new AppError("A line refers to an item that is not on the selected purchase order.");
    const lineTotal = it.lineTotal !== undefined && it.lineTotal !== null && it.lineTotal !== "" ? it.lineTotal : round2(D(it.quantity).times(D(it.unitPrice))).toFixed(2);
    return { description: it.description, itemKey: itemKey(it.description), purchaseOrderItemId: it.purchaseOrderItemId || null, quantity: String(it.quantity), unitPrice: it.unitPrice, taxPct: String(it.taxPct || 0), lineTotal, order: i };
  });
  // Totals are stored AS PRINTED on the supplier's invoice; differences are reported, not corrected.
  const computed = validateInvoiceArithmetic({ ...data, items });
  const subtotal = data.subtotal ?? computed.subtotal;
  const taxTotal = data.taxTotal ?? computed.tax;
  const total = data.total ?? round2(D(subtotal).plus(D(taxTotal))).toFixed(2);
  const normalizedNumber = normalizeInvoiceNumber(data.invoiceNumber);
  const dup = await prisma.supplierInvoice.findFirst({ where: { orgId: ctx.orgId, supplierId: data.supplierId, normalizedNumber, status: { not: "REJECTED" } } });
  if (dup && !data.allowDuplicate) throw new AppError(`Invoice ${dup.invoiceNumber} from this supplier is already recorded (${dup.invoiceDate.toISOString().slice(0, 10)}). Tick "record anyway" only if the supplier really reused the number.`, "DUPLICATE");
  return prisma.$transaction(async (tx) => {
    const inv = await tx.supplierInvoice.create({
      data: { orgId: ctx.orgId, supplierId: data.supplierId, invoiceNumber: data.invoiceNumber, normalizedNumber, invoiceDate: data.invoiceDate, dueDate: data.dueDate, currency: data.currency, subtotal: String(subtotal), taxTotal: String(taxTotal), total: String(total), purchaseOrderId: po?.id || null, departmentId, createdById: ctx.userId, items: { create: items } },
      include: { items: true },
    });
    const result = await matchInvoice(tx, inv);
    const updated = await tx.supplierInvoice.update({ where: { id: inv.id }, data: { status: result.status, matchResult: result } });
    await audit(ctx, tx, { action: "supplierinvoice.create", entityType: "SupplierInvoice", entityId: inv.id, summary: `Recorded supplier invoice ${inv.invoiceNumber} (${total} ${inv.currency}) — ${result.status === "MATCHED" ? "matched" : `${result.issues.length} issue(s) to review`}` });
    return updated;
  });
}

export async function rematchInvoice(ctx, id) {
  requirePerm(ctx, "procurement.manage");
  const inv = await prisma.supplierInvoice.findFirst({ where: { id, orgId: ctx.orgId }, include: { items: true } });
  if (!inv) throw new NotFoundError("Invoice not found.");
  if (!["RECEIVED", "MATCHED", "DISCREPANCY"].includes(inv.status)) throw new AppError("Only invoices awaiting approval can be re-checked.");
  const result = await matchInvoice(prisma, inv);
  await prisma.supplierInvoice.update({ where: { id }, data: { status: result.status, matchResult: result } });
  return result;
}

export async function decideSupplierInvoice(ctx, { id, decision, note }) {
  requirePerm(ctx, "procurement.approve");
  const inv = await prisma.supplierInvoice.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!inv) throw new NotFoundError("Invoice not found.");
  if (!["RECEIVED", "MATCHED", "DISCREPANCY"].includes(inv.status)) throw new AppError("This invoice has already been decided.");
  if (inv.createdById === ctx.userId) throw new ForbiddenError("You cannot approve an invoice you recorded.");
  if (decision === "APPROVED" && inv.status === "DISCREPANCY" && !String(note || "").trim()) throw new AppError("This invoice has unresolved match issues. Explain why you are approving it anyway.");
  if (decision === "REJECTED" && !String(note || "").trim()) throw new AppError("Give a reason for rejecting.");
  await prisma.supplierInvoice.update({ where: { id }, data: { status: decision, reviewNote: note } });
  await audit(ctx, prisma, { action: `supplierinvoice.${decision.toLowerCase()}`, entityType: "SupplierInvoice", entityId: id, summary: `${decision === "APPROVED" ? "Approved" : "Rejected"} supplier invoice ${inv.invoiceNumber}${note ? `: ${note}` : ""}` });
}

/** Mark paid → records the payment in the spend ledger (original currency + base). */
export async function markSupplierInvoicePaid(ctx, { id, paidAt, category }) {
  requirePerm(ctx, "cost.manage");
  const inv = await prisma.supplierInvoice.findFirst({ where: { id, orgId: ctx.orgId }, include: { supplier: true } });
  if (!inv) throw new NotFoundError("Invoice not found.");
  if (inv.status !== "APPROVED") throw new AppError("Only approved invoices can be marked as paid.");
  const conv = await baseConverter(ctx.orgId, ctx.org.baseCurrency, paidAt);
  const { baseAmount, fxRate } = conv.toBase(inv.total, inv.currency);
  await prisma.$transaction(async (tx) => {
    await tx.supplierInvoice.update({ where: { id }, data: { status: "PAID", paidAt } });
    await tx.spendTransaction.create({ data: { orgId: ctx.orgId, date: paidAt, description: `Invoice ${inv.invoiceNumber} — ${inv.supplier.name}`, supplierId: inv.supplierId, departmentId: inv.departmentId, category: category || inv.supplier.category || "PROCUREMENT", amount: inv.total, currency: inv.currency, baseAmount, baseCurrency: ctx.org.baseCurrency, fxRate, reference: `SINV:${inv.id}`, source: "MANUAL", createdById: ctx.userId, isDemo: inv.isDemo } });
    await audit(ctx, tx, { action: "supplierinvoice.paid", entityType: "SupplierInvoice", entityId: id, summary: `Marked ${inv.invoiceNumber} as paid (${inv.total} ${inv.currency})` });
  });
}

export async function listPurchaseOrders(ctx, { status } = {}) {
  return prisma.purchaseOrder.findMany({ where: costScope(ctx, status ? { status } : {}), orderBy: { createdAt: "desc" }, take: 200, include: { supplier: { select: { name: true } }, department: { select: { name: true } }, _count: { select: { invoices: true, receipts: true } } } });
}

export async function getPurchaseOrder(ctx, id) {
  const po = await prisma.purchaseOrder.findFirst({ where: costScope(ctx, { id }), include: { supplier: true, department: true, items: { orderBy: { order: "asc" }, include: { receiptItems: true, invoiceItems: { include: { invoice: { select: { status: true } } } } } }, receipts: { orderBy: { receivedAt: "desc" }, include: { items: true } }, invoices: { orderBy: { invoiceDate: "desc" } } } });
  if (!po) throw new NotFoundError("Purchase order not found.");
  return po;
}

export async function listSupplierInvoices(ctx, { status } = {}) {
  return prisma.supplierInvoice.findMany({ where: costScope(ctx, status ? { status } : {}), orderBy: { invoiceDate: "desc" }, take: 200, include: { supplier: { select: { name: true } }, purchaseOrder: { select: { number: true } }, department: { select: { name: true } } } });
}
