import { describe, it, expect } from "vitest";
import { computeFinancials, computeInvoiceTotals, computeInvoiceLine, deriveScheduleStatus, deriveInvoiceStatus, validateAllocation, invoicePaymentStatus } from "@/lib/calc/finance";
import { makeConverter, pct } from "@/lib/calc/money";

describe("computeFinancials", () => {
  const base = {
    currency: "USD", contractValue: 10000, budget: 4000, estimatedCost: 3000,
    invoices: [
      { id: "i1", total: "5000.00", status: "SENT", currency: "USD" },
      { id: "i2", total: "2000.00", status: "DRAFT", currency: "USD" },
      { id: "i3", total: "1000.00", status: "CANCELLED", currency: "USD" },
    ],
    payments: [
      { amount: "3000", status: "CONFIRMED", invoiceId: "i1", currency: "USD" },
      { amount: "1000", status: "CONFIRMED", invoiceId: null, currency: "USD" },
      { amount: "500", status: "PENDING", invoiceId: "i1", currency: "USD" },
      { amount: "200", status: "REFUNDED", invoiceId: null, currency: "USD" },
    ],
    expenses: [
      { amount: "1200.50", status: "APPROVED", currency: "USD" },
      { amount: "300", status: "PENDING", currency: "USD" },
      { amount: "999", status: "REJECTED", currency: "USD" },
    ],
  };

  it("separates cash collected from recognized revenue", () => {
    const f = computeFinancials(base);
    expect(f.totalInvoiced).toBe(5000);
    expect(f.collected).toBe(4000);
    expect(f.outstanding).toBe(2000);
    expect(f.recognizedRevenue).toBe(6000);
  });

  it("only counts approved expenses as actual cost", () => {
    const f = computeFinancials(base);
    expect(f.actualCost).toBe(1200.5);
    expect(f.pendingExpenses).toBe(300);
    expect(f.remainingBudget).toBe(2799.5);
    expect(f.budgetUtilization).toBe(30);
  });

  it("calculates profit and margin", () => {
    const f = computeFinancials(base);
    expect(f.actualProfit).toBe(4799.5);
    expect(f.cashProfit).toBe(2799.5);
    expect(f.profitMargin).toBe(80);
    expect(f.estimatedProfit).toBe(7000);
  });

  it("excludes invoice tax from revenue and profit but not from what the client owes", () => {
    const f = computeFinancials({
      currency: "USD", contractValue: 1000,
      invoices: [{ id: "i1", total: "1150", taxTotal: "150", status: "SENT", currency: "USD" }],
      payments: [{ invoiceId: "i1", amount: "575", status: "CONFIRMED", currency: "USD" }],
      expenses: [{ amount: "200", status: "APPROVED", currency: "USD" }],
    });
    expect(f.totalInvoiced).toBe(1150);
    expect(f.outstanding).toBe(575); // gross: the client still owes tax
    expect(f.invoicedNet).toBe(1000);
    expect(f.taxInvoiced).toBe(150);
    expect(f.recognizedRevenue).toBe(1000);
    expect(f.actualProfit).toBe(800);
    expect(f.collected).toBe(575);
    expect(f.collectedNet).toBe(500); // half the invoice paid → half its tax
    expect(f.cashProfit).toBe(300);
    expect(f.profitMargin).toBe(80);
  });

  it("never divides by zero", () => {
    const f = computeFinancials({ currency: "USD" });
    expect(f.profitMargin).toBeNull();
    expect(f.budgetUtilization).toBeNull();
    expect(f.collectionRate).toBeNull();
    expect(f.actualProfit).toBe(0);
  });

  it("converts foreign-currency transactions with manual rates and reports missing rates", () => {
    const f = computeFinancials({
      currency: "ETB", baseCurrency: "USD", rates: { ETB: "0.008", EUR: "1.1" },
      payments: [{ amount: "100", status: "CONFIRMED", currency: "EUR" }],
      expenses: [{ amount: "10", status: "APPROVED", currency: "GBP" }],
    });
    // 100 EUR = 110 USD = 13750 ETB
    expect(f.collected).toBe(13750);
    expect(f.actualCost).toBe(0);
    expect(f.missingRates).toContain("GBP");
  });

  it("avoids floating point drift", () => {
    const f = computeFinancials({ currency: "USD", expenses: [0.1, 0.2, 0.3].map((a) => ({ amount: a, status: "APPROVED", currency: "USD" })) });
    expect(f.actualCost).toBe(0.6);
  });
});

describe("invoice calculations", () => {
  it("computes line amount with discount and tax", () => {
    const l = computeInvoiceLine({ quantity: 3, unitPrice: "100", discountPct: 10, taxPct: 15 });
    expect(l.base.toFixed(2)).toBe("300.00");
    expect(l.discount.toFixed(2)).toBe("30.00");
    expect(l.tax.toFixed(2)).toBe("40.50");
    expect(l.amount.toFixed(2)).toBe("310.50");
  });
  it("totals multiple lines", () => {
    const t = computeInvoiceTotals([
      { quantity: 1, unitPrice: 1000, taxPct: 15 },
      { quantity: 2.5, unitPrice: 40, discountPct: 5 },
    ]);
    expect(t.subtotal).toBe("1100.00");
    expect(t.discountTotal).toBe("5.00");
    expect(t.taxTotal).toBe("150.00");
    expect(t.total).toBe("1245.00");
  });
});

describe("statuses", () => {
  const now = new Date("2026-06-10T12:00:00Z");
  it("derives schedule statuses", () => {
    expect(deriveScheduleStatus({ amount: 100, paid: 0, dueDate: "2026-06-20", now })).toBe("PENDING");
    expect(deriveScheduleStatus({ amount: 100, paid: 40, dueDate: "2026-06-20", now })).toBe("PARTIALLY_PAID");
    expect(deriveScheduleStatus({ amount: 100, paid: 100, dueDate: "2026-06-01", now })).toBe("PAID");
    expect(deriveScheduleStatus({ amount: 100, paid: 40, dueDate: "2026-06-09", now })).toBe("OVERDUE");
    expect(deriveScheduleStatus({ amount: 100, paid: 0, dueDate: "2026-06-10", now })).toBe("PENDING");
    expect(deriveScheduleStatus({ amount: 100, paid: 0, cancelledAt: now, now })).toBe("CANCELLED");
    expect(deriveScheduleStatus({ amount: 100, paid: 100, refundedAt: now, now })).toBe("REFUNDED");
  });
  it("derives invoice statuses", () => {
    expect(deriveInvoiceStatus({ status: "SENT", total: 100, paid: 0, dueDate: "2026-06-01", now })).toBe("OVERDUE");
    expect(deriveInvoiceStatus({ status: "PARTIALLY_PAID", total: 100, paid: 100, dueDate: "2026-06-01", now })).toBe("PAID");
    expect(deriveInvoiceStatus({ status: "DRAFT", total: 100, paid: 0, dueDate: "2026-06-01", now })).toBe("DRAFT");
    expect(invoicePaymentStatus({ status: "SENT", total: 100, paid: 50 })).toBe("PARTIALLY_PAID");
  });
});

describe("payment allocation", () => {
  const invoice = { status: "SENT", total: "1000.00", currency: "USD" };
  it("prevents over-allocation", () => {
    expect(validateAllocation({ invoice, alreadyPaid: "800", amount: "300", currency: "USD" })).toMatch(/exceeds/);
    expect(validateAllocation({ invoice, alreadyPaid: "800", amount: "200", currency: "USD" })).toBeNull();
  });
  it("rejects currency mismatch, cancelled and draft invoices", () => {
    expect(validateAllocation({ invoice, alreadyPaid: 0, amount: 10, currency: "EUR" })).toMatch(/currency/);
    expect(validateAllocation({ invoice: { ...invoice, status: "CANCELLED" }, alreadyPaid: 0, amount: 10, currency: "USD" })).toMatch(/cancelled/);
    expect(validateAllocation({ invoice: { ...invoice, status: "DRAFT" }, alreadyPaid: 0, amount: 10, currency: "USD" })).toMatch(/Send/);
  });
  it("rejects non-positive amounts", () => {
    expect(validateAllocation({ invoice, alreadyPaid: 0, amount: 0, currency: "USD" })).toMatch(/greater/);
  });
});

describe("money helpers", () => {
  it("pct handles zero", () => { expect(pct(5, 0)).toBeNull(); expect(pct(1, 3)).toBe(33.3); });
  it("converter between non-base currencies", () => {
    const c = makeConverter("USD", { EUR: 1.1, ETB: 0.0075 });
    expect(c.convert(110, "USD", "EUR").toFixed(2)).toBe("100.00");
    expect(c.convert(1, "EUR", "ETB").toFixed(4)).toBe("146.6667");
  });
});
