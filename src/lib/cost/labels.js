// Display labels and badge tones for CostIQ (pure; safe for server and client components).
export const CATEGORY_LABELS = {
  SOFTWARE: "Software / SaaS", CLOUD: "Cloud", HOSTING: "Hosting", PROCUREMENT: "Procurement", PAYROLL: "Payroll", OVERTIME: "Overtime",
  CONTRACTOR: "Contractors", BENEFITS: "Benefits", MARKETING: "Marketing", UTILITIES: "Utilities", RENT: "Rent", TRANSPORT: "Transport",
  FUEL: "Fuel", MAINTENANCE: "Maintenance", EQUIPMENT: "Equipment", TRAVEL: "Travel", PROFESSIONAL_SERVICES: "Professional services", OTHER: "Other",
};
export const categoryOptions = Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }));

export const OPP_STATUS = {
  NEW: ["New", "blue"], UNDER_REVIEW: ["Under review", "amber"], APPROVED: ["Approved", "indigo"], REJECTED: ["Rejected", "red"],
  IN_PROGRESS: ["In progress", "purple"], IMPLEMENTED: ["Implemented", "blue"], VERIFIED: ["Verified", "green"], CLOSED: ["Closed", "slate"],
};
export const PO_STATUS = { DRAFT: ["Draft", "slate"], PENDING_APPROVAL: ["Awaiting approval", "amber"], APPROVED: ["Approved", "indigo"], REJECTED: ["Rejected", "red"], RECEIVED: ["Received", "green"], CLOSED: ["Closed", "slate"] };
export const SINV_STATUS = { RECEIVED: ["Received", "slate"], MATCHED: ["Matched", "green"], DISCREPANCY: ["Needs review", "red"], APPROVED: ["Approved", "indigo"], PAID: ["Paid", "green"], REJECTED: ["Rejected", "slate"] };
export const VER_STATUS = { PENDING: ["Pending review", "amber"], VERIFIED: ["Verified", "green"], REJECTED: ["Rejected", "red"] };
export const CONFIDENCE_TONE = { HIGH: "red", MEDIUM: "amber", LOW: "slate" };
export const IMPORT_TYPES = { TRANSACTIONS: "Spend transactions", SUPPLIERS: "Suppliers", SUBSCRIPTIONS: "SaaS subscriptions", LICENSES: "License assignments & activity", EMPLOYEES: "Workforce register", BUDGETS: "Budgets" };
export const ISSUE_LABELS = {
  NO_PO: "No purchase order", CURRENCY_MISMATCH: "Currency differs from PO", UNMATCHED_LINE: "Line not on PO", PRICE_ABOVE_PO: "Price above PO",
  QTY_ABOVE_PO: "More billed than ordered", QTY_NOT_RECEIVED: "Billed but not received", LINE_TOTAL_MISMATCH: "Line total wrong",
  SUBTOTAL_MISMATCH: "Subtotal wrong", TAX_MISMATCH: "Tax does not add up", TOTAL_MISMATCH: "Total does not add up",
};
