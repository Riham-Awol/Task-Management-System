import { describe, it, expect } from "vitest";
import { computeVerification, monthlyAverage, findDoubleCount, checkTransition, savingsBucket, monthsBetween } from "@/lib/cost/savings";
import { threeWayMatch, validateInvoiceArithmetic } from "@/lib/cost/match";
import { normalizeName, normalizeInvoiceNumber } from "@/lib/cost/normalize";
import { duplicateInvoices, duplicatePayments, priceIncreases, priceVariance, licenseFindings, subscriptionOverlaps, budgetFindings, duplicateSuppliers, unusualAmounts, untrackedRecurring, spendIncreases, branchUtilityOutliers } from "@/lib/cost/detection";
import { parseCSV, validateImport, mapHeaders, templateCSV, IMPORT_TEMPLATES } from "@/lib/cost/imports";
import { makeConverter } from "@/lib/calc/money";

const now = new Date("2026-12-01T00:00:00Z");
const ago = (d) => new Date(now.getTime() - d * 86400000);

describe("savings verification", () => {
  it("matches the spec example: 8000 → 5500 = 2500/month, 30000/year", () => {
    const r = computeVerification({ baselineMonthly: 8000, actualMonthly: 5500, months: 3 });
    expect(r.monthlyReduction).toBe(2500);
    expect(r.annualizedRecurring).toBe(30000);
    expect(r.recurringRealized).toBe(7500);
    expect(r.netSavings).toBe(7500);
  });
  it("net = recurring + one-time − implementation cost; volume factor adjusts baseline", () => {
    const r = computeVerification({ baselineMonthly: 8000, actualMonthly: 5500, months: 2, oneTimeSavings: 1000, implementationCost: 3000, volumeFactor: 1.1 });
    expect(r.adjustedBaseline).toBe(8800);
    expect(r.monthlyReduction).toBe(3300);
    expect(r.grossSavings).toBe(7600);
    expect(r.netSavings).toBe(4600);
  });
  it("rejects zero-length periods", () => {
    expect(() => computeVerification({ baselineMonthly: 1, actualMonthly: 0, months: 0 })).toThrow();
  });
  it("monthly average excludes one-time spend", () => {
    const rows = [
      { date: "2026-01-10", baseAmount: 1000 }, { date: "2026-02-10", baseAmount: 1000 }, { date: "2026-03-10", baseAmount: 1000 },
      { date: "2026-02-15", baseAmount: 9000, isOneTime: true },
    ];
    const r = monthlyAverage(rows, "2026-01-01", "2026-03-31");
    expect(r.total).toBe(3000);
    expect(r.excludedOneTime).toBe(9000);
    expect(r.months).toBeCloseTo(2.96, 1);
    expect(monthsBetween("2026-01-01", "2026-12-31")).toBeCloseTo(12, 1);
  });
  it("prevents double counting on overlapping verified periods of the same target", () => {
    const existing = [{ id: "v1", status: "VERIFIED", targetType: "Subscription", targetId: "s1", verifyStart: "2026-01-01", verifyEnd: "2026-03-31" }];
    expect(findDoubleCount(existing, { targetType: "Subscription", targetId: "s1", verifyStart: "2026-03-01", verifyEnd: "2026-05-31" })?.id).toBe("v1");
    expect(findDoubleCount(existing, { targetType: "Subscription", targetId: "s1", verifyStart: "2026-04-01", verifyEnd: "2026-06-30" })).toBeNull();
    expect(findDoubleCount(existing, { targetType: "Subscription", targetId: "s2", verifyStart: "2026-01-01", verifyEnd: "2026-03-31" })).toBeNull();
  });
});

describe("opportunity lifecycle", () => {
  const mgr = { perms: new Set(["savings.manage"]), userId: "m" };
  const cfo = { perms: new Set(["savings.manage", "savings.approve"]), userId: "c" };
  const owner = { perms: new Set(), userId: "o" };
  it("enforces allowed transitions and permissions", () => {
    expect(checkTransition({ status: "NEW" }, "UNDER_REVIEW", mgr)).toBeNull();
    expect(checkTransition({ status: "UNDER_REVIEW" }, "APPROVED", mgr)).toMatch(/permission/);
    expect(checkTransition({ status: "UNDER_REVIEW" }, "APPROVED", cfo)).toBeNull();
    expect(checkTransition({ status: "NEW" }, "IMPLEMENTED", cfo)).toMatch(/Cannot move/);
    expect(checkTransition({ status: "IMPLEMENTED" }, "VERIFIED", cfo)).toMatch(/verification/);
  });
  it("lets the responsible owner progress implementation", () => {
    expect(checkTransition({ status: "APPROVED", ownerId: "o" }, "IN_PROGRESS", owner)).toBeNull();
    expect(checkTransition({ status: "APPROVED", ownerId: "x" }, "IN_PROGRESS", owner)).toMatch(/permission/);
  });
  it("requires reasons for rejection and backwards moves", () => {
    expect(checkTransition({ status: "UNDER_REVIEW" }, "REJECTED", cfo)).toMatch(/reason/);
    expect(checkTransition({ status: "UNDER_REVIEW" }, "REJECTED", cfo, "Not feasible")).toBeNull();
    expect(checkTransition({ status: "IMPLEMENTED" }, "IN_PROGRESS", cfo)).toMatch(/reason/);
  });
  it("estimated savings never count as verified", () => {
    expect(savingsBucket("IMPLEMENTED")).toBe("implemented");
    expect(savingsBucket("APPROVED")).toBe("approved");
    expect(savingsBucket("REJECTED")).toBe("excluded");
  });
});

describe("three-way match", () => {
  const po = { id: "po", number: "PO-1", currency: "USD", items: [{ id: "a", description: "Paper", quantity: 10, unitPrice: 5 }, { id: "b", description: "Toner", quantity: 2, unitPrice: 80 }] };
  const receipts = [{ items: [{ purchaseOrderItemId: "a", quantityReceived: 10 }, { purchaseOrderItemId: "b", quantityReceived: 1 }] }];
  const inv = (items, extra = {}) => {
    const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
    const tax = items.reduce((s, i) => s + (i.quantity * i.unitPrice * (i.taxPct || 0)) / 100, 0);
    return { currency: "USD", subtotal, taxTotal: tax, total: subtotal + tax, items: items.map((i) => ({ ...i, lineTotal: i.quantity * i.unitPrice })), ...extra };
  };
  it("matches a correct invoice", () => {
    const r = threeWayMatch({ po, receipts, invoice: inv([{ id: "1", description: "Paper", purchaseOrderItemId: "a", quantity: 10, unitPrice: 5, taxPct: 15 }]) });
    expect(r.status).toBe("MATCHED");
  });
  it("flags price above PO, quantity not received and unmatched lines", () => {
    const r = threeWayMatch({
      po, receipts,
      invoice: inv([
        { id: "1", description: "Paper", purchaseOrderItemId: "a", quantity: 10, unitPrice: 6 },
        { id: "2", description: "Toner", purchaseOrderItemId: "b", quantity: 2, unitPrice: 80 },
        { id: "3", description: "Stapler", quantity: 1, unitPrice: 20 },
      ]),
    });
    const codes = r.issues.map((i) => i.code).sort();
    expect(codes).toEqual(["PRICE_ABOVE_PO", "QTY_NOT_RECEIVED", "UNMATCHED_LINE"]);
    expect(r.potentialOverbilling).toBe(10 + 80 + 20);
  });
  it("counts quantities already billed on other invoices", () => {
    const r = threeWayMatch({ po, receipts, invoice: inv([{ id: "1", description: "Paper", purchaseOrderItemId: "a", quantity: 5, unitPrice: 5 }]), alreadyInvoiced: { a: 10 } });
    expect(r.issues[0].code).toBe("QTY_ABOVE_PO");
  });
  it("reports missing PO without guessing", () => {
    const r = threeWayMatch({ po: null, invoice: inv([{ id: "1", description: "x", quantity: 1, unitPrice: 1 }]) });
    expect(r.issues.map((i) => i.code)).toEqual(["NO_PO"]);
  });
  it("validates tax arithmetic", () => {
    const bad = inv([{ id: "1", description: "Paper", quantity: 10, unitPrice: 5, taxPct: 15 }], { taxTotal: 10, total: 60 });
    expect(validateInvoiceArithmetic(bad).issues.map((i) => i.code)).toEqual(["TAX_MISMATCH"]);
  });
});

describe("normalization", () => {
  it("normalizes names and invoice numbers", () => {
    expect(normalizeName("Acme Supplies PLC.")).toBe("acme supplies");
    expect(normalizeName("ACME supplies, Ltd")).toBe("acme supplies");
    expect(normalizeInvoiceNumber("INV-00042")).toBe("INV42");
    expect(normalizeInvoiceNumber("inv 42")).toBe("INV42");
  });
});

describe("leakage detection", () => {
  it("finds exact and near duplicate invoices", () => {
    const base = { supplierId: "s", supplierName: "Acme", status: "RECEIVED" };
    const f = duplicateInvoices([
      { ...base, id: "1", invoiceNumber: "INV-0042", normalizedNumber: "INV42", invoiceDate: "2026-11-01", baseTotal: 100 },
      { ...base, id: "2", invoiceNumber: "INV42", normalizedNumber: "INV42", invoiceDate: "2026-11-03", baseTotal: 100 },
      { ...base, id: "3", invoiceNumber: "INV-50", normalizedNumber: "INV50", invoiceDate: "2026-11-20", baseTotal: 300 },
      { ...base, id: "4", invoiceNumber: "INV-51", normalizedNumber: "INV51", invoiceDate: "2026-11-24", baseTotal: 300 },
      { ...base, id: "5", invoiceNumber: "INV-52", normalizedNumber: "INV52", invoiceDate: "2026-11-24", baseTotal: 300, status: "REJECTED" },
    ]);
    expect(f.map((x) => [x.type, x.confidence])).toEqual([["DUPLICATE_INVOICE", "HIGH"], ["POSSIBLE_DUPLICATE_INVOICE", "MEDIUM"]]);
    expect(f[0].impactAmount).toBe(100);
  });
  it("finds duplicate payments within 3 days only", () => {
    const t = (id, date) => ({ id, date, supplierId: "s", supplierName: "Fuel Co", description: "Fuel", baseAmount: 250 });
    expect(duplicatePayments([t("a", "2026-11-01"), t("b", "2026-11-02"), t("c", "2026-11-20")])).toHaveLength(1);
  });
  it("detects supplier price increases with 12-month quantity impact", () => {
    const l = (id, date, price, qty) => ({ id, kind: "PurchaseOrderItem", supplierId: "s", supplierName: "Acme", itemKey: "paper", description: "Paper", baseUnitPrice: price, quantity: qty, date });
    const f = priceIncreases([l("1", ago(200), 5, 100), l("2", ago(100), 5, 100), l("3", ago(10), 6, 100)], { now });
    expect(f).toHaveLength(1);
    expect(f[0].evidence.figures.increasePct).toBe(20);
    expect(f[0].impactAmount).toBe(300);
    expect(priceIncreases([l("1", ago(50), 5, 1), l("2", ago(10), 5.2, 1)], { now })).toHaveLength(0);
  });
  it("compares prices across suppliers", () => {
    const l = (id, sup, price) => ({ id, kind: "PurchaseOrderItem", supplierId: sup, supplierName: sup, itemKey: "paper", description: "Paper", baseUnitPrice: price, quantity: 10, date: ago(5) });
    const f = priceVariance([l("1", "A", 5), l("2", "B", 7)], { now });
    expect(f[0].impactAmount).toBe(20);
  });
  it("license findings: unassigned seats, leavers, inactivity only with evidence", () => {
    const sub = {
      id: "z", name: "Zoom", vendor: "Zoom", status: "ACTIVE", monthlyBaseCost: 100, seatsPurchased: 10, departmentName: "Sales",
      licenses: [
        { id: "l1", assigneeEmail: "a@x.com", activitySource: "IMPORT", lastActiveAt: ago(90) },
        { id: "l2", assigneeEmail: "B@x.com", activitySource: "NONE", lastActiveAt: null },
        { id: "l3", assigneeEmail: "c@x.com", activitySource: "IMPORT", lastActiveAt: ago(2) },
      ],
    };
    const f = licenseFindings([sub], [{ email: "b@x.com", status: "TERMINATED", departmentName: "Sales" }], { now });
    const byType = Object.fromEntries(f.map((x) => [x.type, x]));
    expect(byType.UNASSIGNED_SEATS.impactAmount).toBe(7 * 10 * 12);
    expect(byType.INACTIVE_LICENSES.evidence.figures.inactive).toBe(1); // l2 has no evidence → not counted
    expect(byType.LEAVER_LICENSES.departments).toEqual(expect.arrayContaining(["IT", "HR"]));
    // No activity data at all → no inactivity claims
    const noData = licenseFindings([{ ...sub, licenses: sub.licenses.map((l) => ({ ...l, activitySource: "NONE" })) }], [], { now });
    expect(noData.some((x) => x.type === "INACTIVE_LICENSES")).toBe(false);
  });
  it("renewal reminders carry no savings claim", () => {
    const f = licenseFindings([{ id: "r", name: "CRM", status: "ACTIVE", monthlyBaseCost: 50, seatsPurchased: 0, autoRenew: true, renewalDate: new Date(now.getTime() + 10 * 86400000), licenses: [] }], [], { now });
    expect(f[0].type).toBe("RENEWAL_DUE");
    expect(f[0].impactAmount).toBeNull();
  });
  it("finds duplicate subscriptions and overlapping tools across departments", () => {
    const s = (id, name, vendor, dept, cost, tag) => ({ id, name, vendor, departmentName: dept, monthlyBaseCost: cost, status: "ACTIVE", functionTag: tag, licenses: [] });
    const f = subscriptionOverlaps([s("1", "Zoom Business", "Zoom", "Sales", 200, "video"), s("2", "Zoom Business", "Zoom Inc", "HR", 100, "video"), s("3", "Teams", "Microsoft", "IT", 50, "video")]);
    expect(f.find((x) => x.type === "DUPLICATE_SUBSCRIPTION").impactAmount).toBe(1200);
    expect(f.find((x) => x.type === "OVERLAPPING_TOOLS").confidence).toBe("LOW");
  });
  it("budget overrun and run-rate forecast", () => {
    const f = budgetFindings([
      { id: "a", name: "IT", amount: 1000, spent: 1200, periodStart: ago(30), periodEnd: ago(-30) },
      { id: "b", name: "Ops", amount: 1000, spent: 800, periodStart: ago(30), periodEnd: ago(-30) },
      { id: "c", name: "HR", amount: 1000, spent: 300, periodStart: ago(30), periodEnd: ago(-30) },
    ], { now });
    expect(f.map((x) => x.type)).toEqual(["BUDGET_OVERRUN", "BUDGET_FORECAST_OVERRUN"]);
  });
  it("duplicate suppliers by tax id or normalized name", () => {
    const f = duplicateSuppliers([
      { id: "1", name: "Acme PLC", normalizedName: "acme", taxId: "T-1" },
      { id: "2", name: "ACME", normalizedName: "acme", taxId: "t1" },
    ]);
    expect(f).toHaveLength(1);
    expect(f[0].confidence).toBe("HIGH");
  });
  it("unusual amounts need enough history", () => {
    const tx = (i, amt) => ({ id: `t${i}`, supplierId: "s", supplierName: "S", description: "x", date: ago(80 - i * 10), baseAmount: amt });
    expect(unusualAmounts([1, 2, 3, 4, 5, 6].map((i) => tx(i, 100)).concat(tx(7, 500)), { now })).toHaveLength(1);
    expect(unusualAmounts([tx(1, 100), tx(2, 900)], { now })).toHaveLength(0);
  });
  it("finds monthly charges not in the subscription inventory", () => {
    const tx = (i) => ({ id: `t${i}`, supplierId: "v", supplierName: "Canva", category: "SOFTWARE", description: "Canva", date: ago(90 - i * 30), baseAmount: 30 });
    expect(untrackedRecurring([tx(0), tx(1), tx(2)], [], { now })).toHaveLength(1);
    expect(untrackedRecurring([tx(0), tx(1), tx(2)], [{ supplierId: "v" }], { now })).toHaveLength(0);
  });
  it("workforce spend increases never recommend headcount actions", () => {
    const tx = (i, d, amt) => ({ id: `${i}`, date: ago(d), departmentId: "d", departmentName: "Ops", category: "OVERTIME", baseAmount: amt, description: "OT" });
    const f = spendIncreases([tx(1, 150, 1000), tx(2, 120, 1000), tx(3, 60, 2000), tx(4, 30, 2000)], { now });
    expect(f).toHaveLength(1);
    expect(f[0].recommendation).toMatch(/not a judgement about any individual/);
    expect(f[0].recommendation).not.toMatch(/fire|terminat|dismiss/i);
  });
  it("branch utility outliers per m²", () => {
    const f = branchUtilityOutliers([
      { id: "a", name: "A", areaSqm: 100, utilitySpend: 300 },
      { id: "b", name: "B", areaSqm: 100, utilitySpend: 310 },
      { id: "c", name: "C", areaSqm: 100, utilitySpend: 600 },
    ]);
    expect(f.map((x) => x.title)).toEqual([expect.stringMatching(/^C /)]);
  });
});

describe("currency conversion", () => {
  it("converts original amounts to base and reports missing rates", () => {
    const c = makeConverter("USD", { EUR: "1.10" });
    expect(c.convert(100, "EUR", "USD").toNumber()).toBe(110);
    expect(c.convert(100, "ETB", "USD")).toBeNull();
    expect(c.missing.has("ETB")).toBe(true);
  });
});

describe("imports", () => {
  it("parses quoted CSV with semicolons, CRLF and BOM", () => {
    expect(parseCSV('﻿a;b\r\n"x;1";"say ""hi"""\r\n')).toEqual([["a", "b"], ["x;1", 'say "hi"']]);
    expect(parseCSV('a,b\n"multi\nline",2\n\n')).toEqual([["a", "b"], ["multi\nline", "2"]]);
  });
  it("maps header aliases and reports missing columns", () => {
    const m = mapHeaders("TRANSACTIONS", ["Posting Date", "Vendor", "Amount", "Memo"]);
    expect(Object.values(m.map)).toEqual(["date", "supplier", "amount", "description"]);
    expect(m.missing).toEqual(["currency"]);
  });
  it("validates rows and flags duplicates in-file and against existing data", () => {
    const table = [
      ["date", "description", "amount", "currency", "supplier", "category"],
      ["2026-11-01", "Fuel", "1,250.50", "usd", "Total", "fuel"],
      ["01/11/2026", "Fuel", "1250.50", "USD", "Total", "FUEL"],
      ["2026-13-01", "Bad", "abc", "XYZ", "", "nope"],
      ["2026-11-05", "Rent", "(300)", "EUR", "Landlord", "RENT"],
    ];
    const r = validateImport("TRANSACTIONS", table, { existingKeys: new Set(["tx:2026-11-05|-300.00|EUR|landlord"]) });
    expect(r.rows[0].errors).toEqual([]);
    expect(r.rows[0].data).toMatchObject({ amount: "1250.50", currency: "USD", category: "FUEL" });
    expect(r.rows[1].duplicateOf).toBe("row 2");
    expect(r.rows[2].errors).toHaveLength(4);
    expect(r.rows[3].duplicateOf).toBe("existing record");
  });
  it("every template validates its own example row", () => {
    for (const type of Object.keys(IMPORT_TEMPLATES)) {
      const r = validateImport(type, parseCSV(templateCSV(type)));
      expect(r.rows[0].errors, type).toEqual([]);
    }
  });
});
