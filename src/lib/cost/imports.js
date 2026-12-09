// CSV/XLSX import: parsing, header mapping and per-row validation (pure, unit-tested).
import { normalizeName, normalizeEmail } from "./normalize.js";

/** RFC 4180 CSV parser: quotes, escaped quotes, commas/newlines inside quotes, CRLF, BOM. */
export function parseCSV(text) {
  const src = String(text).replace(/^﻿/, "");
  const delim = detectDelimiter(src);
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else field += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ""));
}

function detectDelimiter(src) {
  const first = src.split(/\r?\n/)[0] || "";
  const counts = { ",": 0, ";": 0, "\t": 0 };
  let q = false;
  for (const c of first) {
    if (c === '"') q = !q;
    else if (!q && c in counts) counts[c]++;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] > 0 ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] : ",";
}

const canon = (h) => String(h).toLowerCase().replace(/[^a-z0-9]/g, "");

/** Column definitions per import type: key, aliases, required, type. */
export const IMPORT_TEMPLATES = {
  TRANSACTIONS: [
    { key: "date", required: true, type: "date", aliases: ["transactiondate", "postingdate"] },
    { key: "description", required: true, type: "text", aliases: ["memo", "details", "narration"] },
    { key: "amount", required: true, type: "money" },
    { key: "currency", required: true, type: "currency" },
    { key: "supplier", type: "text", aliases: ["vendor", "payee", "merchant"] },
    { key: "department", type: "text", aliases: ["dept", "costcenter"] },
    { key: "branch", type: "text", aliases: ["location", "site"] },
    { key: "category", type: "category" },
    { key: "reference", type: "text", aliases: ["ref", "transactionid", "id"] },
    { key: "one_time", type: "bool", aliases: ["onetime", "isonetime"] },
  ],
  SUPPLIERS: [
    { key: "name", required: true, type: "text", aliases: ["supplier", "vendor", "suppliername"] },
    { key: "tax_id", type: "text", aliases: ["taxid", "tin", "vat", "vatnumber"] },
    { key: "email", type: "email" },
    { key: "phone", type: "text" },
    { key: "category", type: "category" },
    { key: "payment_terms", type: "text", aliases: ["terms"] },
  ],
  SUBSCRIPTIONS: [
    { key: "name", required: true, type: "text", aliases: ["product", "subscription"] },
    { key: "vendor", required: true, type: "text", aliases: ["supplier"] },
    { key: "cost", required: true, type: "money", aliases: ["price", "amount"] },
    { key: "currency", required: true, type: "currency" },
    { key: "billing_cycle", type: "cycle", aliases: ["billing", "cycle"] },
    { key: "seats", type: "int", aliases: ["seatspurchased", "licenses", "quantity"] },
    { key: "renewal_date", type: "date", aliases: ["renewal", "renews"] },
    { key: "department", type: "text" },
    { key: "function", type: "text", aliases: ["functiontag", "purpose"] },
    { key: "plan", type: "text", aliases: ["tier"] },
    { key: "owner_email", type: "email", aliases: ["owner"] },
  ],
  LICENSES: [
    { key: "subscription", required: true, type: "text", aliases: ["product", "name"] },
    { key: "email", required: true, type: "email", aliases: ["user", "assignee", "assigneeemail"] },
    { key: "name", type: "text", aliases: ["username", "assigneename"] },
    { key: "last_active", type: "date", aliases: ["lastactive", "lastlogin", "lastactiveat", "lastactivity"] },
  ],
  EMPLOYEES: [
    { key: "name", required: true, type: "text", aliases: ["fullname", "employee"] },
    { key: "email", required: true, type: "email" },
    { key: "department", type: "text" },
    { key: "branch", type: "text" },
    { key: "type", type: "employment", aliases: ["employmenttype"] },
    { key: "status", type: "empstatus" },
    { key: "terminated_at", type: "date", aliases: ["terminationdate", "enddate", "leftat"] },
  ],
  BUDGETS: [
    { key: "name", required: true, type: "text" },
    { key: "amount", required: true, type: "money" },
    { key: "period_start", required: true, type: "date", aliases: ["start", "from"] },
    { key: "period_end", required: true, type: "date", aliases: ["end", "to"] },
    { key: "department", type: "text" },
    { key: "branch", type: "text" },
    { key: "category", type: "category" },
  ],
};

export const SPEND_CATEGORIES = ["SOFTWARE", "CLOUD", "HOSTING", "PROCUREMENT", "PAYROLL", "OVERTIME", "CONTRACTOR", "BENEFITS", "MARKETING", "UTILITIES", "RENT", "TRANSPORT", "FUEL", "MAINTENANCE", "EQUIPMENT", "TRAVEL", "PROFESSIONAL_SERVICES", "OTHER"];

/** Template CSV (header row + one example) for download. */
export function templateCSV(type) {
  const cols = IMPORT_TEMPLATES[type];
  const examples = {
    TRANSACTIONS: ["2026-11-03", "Office internet November", "1250.00", "USD", "Ethio Telecom", "Operations", "Head Office", "UTILITIES", "BANK-8812", "false"],
    SUPPLIERS: ["Acme Office Supplies", "TIN-0012345", "sales@acme.example", "+1 555 0100", "PROCUREMENT", "Net 30"],
    SUBSCRIPTIONS: ["Zoom Business", "Zoom", "199.90", "USD", "MONTHLY", "10", "2027-01-15", "Sales", "video-conferencing", "Business", "it@company.example"],
    LICENSES: ["Zoom Business", "jane@company.example", "Jane Doe", "2026-11-28"],
    EMPLOYEES: ["Jane Doe", "jane@company.example", "Sales", "Head Office", "EMPLOYEE", "ACTIVE", ""],
    BUDGETS: ["Marketing Q1 2027", "45000", "2027-01-01", "2027-03-31", "Marketing", "", "MARKETING"],
  }[type];
  const esc = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return `${cols.map((c) => c.key).join(",")}\n${examples.map(esc).join(",")}\n`;
}

/** Map header cells to template keys. Returns { map: {colIndex: key}, missing: [requiredKey], unknown: [header] } */
export function mapHeaders(type, headers) {
  const cols = IMPORT_TEMPLATES[type];
  const map = {}, unknown = [];
  headers.forEach((h, i) => {
    const c = canon(h);
    const col = cols.find((x) => canon(x.key) === c || (x.aliases || []).includes(c));
    if (col && !Object.values(map).includes(col.key)) map[i] = col.key;
    else if (String(h).trim()) unknown.push(String(h));
  });
  const missing = cols.filter((c) => c.required && !Object.values(map).includes(c.key)).map((c) => c.key);
  return { map, missing, unknown };
}

function parseDate(v) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = String(v ?? "").trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/); // dd/mm/yyyy (international default)
  if (m) return valid(+m[3], +m[2], +m[1]);
  return undefined;
}
function valid(y, mo, d) {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : undefined;
}
function parseMoney(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v.toFixed(2) : undefined;
  let s = String(v ?? "").trim().replace(/\s/g, "").replace(/^(USD|EUR|ETB|\$|€|Br)/i, "");
  if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || s.startsWith("-");
  s = s.replace(/[()-]/g, "");
  if (/^\d{1,3}(,\d{3})*(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  else if (/^\d{1,3}(\.\d{3})*(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return undefined;
  const n = Number(s);
  return (neg ? -n : n).toFixed(2);
}

/**
 * Validate and normalize rows (array of arrays incl. header). Returns
 * { rows:[{ line, data, errors:[], duplicateOf:null|string }], missing, unknown }
 * `existingKeys` (Set) marks rows already in the database as duplicates.
 */
export function validateImport(type, table, { currencies = ["USD", "EUR", "ETB"], existingKeys = new Set(), maxRows = 5000 } = {}) {
  if (!table.length) return { rows: [], missing: IMPORT_TEMPLATES[type].filter((c) => c.required).map((c) => c.key), unknown: [], tooMany: false };
  const [header, ...body] = table;
  const { map, missing, unknown } = mapHeaders(type, header);
  const cols = Object.fromEntries(IMPORT_TEMPLATES[type].map((c) => [c.key, c]));
  const seen = new Map();
  const rows = body.slice(0, maxRows).map((cells, idx) => {
    const data = {}, errors = [];
    for (const [i, key] of Object.entries(map)) {
      const col = cols[key];
      const raw = cells[i];
      const empty = raw === undefined || raw === null || String(raw).trim() === "";
      if (empty) {
        if (col.required) errors.push(`${key} is required`);
        data[key] = null;
        continue;
      }
      const v = convert(col.type, raw, currencies);
      if (v === undefined) errors.push(`${key}: "${String(raw).slice(0, 40)}" is not a valid ${describe(col.type)}`);
      else data[key] = v;
    }
    for (const k of missing) errors.push(`${k} column is missing`);
    if (type === "TRANSACTIONS" && data.amount && Number(data.amount) === 0) errors.push("amount must not be zero");
    if (type === "BUDGETS" && data.period_start && data.period_end && data.period_end < data.period_start) errors.push("period_end is before period_start");
    if (type === "EMPLOYEES" && data.status === "TERMINATED" && !data.terminated_at) data.terminated_at = null;
    const key = dedupeKey(type, data);
    let duplicateOf = null;
    if (key && !errors.length) {
      if (existingKeys.has(key)) duplicateOf = "existing record";
      else if (seen.has(key)) duplicateOf = `row ${seen.get(key)}`;
      else seen.set(key, idx + 2);
    }
    return { line: idx + 2, data, errors, duplicateOf };
  });
  return { rows, missing, unknown, tooMany: body.length > maxRows };
}

function convert(type, raw, currencies) {
  const s = String(raw).trim();
  switch (type) {
    case "text": return s.slice(0, 500);
    case "email": return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s) ? normalizeEmail(s) : undefined;
    case "date": return parseDate(raw) ?? undefined;
    case "money": return parseMoney(raw) ?? undefined;
    case "int": return /^\d+$/.test(s) ? Number(s) : undefined;
    case "currency": return currencies.includes(s.toUpperCase()) ? s.toUpperCase() : undefined;
    case "bool": return /^(true|yes|y|1)$/i.test(s) ? true : /^(false|no|n|0)$/i.test(s) ? false : undefined;
    case "category": { const c = s.toUpperCase().replace(/[\s-]+/g, "_"); return SPEND_CATEGORIES.includes(c) ? c : undefined; }
    case "cycle": { const c = s.toUpperCase(); return ["MONTHLY", "ANNUAL"].includes(c) ? c : c === "YEARLY" ? "ANNUAL" : undefined; }
    case "employment": { const c = s.toUpperCase(); return ["EMPLOYEE", "CONTRACTOR"].includes(c) ? c : undefined; }
    case "empstatus": { const c = s.toUpperCase(); return ["ACTIVE", "TERMINATED"].includes(c) ? c : c === "LEFT" || c === "INACTIVE" ? "TERMINATED" : undefined; }
    default: return s;
  }
}
const describe = (t) => ({ date: "date (YYYY-MM-DD or DD/MM/YYYY)", money: "amount", int: "whole number", currency: "currency (USD, EUR, ETB)", bool: "yes/no value", category: "spend category", cycle: "billing cycle (MONTHLY/ANNUAL)", employment: "EMPLOYEE or CONTRACTOR", empstatus: "ACTIVE or TERMINATED", email: "e-mail" })[t] || t;

/** Natural key used to detect duplicates within a file and against existing data. */
export function dedupeKey(type, d) {
  switch (type) {
    case "TRANSACTIONS":
      if (!d.date || !d.amount) return null;
      return d.reference ? `ref:${String(d.reference).toLowerCase()}` : `tx:${d.date}|${d.amount}|${d.currency}|${normalizeName(d.supplier || d.description || "")}`;
    case "SUPPLIERS": return d.name ? `sup:${normalizeName(d.name)}` : null;
    case "SUBSCRIPTIONS": return d.name ? `sub:${normalizeName(`${d.vendor} ${d.name}`)}|${normalizeName(d.department || "")}` : null;
    case "LICENSES": return d.email && d.subscription ? `lic:${normalizeName(d.subscription)}|${d.email}` : null;
    case "EMPLOYEES": return d.email ? `emp:${d.email}` : null;
    case "BUDGETS": return d.name ? `bud:${normalizeName(d.name)}|${d.period_start}` : null;
    default: return null;
  }
}
