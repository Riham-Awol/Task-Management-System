"use server";
import { z } from "zod";
import { orgAction } from "@/lib/action";
import * as keys from "@/server/platform/api-keys";
import * as hooks from "@/server/platform/webhooks";
import * as auto from "@/server/platform/automation";
import * as sched from "@/server/platform/scheduled-reports";
import { askAssistant } from "@/server/cost/assistant";
import { ruleConditionsSchema } from "@/lib/cost/automation";

const idOnly = z.object({ id: z.string().min(1).max(40) });
const webhookSchema = z.object({ id: z.string().max(40).optional().nullable(), name: z.string().trim().min(1).max(100), url: z.string().trim().min(8).max(500), events: z.array(z.string().max(60)).min(1, "Choose at least one event").max(10), enabled: z.boolean().default(true) });

// API keys
export const createApiKeyAction = orgAction(z.object({ name: z.string().trim().min(1).max(80), expiresInDays: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(1).max(730).nullable()) }), (ctx, d) => keys.createApiKey(ctx, d));
export const revokeApiKeyAction = orgAction(z.string().min(1).max(40), (ctx, id) => keys.revokeApiKey(ctx, { id }));

// Webhooks
export const saveWebhookAction = orgAction(webhookSchema, (ctx, d) => (d.id ? hooks.updateWebhook(ctx, d).then(() => ({ id: d.id })) : hooks.createWebhook(ctx, d)));
export const deleteWebhookAction = orgAction(z.string().min(1).max(40), (ctx, id) => hooks.deleteWebhook(ctx, { id }));
export const testWebhookAction = orgAction(z.string().min(1).max(40), (ctx, id) => hooks.testWebhook(ctx, { id }));

// Automation rules (validated in the service)
export const saveRuleAction = orgAction(null, (ctx, d) => auto.saveRule(ctx, d));
export const deleteRuleAction = orgAction(z.string().min(1).max(40), (ctx, id) => auto.deleteRule(ctx, { id }));
export const previewRuleAction = orgAction(z.object({ conditions: ruleConditionsSchema }), (ctx, d) => auto.previewRule(ctx, d));

// Scheduled reports (validated in the service)
export const saveScheduleAction = orgAction(null, (ctx, d) => sched.saveSchedule(ctx, d));
export const deleteScheduleAction = orgAction(z.string().min(1).max(40), (ctx, id) => sched.deleteSchedule(ctx, { id }));
export const runScheduleNowAction = orgAction(z.string().min(1).max(40), (ctx, id) => sched.runScheduleNow(ctx, { id }));

// Assistant
export const askAssistantAction = orgAction(z.object({ question: z.string().trim().min(1, "Ask a question").max(500) }), (ctx, d) => askAssistant(ctx, d));
