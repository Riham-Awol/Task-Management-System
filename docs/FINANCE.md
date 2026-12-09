# Finance rules and formulas

Implemented in `src/lib/calc/finance.js`, `src/lib/calc/money.js` and `src/lib/calc/budget.js`, with persistence in `src/server/finance.js`. Every rule below has a unit or integration test.

## Money and currencies

- Amounts are stored as `Decimal(18,2)` and calculated with decimal.js, never JavaScript floats.
- Supported currencies are **ETB, USD and EUR**. Each organization has a **base (reporting) currency**.
- Every invoice, payment, expense and schedule keeps **its own original currency and amount**. Conversion happens only when reading.
- Exchange rates are entered manually (Finance → Exchange rates), each with an effective date. A rate means `1 <currency> = rate × <base>`. The rate used is the latest one effective on or before the calculation date.
- Changing a rate never rewrites a stored transaction. Rate history is kept and every new rate is audited.
- If a rate is missing, that amount is left out of converted totals and the page shows a "missing rate" warning, rather than guessing.

## Project figures

| Figure | Formula |
|---|---|
| Contract value (total revenue) | The agreed contract value. Approved change requests can add to it. |
| Total invoiced | Sum of **issued** invoices (gross, including tax). Drafts and cancelled invoices are excluded. |
| Invoiced net | Total invoiced − invoice tax |
| Collected | Sum of **CONFIRMED** payments. Pending, refunded and cancelled payments are excluded. |
| Outstanding | Total invoiced − confirmed payments allocated to those invoices, floored at 0 (gross: the client owes the tax too) |
| Recognized revenue | Invoiced **net of tax** + confirmed payments that are not allocated to an invoice |
| Actual cost | Sum of **APPROVED** expenses. Pending and rejected expenses never count; pending ones are shown separately. |
| Actual profit | Recognized revenue − actual cost |
| Cash profit | Collected net of tax − actual cost. An allocated payment's tax share is proportional to its invoice's tax/total. |
| Profit margin | Actual profit ÷ recognized revenue × 100. Shown as "—" when revenue is 0 (safe division). |
| Remaining budget | Budget − actual cost |
| Budget used | Actual cost ÷ budget × 100 (safe division) |
| Estimated profit | Contract value − estimated cost |

Tax collected on invoices is owed to the tax authority. It is never treated as revenue or profit.

## Invoices

- Each line amount is `quantity × unit price`, minus the line discount %, plus the line tax %. Each line is rounded to cents, and totals are the sum of the rounded lines.
- The lifecycle is Draft → Sent, then Partially Paid or Paid as payments arrive. Overdue is **derived when read** (past the due date with a balance), so it never goes stale. Cancelling requires a reason. Only drafts can be edited or deleted.
- Numbers are sequential per organization with a configurable prefix.
- PDFs come from `/api/invoices/:id/pdf` and are generated server-side with pdfkit. A client can download only issued invoices of its own account.

## Payments

- Payments are recorded manually: method, reference, date, receipt attachment and status (Pending clearance or Confirmed).
- **Duplicate prevention** works at two levels:
  - A unique `(organization, method, reference)` index in the database.
  - When no reference is given, an application check rejects a payment with the same client, project, invoice, amount, method and date as an existing, non-cancelled one.
- **Allocation** is validated against the target:
  - The currency must match the invoice.
  - The payment cannot exceed the invoice balance or the schedule balance.
  - Payments cannot go to draft or cancelled invoices.
- A refund or cancellation requires a reason. It recalculates the invoice and schedule statuses and is audited.

## Payment schedules

- Types: Deposit, Milestone, Installment, Final, Other.
- Statuses:
  - Pending
  - Partially Paid
  - Paid
  - Overdue (derived: past the due date and not fully paid)
  - Cancelled
  - Refunded

## Expenses

- Categories are configurable.
- A receipt can be attached.
- Anyone with `expense.submit` can submit an expense.
- Approval requires `expense.approve`.
- An approver cannot approve their own expense; only the organization owner is exempt.
- An optional auto-approve limit is set per organization. It is 0 (off) by default.
- Only approved expenses count as cost.

## Budget alerts

Budget alerts are checked after every expense decision and by the background job. Each alert goes to project managers and finance users once.

- **50%, 75% and 90%** fire when budget used is at or above the threshold.
- **100%** fires only when spend *exceeds* the budget (overrun).
- **Near deadline with low remaining budget** fires when the deadline is within `deadlineWarningDays` (default 14) **and** either:
  - the share of budget remaining is smaller than the share of work remaining, or
  - the remaining budget is below `lowRemainingBudgetPct` (default 15%).
- Thresholds that are no longer crossed (for example after a budget increase) re-arm automatically.
- Thresholds are configurable in Settings → Workflows.

Each budget change is stored with its previous value, new value, reason and user (`BudgetChange`) and audited. Only users with `finance.manage` can set or change a project's contract value, budget or estimated cost. The server enforces this.
