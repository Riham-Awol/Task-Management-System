// Normalization helpers used for matching records that humans type differently.

const COMPANY_SUFFIXES = /\b(plc|ltd|limited|inc|incorporated|llc|co|corp|corporation|company|gmbh|sa|bv|pvt|private|sc|share)\b/g;

/** "Acme Supplies PLC." → "acme supplies" */
export function normalizeName(name = "") {
  return String(name)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(COMPANY_SUFFIXES, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "INV-00042", "inv 42", "Inv#0042" → "INV42". Letters kept, separators and leading zeros of numbers dropped. */
export function normalizeInvoiceNumber(num = "") {
  return String(num)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/(^|[A-Z])0+(?=\d)/g, "$1");
}

/** Item description → comparison key: "A4 Paper (Box of 5 reams)" → "a4 paper box of 5 reams" */
export function itemKey(description = "") {
  return String(description).toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

export function normalizeEmail(email = "") {
  return String(email).trim().toLowerCase();
}
