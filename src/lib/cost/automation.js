import { z } from "zod";

/** Pure helpers for automation rules (shared by the server and the rule form). */
export const CONFIDENCE_RANK = { LOW: 1, MEDIUM: 2, HIGH: 3 };

export const ruleConditionsSchema = z.object({
  findingTypes: z.array(z.string().max(60)).max(30).default([]),
  minImpact: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : Number(v)), z.number().min(0).max(1e12).nullable()).default(null),
  minConfidence: z.enum(["LOW", "MEDIUM", "HIGH"]).default("LOW"),
  departmentId: z.preprocess((v) => v || null, z.string().max(40).nullable()).default(null),
});

export const ruleActionsSchema = z
  .object({
    notifyRoleKeys: z.array(z.string().max(60)).max(20).default([]),
    notifyUserIds: z.array(z.string().max(40)).max(50).default([]),
    createOpportunity: z.boolean().default(false),
    opportunityOwnerId: z.preprocess((v) => v || null, z.string().max(40).nullable()).default(null),
    sendWebhook: z.boolean().default(false),
  })
  .refine((a) => a.notifyRoleKeys.length || a.notifyUserIds.length || a.createOpportunity || a.sendWebhook, "Choose at least one action.");

export const automationRuleSchema = z.object({
  id: z.string().max(40).optional().nullable(),
  name: z.string().trim().min(1).max(120),
  enabled: z.boolean().default(true),
  conditions: ruleConditionsSchema,
  actions: ruleActionsSchema,
});

/** Does a finding satisfy a rule's conditions? Findings with unknown impact never pass a minimum-impact test. */
export function matchesRule(conditions, finding) {
  const c = conditions || {};
  if (c.findingTypes?.length && !c.findingTypes.includes(finding.type)) return false;
  if ((CONFIDENCE_RANK[finding.confidence] || 0) < (CONFIDENCE_RANK[c.minConfidence] || 1)) return false;
  if (c.departmentId && finding.departmentId !== c.departmentId) return false;
  if (c.minImpact !== null && c.minImpact !== undefined) {
    if (finding.impactAmount === null || finding.impactAmount === undefined) return false;
    if (Number(finding.impactAmount) < Number(c.minImpact)) return false;
  }
  return true;
}

export function describeRule(conditions, actions, { typeLabels = {}, departmentName } = {}) {
  const when = [
    conditions.findingTypes?.length ? `type is ${conditions.findingTypes.map((t) => typeLabels[t] || t).join(" or ")}` : "any finding type",
    conditions.minConfidence && conditions.minConfidence !== "LOW" ? `confidence ≥ ${conditions.minConfidence.toLowerCase()}` : null,
    conditions.minImpact ? `estimated impact ≥ ${conditions.minImpact}` : null,
    conditions.departmentId ? `department is ${departmentName || "selected"}` : null,
  ].filter(Boolean);
  const then = [
    actions.notifyRoleKeys?.length ? `notify ${actions.notifyRoleKeys.join(", ")}` : null,
    actions.notifyUserIds?.length ? `notify ${actions.notifyUserIds.length} person(s)` : null,
    actions.createOpportunity ? "open a draft savings opportunity" : null,
    actions.sendWebhook ? "send an automation.fired webhook" : null,
  ].filter(Boolean);
  return `When a new finding appears where ${when.join(" and ")}, ${then.join(", ")}.`;
}
