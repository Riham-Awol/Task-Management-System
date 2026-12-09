import { prisma } from "@/lib/db";
import { AppError, NotFoundError } from "@/lib/errors";
import { requirePerm, loadOrgContext } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { automationRuleSchema, matchesRule } from "@/lib/cost/automation";
import { emitEvent } from "./webhooks";

/**
 * Automation rules react to newly detected leakage findings. Allowed actions
 * are deliberately limited: notifications, a draft savings opportunity (status
 * NEW, which still needs human approval) and a webhook. Rules never approve,
 * pay, cancel or change financial records.
 *
 * A rule acts with its creator's current permissions: if the creator can no
 * longer manage savings, the "draft opportunity" action fails and is logged.
 */

async function validateRefs(ctx, rule) {
  const { conditions: c, actions: a } = rule;
  if (c.departmentId && !(await prisma.department.findFirst({ where: { id: c.departmentId, orgId: ctx.orgId } }))) throw new AppError("Unknown department.");
  if (a.notifyRoleKeys.length) {
    const roles = await prisma.role.findMany({ where: { orgId: ctx.orgId, key: { in: a.notifyRoleKeys } }, select: { key: true } });
    if (roles.length !== new Set(a.notifyRoleKeys).size) throw new AppError("Unknown role in the notification list.");
  }
  const people = [...a.notifyUserIds, a.opportunityOwnerId].filter(Boolean);
  if (people.length) {
    const n = await prisma.membership.count({ where: { orgId: ctx.orgId, status: "ACTIVE", userId: { in: people } } });
    if (n !== new Set(people).size) throw new AppError("Everyone named in the rule must be an active member.");
  }
  if (a.createOpportunity && !ctx.perms.has("savings.manage")) throw new AppError("You need permission to manage savings opportunities to use the draft-opportunity action.");
}

export async function listRules(ctx) {
  requirePerm(ctx, "automation.manage");
  return prisma.automationRule.findMany({ where: { orgId: ctx.orgId }, orderBy: { createdAt: "asc" }, include: { runs: { orderBy: { createdAt: "desc" }, take: 5 } } });
}

export async function saveRule(ctx, input) {
  requirePerm(ctx, "automation.manage");
  const rule = automationRuleSchema.parse(input);
  await validateRefs(ctx, rule);
  const data = { name: rule.name, enabled: rule.enabled, conditions: rule.conditions, actions: rule.actions };
  if (rule.id) {
    const before = await prisma.automationRule.findFirst({ where: { id: rule.id, orgId: ctx.orgId } });
    if (!before) throw new NotFoundError("Rule not found.");
    // Editing a rule makes it act with the editor's permissions from now on.
    await prisma.automationRule.update({ where: { id: rule.id }, data: { ...data, createdById: ctx.userId } });
    await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, action: "automation.update", entityType: "AutomationRule", entityId: rule.id, summary: `Updated automation rule ${rule.name}`, before: { conditions: before.conditions, actions: before.actions, enabled: before.enabled }, after: data });
    return { id: rule.id };
  }
  const r = await prisma.automationRule.create({ data: { ...data, orgId: ctx.orgId, createdById: ctx.userId } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, action: "automation.create", entityType: "AutomationRule", entityId: r.id, summary: `Created automation rule ${rule.name}` });
  return { id: r.id };
}

export async function deleteRule(ctx, { id }) {
  requirePerm(ctx, "automation.manage");
  const r = await prisma.automationRule.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!r) throw new NotFoundError("Rule not found.");
  await prisma.automationRule.delete({ where: { id } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, action: "automation.delete", entityType: "AutomationRule", entityId: id, summary: `Deleted automation rule ${r.name}` });
}

/** Dry run: which open findings would this rule match? Performs no actions. */
export async function previewRule(ctx, { conditions }) {
  requirePerm(ctx, "automation.manage");
  const open = await prisma.costFinding.findMany({ where: { orgId: ctx.orgId, status: "OPEN" }, select: { id: true, type: true, title: true, confidence: true, impactAmount: true, departmentId: true } });
  const matches = open.filter((f) => matchesRule(conditions, f));
  return { matched: matches.length, total: open.length, sample: matches.slice(0, 10).map((f) => ({ id: f.id, title: f.title, confidence: f.confidence, impact: f.impactAmount === null ? null : String(f.impactAmount) })) };
}

async function runActions(org, rule, finding) {
  const a = rule.actions || {};
  const outcome = { notified: 0, opportunityId: null, webhook: false, errors: [] };
  const link = `/o/${org.slug}/cost/leakage`;
  const roleUsers = a.notifyRoleKeys?.length
    ? (await prisma.membership.findMany({ where: { orgId: org.id, status: "ACTIVE", role: { key: { in: a.notifyRoleKeys } } }, select: { userId: true } })).map((m) => m.userId)
    : [];
  const userIds = [...roleUsers, ...(a.notifyUserIds || [])];
  if (userIds.length) outcome.notified = await notify(prisma, { orgId: org.id, userIds, type: "STATUS", title: `Automation "${rule.name}": ${finding.title}`.slice(0, 250), body: finding.recommendation || null, link });
  if (a.createOpportunity) {
    try {
      const ctx = await loadOrgContext(rule.createdById, org.id, { byId: true });
      if (!ctx) throw new AppError("The rule's owner is no longer an active member.");
      const { convertFinding } = await import("@/server/cost/savings");
      const o = await convertFinding(ctx, { findingId: finding.id, ownerId: a.opportunityOwnerId || null });
      outcome.opportunityId = o.id;
    } catch (e) {
      outcome.errors.push(`Draft opportunity not created: ${e.message}`);
    }
  }
  if (a.sendWebhook) outcome.webhook = (await emitEvent(prisma, org.id, "automation.fired", { rule: { id: rule.id, name: rule.name }, finding: { id: finding.id, type: finding.type, title: finding.title, confidence: finding.confidence } })) > 0;
  return outcome;
}

/** Evaluate enabled rules against newly detected findings. Each rule fires at most once per finding. */
export async function runAutomations(org, findings, { now = new Date() } = {}) {
  if (!findings?.length) return { fired: 0 };
  const rules = await prisma.automationRule.findMany({ where: { orgId: org.id, enabled: true }, orderBy: { createdAt: "asc" } });
  let fired = 0;
  for (const f of findings) {
    for (const rule of rules) {
      if (!matchesRule(rule.conditions, f)) continue;
      try {
        await prisma.automationRun.create({ data: { orgId: org.id, ruleId: rule.id, entityType: "CostFinding", entityId: f.id, outcome: { status: "RUNNING" } } });
      } catch (e) {
        if (e.code === "P2002") continue; // already handled
        throw e;
      }
      const outcome = await runActions(org, rule, f);
      await prisma.automationRun.update({ where: { ruleId_entityType_entityId: { ruleId: rule.id, entityType: "CostFinding", entityId: f.id } }, data: { outcome: { status: outcome.errors.length ? "PARTIAL" : "OK", ...outcome } } });
      await prisma.automationRule.update({ where: { id: rule.id }, data: { lastFiredAt: now, fireCount: { increment: 1 } } });
      fired++;
    }
  }
  return { fired };
}
