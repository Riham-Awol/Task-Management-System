/**
 * Rule-based intent detection for the cost assistant. No external service is
 * involved: each intent maps to a fixed, permission-scoped database query, so
 * the assistant can only report what the records contain.
 */
export const INTENTS = {
  HELP: "What can I ask?",
  SPEND_TOTAL: "Total spend for a period",
  TOP_SUPPLIERS: "Largest suppliers by spend",
  SPEND_BY_CATEGORY: "Spend by category",
  SPEND_BY_DEPARTMENT: "Spend by department",
  SUPPLIER_SPEND: "Spend with one supplier",
  LEAKAGE: "Open leakage findings",
  LICENSES: "Unused, inactive or leaver licenses",
  RENEWALS: "Upcoming subscription renewals",
  SAVINGS: "Estimated vs verified savings",
  OPPORTUNITIES: "Open savings opportunities",
  BUDGETS: "Budgets over or near their limit",
  INVOICES_REVIEW: "Supplier invoices needing review",
  ACTION_REFUSED: "Requests to take actions",
  UNKNOWN: "Not understood",
};

export const EXAMPLE_QUESTIONS = [
  "How much did we spend last month?",
  "Who are our top suppliers?",
  "Show spend by department",
  "How much did we spend with Acme?",
  "Do we have duplicate invoices?",
  "Which licenses are unused?",
  "What renewals are coming up?",
  "How much have we actually saved?",
  "Which budgets are over?",
  "Which invoices need review?",
];

const has = (q, ...words) => words.some((w) => (w instanceof RegExp ? w.test(q) : q.includes(w)));

const FINDING_KEYWORDS = [
  [/duplicate (supplier )?invoice/, ["DUPLICATE_INVOICE", "POSSIBLE_DUPLICATE_INVOICE"]],
  [/duplicate payment|paid twice|double pa/, ["DUPLICATE_PAYMENT"]],
  [/price (increase|rise|hike)|more expensive|raised (the|their) price/, ["PRICE_INCREASE"]],
  [/price variance|different prices/, ["PRICE_VARIANCE"]],
  [/duplicate subscription|overlapping (tool|app|software)|same tool/, ["DUPLICATE_SUBSCRIPTION", "OVERLAPPING_TOOLS"]],
  [/duplicate supplier|duplicate vendor/, ["DUPLICATE_SUPPLIER"]],
  [/unusual|anomal|outlier/, ["UNUSUAL_AMOUNT", "BRANCH_UTILITY_OUTLIER"]],
  [/utilit(y|ies)/, ["BRANCH_UTILITY_OUTLIER"]],
  [/untracked|recurring charge/, ["UNTRACKED_RECURRING"]],
  [/spend(ing)? increase|went up|increase in spend/, ["SPEND_INCREASE"]],
];

export function detectPeriod(q, now = new Date()) {
  const y = now.getUTCFullYear(), m = now.getUTCMonth();
  const range = (from, to, label) => ({ from, to, label });
  if (has(q, "last month", "previous month")) return range(new Date(Date.UTC(y, m - 1, 1)), new Date(Date.UTC(y, m, 1) - 1), "last month");
  if (has(q, "this month", "month to date", "mtd")) return range(new Date(Date.UTC(y, m, 1)), now, "this month to date");
  if (has(q, "this year", "year to date", "ytd")) return range(new Date(Date.UTC(y, 0, 1)), now, "this year to date");
  if (has(q, "last year", "previous year")) return range(new Date(Date.UTC(y - 1, 0, 1)), new Date(Date.UTC(y, 0, 1) - 1), `${y - 1}`);
  if (has(q, "last quarter", "previous quarter")) {
    const qs = Math.floor(m / 3) * 3;
    return range(new Date(Date.UTC(y, qs - 3, 1)), new Date(Date.UTC(y, qs, 1) - 1), "last quarter");
  }
  const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const mm = q.match(new RegExp(`\\b(${months.join("|")})\\b(?:\\s+(\\d{4}))?`));
  if (mm) {
    const mi = months.indexOf(mm[1]);
    const yy = mm[2] ? Number(mm[2]) : mi > m ? y - 1 : y;
    return range(new Date(Date.UTC(yy, mi, 1)), new Date(Date.UTC(yy, mi + 1, 1) - 1), `${mm[1][0].toUpperCase()}${mm[1].slice(1)} ${yy}`);
  }
  return range(new Date(Date.UTC(y, m - 11, 1)), now, "the last 12 months");
}

/** Returns { intent, params }. Supplier names are matched against the org's own supplier list. */
export function classify(question, { supplierNames = [], now = new Date() } = {}) {
  const q = ` ${String(question || "").toLowerCase().replace(/\s+/g, " ").trim()} `;
  if (q.trim().length < 2) return { intent: "HELP", params: {} };
  if (has(q, /\b(fire|firing|lay ?off|layoffs|dismiss (an |the )?employee|terminate (an |the )?employee|who should (we|i) (let go|cut))\b/))
    return { intent: "ACTION_REFUSED", params: { reason: "workforce" } };
  if (has(q, /\b(pay|approve|reject|cancel|delete|remove|send money|transfer|wire)\b.*\b(invoice|payment|subscription|supplier|po|purchase order|opportunit|license)/))
    return { intent: "ACTION_REFUSED", params: { reason: "action" } };
  if (has(q, " help ", "what can you", "what can i ask", "how do i use")) return { intent: "HELP", params: {} };

  const supplier = supplierNames
    .filter((n) => n && n.length >= 3)
    .sort((a, b) => b.length - a.length)
    .find((n) => q.includes(` ${n.toLowerCase()}`) || q.includes(n.toLowerCase()));
  if (supplier && has(q, "spend", "spent", "pay", "paid", "cost", "how much", "invoice", "bill")) return { intent: "SUPPLIER_SPEND", params: { supplier, period: detectPeriod(q, now) } };

  if (has(q, /verified|actually saved|real savings|realized|realised|have we saved|did we save|savings so far/)) return { intent: "SAVINGS", params: {} };
  if (has(q, /opportunit/)) return { intent: "OPPORTUNITIES", params: {} };
  if (has(q, /renew/)) return { intent: "RENEWALS", params: {} };
  if (has(q, /licen[cs]e|seats?\b|inactive users|unused (software|apps?|tools?)/)) return { intent: "LICENSES", params: {} };
  if (has(q, /invoices? (need|needing|to) review|discrepanc|three.way|mismatch|overbill/)) return { intent: "INVOICES_REVIEW", params: {} };
  if (has(q, /budget/)) return { intent: "BUDGETS", params: {} };
  for (const [re, types] of FINDING_KEYWORDS) if (re.test(q)) return { intent: "LEAKAGE", params: { types } };
  if (has(q, /leak|finding|wast|savings? (idea|potential)|where can we save|reduce cost|cut cost/)) return { intent: "LEAKAGE", params: { types: [] } };
  if (has(q, /top supplier|biggest supplier|largest supplier|top vendor|which suppliers|spend most with|most expensive supplier/)) return { intent: "TOP_SUPPLIERS", params: { period: detectPeriod(q, now) } };
  if (has(q, /by department|per department|which department|departments? spend/)) return { intent: "SPEND_BY_DEPARTMENT", params: { period: detectPeriod(q, now) } };
  if (has(q, /by category|per category|which categor|categories|spend breakdown|breakdown/)) return { intent: "SPEND_BY_CATEGORY", params: { period: detectPeriod(q, now) } };
  if (has(q, /how much|total spend|spent|spending|spend\b|costs? (last|this|in)/)) return { intent: "SPEND_TOTAL", params: { period: detectPeriod(q, now) } };
  return { intent: "UNKNOWN", params: {} };
}
