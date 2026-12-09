import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, makeOrg, addMember, projectInput, taskInput, prisma, day, ctxFor } from "./helpers";
import { createProject, updateProject } from "@/server/projects";
import { createTask, completeTask } from "@/server/tasks";
import { saveInvoice, sendInvoice, recordPayment, changePaymentStatus, saveExpense, decideExpense, saveSchedule, projectFinancials, checkProjectBudgetAlerts, orgFinancialOverview, cancelInvoice } from "@/server/finance";
import { saveMilestone, submitMilestone, decideMilestone, clientDecideMilestone, updateMilestoneProgress, milestonesWithProgress } from "@/server/milestones";
import { addExchangeRate, updateWorkflowSettings } from "@/server/org";
import { writeAudit, verifyAuditChain, hashEntry } from "@/lib/audit";
import { generateReport, REPORTS } from "@/server/reports";
import { reportToCSV, reportToPDF, reportToXLSX, invoiceToPDF } from "@/lib/export";
import { DEFAULT_ORG_SETTINGS } from "@/lib/constants";

let A, client, proj, fin, dev;

beforeAll(async () => {
  await resetDb();
  A = await makeOrg("Fin");
  fin = await addMember(A.org, "FINANCE_MANAGER");
  dev = await addMember(A.org, "DEVELOPER");
  client = await prisma.client.create({ data: { orgId: A.org.id, name: "Big Client", currency: "USD" } });
  proj = await createProject(A.ownerCtx, projectInput({ clientId: client.id, contractValue: "10000", budget: "1000", memberIds: [dev.user.id] }));
});

const item = (price, over = {}) => ({ description: "Work", quantity: "1", unitPrice: price, discountPct: 0, taxPct: 0, ...over });

describe("invoices and payments", () => {
  it("numbers invoices sequentially and computes totals server-side", async () => {
    const i1 = await saveInvoice(fin.ctx, { clientId: client.id, projectId: proj.id, currency: "USD", issueDate: day(0), dueDate: day(14), items: [item("1000", { taxPct: 15 }), item("500", { discountPct: 10 })] });
    const i2 = await saveInvoice(fin.ctx, { clientId: client.id, currency: "USD", issueDate: day(0), dueDate: day(14), items: [item("10")] });
    expect(i1.number).toMatch(/INV-\d{4}-0001/);
    expect(i2.number).toMatch(/INV-\d{4}-0002/);
    expect(i1.total.toString()).toBe("1600");
    await expect(saveInvoice(fin.ctx, { clientId: client.id, currency: "USD", issueDate: day(5), dueDate: day(1), items: [item("1")] })).rejects.toThrow();
  });

  it("prevents payments on drafts, over-allocation, currency mismatch and duplicates", async () => {
    const inv = await saveInvoice(fin.ctx, { clientId: client.id, projectId: proj.id, currency: "USD", issueDate: day(0), dueDate: day(7), items: [item("1000")] });
    const pay = (over) => recordPayment(fin.ctx, { invoiceId: inv.id, amount: "400", currency: "USD", receivedAt: day(0), method: "BANK_TRANSFER", status: "CONFIRMED", reference: null, ...over });
    await expect(pay()).rejects.toThrow(/Send the invoice/);
    await sendInvoice(fin.ctx, inv.id);
    await pay({ reference: "TRX-1" });
    await expect(pay({ reference: "TRX-1" })).rejects.toThrow(/already exists/);
    await expect(pay({ reference: "TRX-2", currency: "EUR" })).rejects.toThrow(/currency/);
    await expect(pay({ reference: "TRX-3", amount: "700" })).rejects.toThrow(/exceeds/);
    await pay({ reference: null, amount: "100" });
    await expect(pay({ reference: null, amount: "100" })).rejects.toThrow(/identical payment/);
    let i = await prisma.invoice.findUnique({ where: { id: inv.id } });
    expect(i.status).toBe("PARTIALLY_PAID");
    await pay({ reference: "TRX-4", amount: "500" });
    i = await prisma.invoice.findUnique({ where: { id: inv.id } });
    expect(i.status).toBe("PAID");
    await expect(cancelInvoice(fin.ctx, inv.id)).rejects.toThrow(/Refund/);
  });

  it("serializes concurrent payments so an invoice is never over-allocated", async () => {
    const inv = await saveInvoice(fin.ctx, { clientId: client.id, projectId: proj.id, currency: "USD", issueDate: day(0), dueDate: day(7), items: [item("100")] });
    await sendInvoice(fin.ctx, inv.id);
    const attempts = await Promise.allSettled(["C1", "C2", "C3"].map((ref) => recordPayment(fin.ctx, { invoiceId: inv.id, amount: "60", currency: "USD", receivedAt: day(0), method: "CARD", status: "CONFIRMED", reference: ref })));
    expect(attempts.filter((a) => a.status === "fulfilled").length).toBe(1);
    const sum = await prisma.payment.aggregate({ where: { invoiceId: inv.id, status: "CONFIRMED" }, _sum: { amount: true } });
    expect(Number(sum._sum.amount)).toBe(60);
  });

  it("tracks schedule statuses through partial payment, payment and refund", async () => {
    const s = await saveSchedule(fin.ctx, { projectId: proj.id, title: "Deposit", type: "DEPOSIT", amount: "2000", currency: "USD", dueDate: day(-1) });
    expect((await prisma.paymentSchedule.findUnique({ where: { id: s.id } })).status).toBe("OVERDUE");
    await recordPayment(fin.ctx, { scheduleId: s.id, amount: "500", currency: "USD", receivedAt: day(0), method: "CASH", status: "CONFIRMED", reference: "D-1" });
    expect((await prisma.paymentSchedule.findUnique({ where: { id: s.id } })).status).toBe("OVERDUE");
    const p2 = await recordPayment(fin.ctx, { scheduleId: s.id, amount: "1500", currency: "USD", receivedAt: day(0), method: "CASH", status: "CONFIRMED", reference: "D-2" });
    expect((await prisma.paymentSchedule.findUnique({ where: { id: s.id } })).status).toBe("PAID");
    await changePaymentStatus(fin.ctx, { paymentId: p2.id, status: "REFUNDED", reason: "Duplicate transfer" });
    expect((await prisma.paymentSchedule.findUnique({ where: { id: s.id } })).status).toBe("OVERDUE");
    await expect(recordPayment(fin.ctx, { scheduleId: s.id, amount: "1600", currency: "USD", receivedAt: day(0), method: "CASH", status: "CONFIRMED", reference: "D-3" })).rejects.toThrow(/exceeds/);
  });
});

describe("expenses, budgets and profitability", () => {
  it("enforces the approval workflow and only counts approved expenses", async () => {
    const cat = await prisma.expenseCategory.findFirst({ where: { orgId: A.org.id, key: "hosting" } });
    const e1 = await saveExpense(dev.ctx, { projectId: proj.id, categoryId: cat.id, title: "Server", amount: "600", currency: "USD", date: day(0) });
    const e2 = await saveExpense(dev.ctx, { projectId: proj.id, categoryId: cat.id, title: "Junk", amount: "999", currency: "USD", date: day(0) });
    const own = await saveExpense(fin.ctx, { projectId: proj.id, categoryId: cat.id, title: "Mine", amount: "5", currency: "USD", date: day(0) });
    await expect(decideExpense(fin.ctx, { expenseId: own.id, decision: "APPROVED" })).rejects.toThrow(/own expense/);
    await expect(decideExpense(fin.ctx, { expenseId: e2.id, decision: "REJECTED" })).rejects.toThrow(/reason/);
    await decideExpense(fin.ctx, { expenseId: e1.id, decision: "APPROVED" });
    await decideExpense(fin.ctx, { expenseId: e2.id, decision: "REJECTED", note: "Not project related" });
    await expect(decideExpense(fin.ctx, { expenseId: e1.id, decision: "REJECTED", note: "x" })).rejects.toThrow(/already/);
    const { fin: f } = await projectFinancials(A.ownerCtx, proj.id);
    expect(f.actualCost).toBe(600);
    expect(f.pendingExpenses).toBe(5);
    expect(f.remainingBudget).toBe(400);
    expect(f.budgetUtilization).toBe(60);
    // collected = 400+100+500 (invoice) + 500 (schedule) + 60 (concurrent) = 1560
    expect(f.collected).toBe(1560);
    expect(f.actualProfit).toBe(f.recognizedRevenue - 600);
    expect(f.cashProfit).toBe(960);
  });

  it("raises budget alerts once per threshold and re-arms after budget increases", async () => {
    const alerts = await prisma.budgetAlert.findMany({ where: { projectId: proj.id } });
    expect(alerts.map((a) => a.kind).sort()).toEqual(["BUDGET_50"]);
    const cat = await prisma.expenseCategory.findFirst({ where: { orgId: A.org.id, key: "apis" } });
    const e = await saveExpense(dev.ctx, { projectId: proj.id, categoryId: cat.id, title: "API credits", amount: "500", currency: "USD", date: day(0) });
    await decideExpense(fin.ctx, { expenseId: e.id, decision: "APPROVED" });
    const kinds = (await prisma.budgetAlert.findMany({ where: { projectId: proj.id } })).map((a) => a.kind).sort();
    expect(kinds).toEqual(["BUDGET_100", "BUDGET_50", "BUDGET_75", "BUDGET_90"]);
    expect(await checkProjectBudgetAlerts(A.org.id, proj.id)).toEqual([]);
    const notes = await prisma.notification.count({ where: { type: "BUDGET" } });
    expect(notes).toBeGreaterThan(0);
    // raising the budget re-arms higher thresholds and records a budget change
    await updateProject(A.ownerCtx, { ...projectInput({ clientId: client.id, contractValue: "10000", budget: "5000", memberIds: [dev.user.id] }), id: proj.id, budgetChangeReason: "Phase 2 approved" });
    await checkProjectBudgetAlerts(A.org.id, proj.id);
    expect((await prisma.budgetAlert.findMany({ where: { projectId: proj.id } })).length).toBe(0);
    const bc = await prisma.budgetChange.findFirst({ where: { projectId: proj.id, field: "budget" } });
    expect(bc.reason).toBe("Phase 2 approved");
    expect(bc.changedById).toBe(A.owner.id);
  });

  it("auto-approves small expenses when configured", async () => {
    await updateWorkflowSettings(A.ownerCtx, { ...DEFAULT_ORG_SETTINGS, expenseAutoApproveBelow: 20 });
    const devCtx = await ctxFor(dev.user.id, A.org.id);
    const cat = await prisma.expenseCategory.findFirst({ where: { orgId: A.org.id } });
    const small = await saveExpense(devCtx, { categoryId: cat.id, title: "Coffee for client", amount: "12", currency: "USD", date: day(0) });
    const big = await saveExpense(devCtx, { categoryId: cat.id, title: "Laptop", amount: "1200", currency: "USD", date: day(0) });
    expect(small.status).toBe("APPROVED");
    expect(big.status).toBe("PENDING");
  });

  it("consolidates multiple currencies with manual rates and keeps originals", async () => {
    await addExchangeRate(fin.ctx, { currency: "ETB", rateToBase: "0.0075", effectiveDate: day(-30) });
    const p = await createProject(A.ownerCtx, projectInput({ name: "Addis portal", currency: "ETB", contractValue: "1000000", budget: "400000" }));
    await recordPayment(fin.ctx, { projectId: p.id, amount: "200000", currency: "ETB", receivedAt: day(0), method: "BANK_TRANSFER", status: "CONFIRMED", reference: "CBE-1" });
    const ov = await orgFinancialOverview(fin.ctx, {});
    const row = ov.projects.find((x) => x.id === p.id);
    expect(row.collected).toBe(200000);
    expect(row.base.collected).toBe(1500);
    const stored = await prisma.payment.findFirst({ where: { reference: "CBE-1" } });
    expect(stored.amount.toString()).toBe("200000");
    expect(stored.currency).toBe("ETB");
  });
});

describe("milestones", () => {
  it("auto-calculates progress and runs manager + client approval", async () => {
    const shared = await createProject(A.ownerCtx, projectInput({ name: "Portal", clientId: client.id, clientPortalEnabled: true, clientApprovalRequired: true }));
    const t1 = await createTask(A.ownerCtx, taskInput(shared.id, { title: "a" }));
    const t2 = await createTask(A.ownerCtx, taskInput(shared.id, { title: "b" }));
    const m = await saveMilestone(A.ownerCtx, { projectId: shared.id, title: "Beta", progressMode: "AUTO", paymentAmount: "2500", taskIds: [t1.id, t2.id], clientApprovalRequired: false });
    await completeTask(A.ownerCtx, { taskId: t1.id });
    let [mp] = await milestonesWithProgress({ id: m.id });
    expect(mp.progress).toBe(50);
    expect(mp.clientApprovalRequired).toBe(true);
    await expect(decideMilestone(A.ownerCtx, { milestoneId: m.id, decision: "APPROVED" })).rejects.toThrow(/not awaiting/);
    await submitMilestone(A.ownerCtx, { milestoneId: m.id });
    await decideMilestone(A.ownerCtx, { milestoneId: m.id, decision: "APPROVED", comment: "Good" });
    expect((await prisma.milestone.findUnique({ where: { id: m.id } })).approvalStatus).toBe("AWAITING_CLIENT");
    const c = await addMember(A.org, "CLIENT", { clientId: client.id });
    await clientDecideMilestone(c.ctx, { milestoneId: m.id, decision: "APPROVED", comment: "Looks great" });
    const final = await prisma.milestone.findUnique({ where: { id: m.id }, include: { approvals: true } });
    expect(final.approvalStatus).toBe("APPROVED");
    expect(final.approvals.map((a) => a.stage)).toEqual(["SUBMISSION", "MANAGER", "CLIENT"]);
    [mp] = await milestonesWithProgress({ id: m.id });
    expect(mp.progress).toBe(100);
  });

  it("logs manual progress updates", async () => {
    const m = await saveMilestone(A.ownerCtx, { projectId: proj.id, title: "Design", progressMode: "AUTO", paymentAmount: "0", taskIds: [] });
    await updateMilestoneProgress(A.ownerCtx, { milestoneId: m.id, progress: 40, reason: "Wireframes done" });
    await updateMilestoneProgress(A.ownerCtx, { milestoneId: m.id, progress: 70, reason: "Mockups done" });
    const logs = await prisma.milestoneProgressLog.findMany({ where: { milestoneId: m.id }, orderBy: { createdAt: "asc" } });
    expect(logs.map((l) => [l.previous, l.next])).toEqual([[0, 40], [40, 70]]);
    const [mp] = await milestonesWithProgress({ id: m.id });
    expect(mp.progress).toBe(70);
  });
});

describe("audit trail integrity", () => {
  it("is hash-chained, verifiable and append-only", async () => {
    const v = await verifyAuditChain(prisma, A.org.id);
    expect(v.valid).toBe(true);
    expect(v.checked).toBeGreaterThan(20);
    const row = await prisma.auditLog.findFirst({ where: { orgId: A.org.id } });
    await expect(prisma.auditLog.update({ where: { id: row.id }, data: { summary: "x" } })).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(/append-only/);
    await expect(prisma.$executeRawUnsafe(`DELETE FROM "AuditLog" WHERE id = '${row.id}'`)).rejects.toThrow(/append-only/);
    // a tampered copy no longer matches its hash
    const tampered = { ...row, summary: "Approved expense of 1 USD", createdAt: row.createdAt.toISOString() };
    expect(hashEntry(row.prevHash, tampered)).not.toBe(row.hash);
  });

  it("keeps the chain consistent under concurrent writes", async () => {
    await Promise.all(Array.from({ length: 15 }, (_, i) => writeAudit(prisma, { orgId: A.org.id, action: "test.concurrent", entityType: "Test", summary: `entry ${i}`, after: { b: 1, a: [2, { z: 1, y: 2 }] } })));
    const v = await verifyAuditChain(prisma, A.org.id);
    expect(v.valid).toBe(true);
  });

  it("records financial accountability (creator, before/after)", async () => {
    const logs = await prisma.auditLog.findMany({ where: { orgId: A.org.id, action: { in: ["payment.record", "expense.approved", "project.budget_change", "invoice.create"] } } });
    const actions = new Set(logs.map((l) => l.action));
    expect([...actions].sort()).toEqual(["expense.approved", "invoice.create", "payment.record", "project.budget_change"]);
    expect(logs.every((l) => l.actorId)).toBe(true);
    const budget = logs.find((l) => l.action === "project.budget_change");
    expect(budget.before).toBeTruthy();
    expect(budget.after).toBeTruthy();
  });
});

describe("report generation and exports", () => {
  it("generates every management report from live data in CSV, Excel and PDF", async () => {
    for (const key of Object.keys(REPORTS)) {
      const r = await generateReport(A.ownerCtx, key, {});
      expect(r.columns.length).toBeGreaterThan(0);
      const csv = reportToCSV(r);
      expect(csv.split("\r\n")[0]).toContain(r.columns[0].label);
      const pdf = await reportToPDF(r);
      expect(pdf.slice(0, 4).toString()).toBe("%PDF");
      const xlsx = await reportToXLSX(r);
      expect(xlsx.slice(0, 2).toString()).toBe("PK");
    }
  });

  it("CSV export neutralizes formula injection", () => {
    const csv = reportToCSV({ columns: [{ key: "a", label: "A" }], rows: [{ a: "=HYPERLINK(\"x\")" }, { a: "-12.5" }] });
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("\r\n-12.5");
  });

  it("renders an invoice PDF", async () => {
    const inv = await prisma.invoice.findFirst({ where: { orgId: A.org.id, status: "PAID" }, include: { items: true, client: true, project: true } });
    const pdf = await invoiceToPDF({ invoice: inv, org: A.org, client: inv.client, project: inv.project, paid: inv.total });
    expect(pdf.slice(0, 4).toString()).toBe("%PDF");
  });
});
