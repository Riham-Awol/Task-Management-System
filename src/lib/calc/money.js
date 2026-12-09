import Decimal from "decimal.js";

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

/** Coerce Prisma Decimal / string / number / null into a decimal.js Decimal. */
export function D(value) {
  if (value === null || value === undefined || value === "") return new Decimal(0);
  if (Decimal.isDecimal(value)) return value;
  if (typeof value === "object" && typeof value.toString === "function") return new Decimal(value.toString());
  return new Decimal(value);
}

export function sum(values) {
  return values.reduce((acc, v) => acc.plus(D(v)), new Decimal(0));
}

export function round2(value) {
  return D(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function toNumber(value) {
  return round2(value).toNumber();
}

/** Percentage a/b*100, null when b is zero (never divides by zero). */
export function pct(a, b, dp = 1) {
  const denom = D(b);
  if (denom.isZero()) return null;
  return D(a).div(denom).times(100).toDecimalPlaces(dp).toNumber();
}

/**
 * Build a converter using manual exchange rates.
 * `rates` maps currency → rate to the organization's base currency
 * (1 unit of currency = rate units of base). The base currency is implicitly 1.
 * Returns { convert(amount, from, to) → Decimal|null, missing:Set }.
 */
export function makeConverter(baseCurrency, rates = {}) {
  const missing = new Set();
  const rateOf = (cur) => {
    if (cur === baseCurrency) return new Decimal(1);
    const r = rates[cur];
    if (r === undefined || r === null || D(r).lte(0)) return null;
    return D(r);
  };
  function convert(amount, from, to = baseCurrency) {
    if (from === to) return D(amount);
    const rf = rateOf(from);
    const rt = rateOf(to);
    if (!rf) missing.add(from);
    if (!rt) missing.add(to);
    if (!rf || !rt) return null;
    return D(amount).times(rf).div(rt);
  }
  return { convert, missing };
}

/** Sum amounts held in mixed currencies into `target`, skipping (and recording) unconvertible ones. */
export function sumConverted(items, converter, target, amountKey = "amount") {
  let total = new Decimal(0);
  for (const it of items) {
    const v = converter.convert(it[amountKey], it.currency, target);
    if (v !== null) total = total.plus(v);
  }
  return total;
}

export function formatMoney(value, currency = "USD", opts = {}) {
  const n = typeof value === "number" ? value : D(value).toNumber();
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: opts.compact ? 0 : 2,
      maximumFractionDigits: opts.compact ? 1 : 2,
      notation: opts.compact ? "compact" : "standard",
    }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

export { Decimal };
