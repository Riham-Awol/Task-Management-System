"use server";
import { z } from "zod";
import { orgAction } from "@/lib/action";
import * as v from "@/lib/validation";
import * as fin from "@/server/finance";

export const saveInvoiceAction = orgAction(v.invoiceSchema, (ctx, d) => fin.saveInvoice(ctx, d).then((i) => ({ id: i.id })));
export const sendInvoiceAction = orgAction(v.id, (ctx, id) => fin.sendInvoice(ctx, id));
export const cancelInvoiceAction = orgAction(z.object({ id: v.id, reason: v.optStr(500) }), (ctx, d) => fin.cancelInvoice(ctx, d.id, d.reason));
export const deleteInvoiceAction = orgAction(v.id, (ctx, id) => fin.deleteDraftInvoice(ctx, id));
export const recordPaymentAction = orgAction(v.paymentSchema, (ctx, d) => fin.recordPayment(ctx, d).then((p) => ({ id: p.id })));
export const changePaymentStatusAction = orgAction(v.paymentStatusSchema, (ctx, d) => fin.changePaymentStatus(ctx, d));
export const saveScheduleAction = orgAction(v.scheduleSchema, (ctx, d) => fin.saveSchedule(ctx, d).then(() => null));
export const cancelScheduleAction = orgAction(v.id, (ctx, id) => fin.cancelSchedule(ctx, id));
export const saveExpenseAction = orgAction(v.expenseSchema, (ctx, d) => fin.saveExpense(ctx, d).then((e) => ({ id: e.id, status: e.status })));
export const decideExpenseAction = orgAction(v.expenseDecisionSchema, (ctx, d) => fin.decideExpense(ctx, d));
export const deleteExpenseAction = orgAction(v.id, (ctx, id) => fin.deleteExpense(ctx, id));
