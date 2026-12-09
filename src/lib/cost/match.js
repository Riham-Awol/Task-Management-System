import { D, round2 } from "../calc/money.js";

/**
 * Three-way match: Purchase Order + Goods/Service Receipt + Supplier Invoice.
 * Every problem is reported as an issue for human review — nothing is auto-rejected
 * and nothing is labelled fraud.
 *
 * po:       { id, number, currency, items:[{ id, description, quantity, unitPrice }] } | null
 * receipts: [{ items:[{ purchaseOrderItemId, quantityReceived }] }]
 * invoice:  { currency, subtotal, taxTotal, total, items:[{ id, description, purchaseOrderItemId, quantity, unitPrice, taxPct, lineTotal }] }
 * alreadyInvoiced: { [purchaseOrderItemId]: qty already billed on OTHER non-rejected invoices }
 */
export function threeWayMatch({ po, receipts = [], invoice, alreadyInvoiced = {}, priceTolerancePct = 1 }) {
  const issues = [];
  const add = (code, message, amount = 0, line = null) => issues.push({ code, message, amount: round2(D(amount)).toNumber(), line });

  // Arithmetic checks on the invoice itself (tax validation)
  const tax = validateInvoiceArithmetic(invoice);
  for (const i of tax.issues) issues.push(i);

  if (!po) {
    add("NO_PO", "Invoice is not linked to a purchase order, so prices and quantities cannot be verified.");
    return result(issues);
  }
  if (po.currency !== invoice.currency) add("CURRENCY_MISMATCH", `Invoice currency ${invoice.currency} differs from PO currency ${po.currency}.`);

  const received = {};
  for (const r of receipts) for (const it of r.items) received[it.purchaseOrderItemId] = D(received[it.purchaseOrderItemId] || 0).plus(D(it.quantityReceived));
  const poItems = Object.fromEntries(po.items.map((i) => [i.id, i]));

  for (const line of invoice.items) {
    const label = line.description;
    const pi = line.purchaseOrderItemId && poItems[line.purchaseOrderItemId];
    if (!pi) {
      add("UNMATCHED_LINE", `"${label}" is not on purchase order ${po.number}.`, D(line.unitPrice).times(D(line.quantity)), line.id);
      continue;
    }
    const maxPrice = D(pi.unitPrice).times(D(1).plus(D(priceTolerancePct).div(100)));
    if (D(line.unitPrice).gt(maxPrice)) {
      const over = D(line.unitPrice).minus(D(pi.unitPrice)).times(D(line.quantity));
      add("PRICE_ABOVE_PO", `"${label}" billed at ${D(line.unitPrice).toFixed(2)} vs PO price ${D(pi.unitPrice).toFixed(2)}.`, over, line.id);
    }
    const billedTotal = D(alreadyInvoiced[pi.id] || 0).plus(D(line.quantity));
    const recv = received[pi.id] || D(0);
    if (billedTotal.gt(D(pi.quantity))) {
      const excess = billedTotal.minus(D(pi.quantity));
      add("QTY_ABOVE_PO", `"${label}": ${billedTotal.toString()} billed in total but only ${D(pi.quantity).toString()} ordered.`, excess.times(D(line.unitPrice)), line.id);
    } else if (billedTotal.gt(recv)) {
      const excess = billedTotal.minus(recv);
      add("QTY_NOT_RECEIVED", `"${label}": ${billedTotal.toString()} billed in total but ${recv.toString()} received.`, excess.times(D(line.unitPrice)), line.id);
    }
  }
  return result(issues);
}

function result(issues) {
  const overbilled = issues.reduce((s, i) => s.plus(D(i.amount || 0)), D(0));
  return { status: issues.length ? "DISCREPANCY" : "MATCHED", issues, potentialOverbilling: round2(overbilled).toNumber() };
}

/** Recompute line totals, tax and total; report differences larger than one cent per line. */
export function validateInvoiceArithmetic(invoice) {
  const issues = [];
  let subtotal = D(0), tax = D(0);
  for (const l of invoice.items || []) {
    const net = D(l.quantity).times(D(l.unitPrice));
    subtotal = subtotal.plus(net);
    tax = tax.plus(net.times(D(l.taxPct || 0)).div(100));
    if (l.lineTotal !== undefined && l.lineTotal !== null && net.minus(D(l.lineTotal)).abs().gt(0.01)) {
      issues.push({ code: "LINE_TOTAL_MISMATCH", message: `"${l.description}" line total ${D(l.lineTotal).toFixed(2)} ≠ quantity × price ${net.toFixed(2)}.`, amount: round2(D(l.lineTotal).minus(net).abs()).toNumber(), line: l.id || null });
    }
  }
  const tol = D(0.01).times(Math.max(1, (invoice.items || []).length));
  const expectedTotal = D(invoice.subtotal).plus(D(invoice.taxTotal));
  if (subtotal.minus(D(invoice.subtotal)).abs().gt(tol)) issues.push({ code: "SUBTOTAL_MISMATCH", message: `Subtotal ${D(invoice.subtotal).toFixed(2)} ≠ sum of lines ${subtotal.toFixed(2)}.`, amount: round2(D(invoice.subtotal).minus(subtotal).abs()).toNumber(), line: null });
  if (tax.minus(D(invoice.taxTotal)).abs().gt(tol)) issues.push({ code: "TAX_MISMATCH", message: `Tax ${D(invoice.taxTotal).toFixed(2)} ≠ tax computed from line rates ${round2(tax).toFixed(2)}.`, amount: round2(D(invoice.taxTotal).minus(tax).abs()).toNumber(), line: null });
  if (expectedTotal.minus(D(invoice.total)).abs().gt(0.01)) issues.push({ code: "TOTAL_MISMATCH", message: `Total ${D(invoice.total).toFixed(2)} ≠ subtotal + tax ${expectedTotal.toFixed(2)}.`, amount: round2(D(invoice.total).minus(expectedTotal).abs()).toNumber(), line: null });
  return { subtotal: round2(subtotal).toNumber(), tax: round2(tax).toNumber(), issues };
}
