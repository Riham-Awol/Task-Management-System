"use server";
import { orgAction } from "@/lib/action";
import { id } from "@/lib/validation";
import * as v from "@/lib/cost/validation";
import * as spend from "@/server/cost/spend";
import * as proc from "@/server/cost/procurement";
import * as imp from "@/server/cost/imports";
import * as sav from "@/server/cost/savings";
import { runDetectionForCtx } from "@/server/cost/detection";
import { z } from "zod";
import { AppError } from "@/lib/errors";

const pickId = (r) => ({ id: r.id });

// spend data
export const saveSupplierAction = orgAction(v.supplierSchema, (ctx, d) => spend.saveSupplier(ctx, d).then(pickId));
export const archiveSupplierAction = orgAction(id, (ctx, x) => spend.archiveSupplier(ctx, x));
export const mergeSuppliersAction = orgAction(v.mergeSuppliersSchema, (ctx, d) => spend.mergeSuppliers(ctx, d));
export const saveBranchAction = orgAction(v.branchSchema, (ctx, d) => spend.saveBranch(ctx, d).then(pickId));
export const saveEmployeeAction = orgAction(v.employeeSchema, (ctx, d) => spend.saveEmployee(ctx, d).then(pickId));
export const saveTransactionAction = orgAction(v.transactionSchema, (ctx, d) => spend.saveTransaction(ctx, d).then(pickId));
export const deleteTransactionAction = orgAction(v.deleteWithReason, (ctx, d) => spend.deleteTransaction(ctx, d));
export const saveSubscriptionAction = orgAction(v.subscriptionSchema, (ctx, d) => spend.saveSubscription(ctx, d).then(pickId));
export const cancelSubscriptionAction = orgAction(z.object({ id, reason: z.string().max(500).optional() }), (ctx, d) => spend.cancelSubscription(ctx, d));
export const assignLicenseAction = orgAction(v.licenseSchema, (ctx, d) => spend.assignLicense(ctx, d).then(pickId));
export const removeLicenseAction = orgAction(id, (ctx, x) => spend.removeLicense(ctx, x));
export const saveBudgetAction = orgAction(v.budgetSchema, (ctx, d) => spend.saveBudget(ctx, d).then(pickId));
export const deleteBudgetAction = orgAction(id, (ctx, x) => spend.deleteBudget(ctx, x));

// procurement
export const savePurchaseOrderAction = orgAction(v.purchaseOrderSchema, (ctx, d) => proc.savePurchaseOrder(ctx, d).then(pickId));
export const submitPurchaseOrderAction = orgAction(id, (ctx, x) => proc.submitPurchaseOrder(ctx, x));
export const decidePurchaseOrderAction = orgAction(v.decisionSchema, (ctx, d) => proc.decidePurchaseOrder(ctx, d));
export const recordReceiptAction = orgAction(v.receiptSchema, (ctx, d) => proc.recordReceipt(ctx, d).then(pickId));
export const closePurchaseOrderAction = orgAction(z.object({ id, reason: z.string().max(500).optional() }), (ctx, d) => proc.closePurchaseOrder(ctx, d));
export const saveSupplierInvoiceAction = orgAction(v.supplierInvoiceSchema, (ctx, d) => proc.saveSupplierInvoice(ctx, d).then((i) => ({ id: i.id, status: i.status })));
export const rematchInvoiceAction = orgAction(id, (ctx, x) => proc.rematchInvoice(ctx, x).then((r) => ({ status: r.status })));
export const decideSupplierInvoiceAction = orgAction(v.decisionSchema, (ctx, d) => proc.decideSupplierInvoice(ctx, d));
export const markSupplierInvoicePaidAction = orgAction(v.paidSchema, (ctx, d) => proc.markSupplierInvoicePaid(ctx, d));

// imports — file comes as FormData { type, file }
export async function previewImportAction(orgSlug, formData) {
  const run = orgAction(null, async (ctx, fd) => {
    const type = v.importTypeSchema.parse(fd.get("type"));
    const file = fd.get("file");
    if (!file || typeof file.arrayBuffer !== "function") throw new AppError("Choose a file to upload.");
    const job = await imp.previewImport(ctx, { type, filename: file.name, buffer: Buffer.from(await file.arrayBuffer()) });
    return { id: job.id };
  });
  return run(orgSlug, formData);
}
export const commitImportAction = orgAction(v.commitImportSchema, (ctx, d) => imp.commitImport(ctx, d));
export const cancelImportAction = orgAction(id, (ctx, x) => imp.cancelImport(ctx, x));

// detection & savings
export const runDetectionAction = orgAction(null, (ctx) => runDetectionForCtx(ctx));
export const dismissFindingAction = orgAction(v.dismissSchema, (ctx, d) => sav.dismissFinding(ctx, d));
export const reopenFindingAction = orgAction(id, (ctx, x) => sav.reopenFinding(ctx, x));
export const convertFindingAction = orgAction(v.convertFindingSchema, (ctx, d) => sav.convertFinding(ctx, d).then(pickId));
export const saveOpportunityAction = orgAction(v.opportunitySchema, (ctx, d) => sav.saveOpportunity(ctx, d).then(pickId));
export const transitionOpportunityAction = orgAction(v.transitionSchema, (ctx, d) => sav.transitionOpportunity(ctx, d));
export const commentOpportunityAction = orgAction(v.commentSchema, (ctx, d) => sav.commentOpportunity(ctx, d));
export const submitVerificationAction = orgAction(v.verificationSchema, (ctx, d) => sav.submitVerification(ctx, d).then((r) => ({ id: r.verification.id, netSavings: r.calculation.netSavings })));
export const decideVerificationAction = orgAction(v.verificationDecisionSchema, (ctx, d) => sav.decideVerification(ctx, d));
