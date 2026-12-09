import { emitEvent } from "@/server/platform/webhooks";
import { appUrl } from "@/lib/email";
import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { requirePerm, assertMember } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { D, round2 } from "@/lib/calc/money";
import { checkTransition, computeVerification, monthlyAverage, monthsBetween, findDoubleCount } from "@/lib/cost/savings";
import { costScope, resolveDepartment, canSeeDepartment } from "./common";

const audit = (ctx, tx, a) => writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, ...a });
const link = (ctx, id) => `/o/${ctx.org.slug}/cost/opportunities/${id}`;

// ═════════════ findings ═════════════
export async function listFindings(ctx, { status = "OPEN", type } = {}) {
  return prisma.costFinding.findMany({
    where: { ...findingScope(ctx), ...(status ? { status } : {}), ...(type ? { type } : {}) },
    orderBy: [{ confidence: "desc" }, { impactAmount: { sort: "desc", nulls: "last" } }, { detectedAt: "desc" }],
    take: 300,
    include: { opportunity: { select: { id: true, number: true, status: true } } },
  });
}

/** Department-scoped users see findings whose primary department is theirs. */
function findingScope(ctx) {
  return costScope(ctx);
}

export async function dismissFinding(ctx, { id, reason }) {
  requirePerm(ctx, "savings.manage");
  if (!String(reason || "").trim()) throw new AppError("Explain why this finding is being dismissed.");
  const f = await prisma.costFinding.findFirst({ where: { ...findingScope(ctx), id, status: "OPEN" } });
  if (!f) throw new NotFoundError("Finding not found.");
  await prisma.costFinding.update({ where: { id }, data: { status: "DISMISSED", dismissReason: reason, dismissedById: ctx.userId } });
  await audit(ctx, prisma, { action: "finding.dismiss", entityType: "CostFinding", entityId: id, summary: `Dismissed finding "${f.title}": ${reason}` });
}

export async function reopenFinding(ctx, id) {
  requirePerm(ctx, "savings.manage");
  const f = await prisma.costFinding.findFirst({ where: { ...findingScope(ctx), id, status: "DISMISSED" } });
  if (!f) throw new NotFoundError("Finding not found.");
  await prisma.costFinding.update({ where: { id }, data: { status: "OPEN", dismissReason: null, dismissedById: null } });
  await audit(ctx, prisma, { action: "finding.reopen", entityType: "CostFinding", entityId: id, summary: `Reopened finding "${f.title}"` });
}

const CATEGORY_BY_TYPE = { UNASSIGNED_SEATS: "SOFTWARE", INACTIVE_LICENSES: "SOFTWARE", LEAVER_LICENSES: "SOFTWARE", DUPLICATE_SUBSCRIPTION: "SOFTWARE", OVERLAPPING_TOOLS: "SOFTWARE", RENEWAL_DUE: "SOFTWARE", UNTRACKED_RECURRING: "SOFTWARE", PRICE_INCREASE: "PROCUREMENT", PRICE_VARIANCE: "PROCUREMENT", BRANCH_UTILITY_OUTLIER: "UTILITIES" };
const CONFIDENCE_PCT = { LOW: 30, MEDIUM: 60, HIGH: 85 };

async function nextNumber(tx, orgId) {
  const last = await tx.savingsOpportunity.findFirst({ where: { orgId }, orderBy: { number: "desc" }, select: { number: true } });
  return (last?.number || 0) + 1;
}

/** Turn a finding into a savings opportunity. Its estimate stays an ESTIMATE until verified. */
export async function convertFinding(ctx, { findingId, ownerId }) {
  requirePerm(ctx, "savings.manage");
  const f = await prisma.costFinding.findFirst({ where: { ...findingScope(ctx), id: findingId, status: "OPEN" } });
  if (!f) throw new NotFoundError("Finding not found or already handled.");
  if (ownerId) await assertMember(ctx, ownerId);
  // Only findings with an explicit measurable target get one; otherwise the owner sets it before verification.
  const target = f.evidence?.target || null;
  const monthly = f.impactAmount ? round2(D(f.impactAmount).div(12)) : D(0);
  return prisma.$transaction(async (tx) => {
    const number = await nextNumber(tx, ctx.orgId);
    const o = await tx.savingsOpportunity.create({
      data: {
        orgId: ctx.orgId, number, title: f.title.slice(0, 200), description: f.description, departmentId: f.departmentId, category: CATEGORY_BY_TYPE[f.type] || "OTHER", findingId: f.id,
        targetType: target?.type || null, targetId: target?.id || null,
        evidence: [f.evidence?.calculation, ...(f.evidence?.records || []).map((r) => `${r.kind}: ${r.label}`)].filter(Boolean).join("\n").slice(0, 5000),
        estimatedMonthlySavings: monthly.toFixed(2), confidence: CONFIDENCE_PCT[f.confidence] || 50, risk: "LOW", difficulty: "MEDIUM",
        recommendedAction: f.recommendation, ownerId: ownerId || null, createdById: ctx.userId, isDemo: false,
        events: { create: { actorId: ctx.userId, type: "CREATED", toStatus: "NEW", comment: `Created from finding "${f.title}"` } },
      },
    });
    await tx.costFinding.update({ where: { id: f.id }, data: { status: "CONVERTED" } });
    await audit(ctx, tx, { action: "opportunity.create", entityType: "SavingsOpportunity", entityId: o.id, summary: `Opened savings opportunity #${number} from a finding (estimated ${monthly.toFixed(2)}/month)` });
    if (ownerId && ownerId !== ctx.userId) await notify(tx, { orgId: ctx.orgId, userIds: [ownerId], type: "ASSIGNMENT", title: `You own savings opportunity #${number}`, body: o.title, link: link(ctx, o.id) });
    return o;
  });
}

export async function saveOpportunity(ctx, data) {
  requirePerm(ctx, "savings.manage");
  const departmentId = await resolveDepartment(ctx, data.departmentId);
  if (data.ownerId) await assertMember(ctx, data.ownerId);
  const fields = {
    title: data.title, description: data.description, departmentId, category: data.category, targetType: data.targetType || null, targetId: data.targetId || null, evidence: data.evidence,
    currentMonthlyCost: data.currentMonthlyCost, estimatedMonthlySavings: data.estimatedMonthlySavings, estimatedOneTimeSavings: data.estimatedOneTimeSavings, estimatedImplementationCost: data.estimatedImplementationCost,
    confidence: data.confidence, risk: data.risk, difficulty: data.difficulty, recommendedAction: data.recommendedAction, ownerId: data.ownerId || null, reviewDate: data.reviewDate,
  };
  return prisma.$transaction(async (tx) => {
    if (data.id) {
      const before = await tx.savingsOpportunity.findFirst({ where: costScope(ctx, { id: data.id }) });
      if (!before) throw new NotFoundError("Opportunity not found.");
      if (["VERIFIED", "CLOSED"].includes(before.status)) throw new AppError("Verified or closed opportunities cannot be edited.");
      if (["APPROVED", "IN_PROGRESS", "IMPLEMENTED"].includes(before.status) && !D(before.estimatedMonthlySavings).equals(D(fields.estimatedMonthlySavings)) && !ctx.perms.has("savings.approve")) {
        throw new ForbiddenError("Only approvers can change the estimate after approval.");
      }
      const o = await tx.savingsOpportunity.update({ where: { id: before.id }, data: fields });
      const changes = [];
      if (!D(before.estimatedMonthlySavings).equals(D(o.estimatedMonthlySavings))) changes.push(`estimate ${before.estimatedMonthlySavings} → ${o.estimatedMonthlySavings}/month`);
      if (before.ownerId !== o.ownerId) changes.push("owner changed");
      await tx.opportunityEvent.create({ data: { opportunityId: o.id, actorId: ctx.userId, type: before.ownerId !== o.ownerId ? "ASSIGNED" : "UPDATED", comment: changes.join("; ") || "Details updated" } });
      await audit(ctx, tx, { action: "opportunity.update", entityType: "SavingsOpportunity", entityId: o.id, summary: `Updated opportunity #${o.number}${changes.length ? `: ${changes.join("; ")}` : ""}`, before: { estimatedMonthlySavings: String(before.estimatedMonthlySavings), ownerId: before.ownerId }, after: { estimatedMonthlySavings: String(o.estimatedMonthlySavings), ownerId: o.ownerId } });
      if (o.ownerId && o.ownerId !== before.ownerId && o.ownerId !== ctx.userId) await notify(tx, { orgId: ctx.orgId, userIds: [o.ownerId], type: "ASSIGNMENT", title: `You own savings opportunity #${o.number}`, body: o.title, link: link(ctx, o.id) });
      return o;
    }
    const number = await nextNumber(tx, ctx.orgId);
    const o = await tx.savingsOpportunity.create({ data: { ...fields, orgId: ctx.orgId, number, createdById: ctx.userId, events: { create: { actorId: ctx.userId, type: "CREATED", toStatus: "NEW" } } } });
    await audit(ctx, tx, { action: "opportunity.create", entityType: "SavingsOpportunity", entityId: o.id, summary: `Opened savings opportunity #${number}: ${o.title}` });
    if (o.ownerId && o.ownerId !== ctx.userId) await notify(tx, { orgId: ctx.orgId, userIds: [o.ownerId], type: "ASSIGNMENT", title: `You own savings opportunity #${number}`, body: o.title, link: link(ctx, o.id) });
    return o;
  });
}

export async function transitionOpportunity(ctx, { id, to, reason }) {
  const o = await prisma.savingsOpportunity.findFirst({ where: costScope(ctx, { id }) });
  if (!o) throw new NotFoundError("Opportunity not found.");
  const err = checkTransition(o, to, { perms: ctx.perms, userId: ctx.userId }, reason);
  if (err) throw (err.includes("permission") ? new ForbiddenError(err) : new AppError(err));
  const now = new Date();
  const stamp = { APPROVED: { approvedById: ctx.userId, approvedAt: now }, IMPLEMENTED: { implementedAt: now }, CLOSED: { completedAt: now } }[to] || {};
  await prisma.$transaction(async (tx) => {
    await tx.savingsOpportunity.update({ where: { id }, data: { status: to, ...stamp } });
    await tx.opportunityEvent.create({ data: { opportunityId: id, actorId: ctx.userId, type: "STATUS", fromStatus: o.status, toStatus: to, comment: reason || null } });
    await audit(ctx, tx, { action: "opportunity.status", entityType: "SavingsOpportunity", entityId: id, summary: `Opportunity #${o.number}: ${o.status} → ${to}${reason ? ` (${reason})` : ""}`, before: { status: o.status }, after: { status: to } });
    const who = [o.ownerId, o.createdById].filter((u) => u && u !== ctx.userId);
    await notify(tx, { orgId: ctx.orgId, userIds: who, type: "STATUS", title: `Savings opportunity #${o.number} is now ${to.replace("_", " ").toLowerCase()}`, body: o.title, link: link(ctx, id) });
    await emitEvent(tx, ctx.orgId, "opportunity.status_changed", { id, number: o.number, title: o.title, from: o.status, to, estimatedMonthlySavings: String(o.estimatedMonthlySavings), currency: ctx.org.baseCurrency, url: appUrl(link(ctx, id)) });
  });
}

export async function commentOpportunity(ctx, { id, comment }) {
  const o = await prisma.savingsOpportunity.findFirst({ where: costScope(ctx, { id }) });
  if (!o) throw new NotFoundError("Opportunity not found.");
  if (!(ctx.perms.has("savings.manage") || o.ownerId === ctx.userId)) throw new ForbiddenError();
  await prisma.opportunityEvent.create({ data: { opportunityId: id, actorId: ctx.userId, type: "COMMENT", comment } });
}

export async function listOpportunities(ctx, { status } = {}) {
  return prisma.savingsOpportunity.findMany({ where: costScope(ctx, status ? { status } : {}), orderBy: [{ number: "desc" }], take: 300, include: { department: { select: { name: true } }, verifications: { where: { status: "VERIFIED" }, select: { netSavings: true, annualizedRecurring: true } } } });
}

export async function getOpportunity(ctx, id) {
  const o = await prisma.savingsOpportunity.findFirst({ where: costScope(ctx, { id }), include: { department: true, finding: true, events: { orderBy: { createdAt: "asc" } }, verifications: { orderBy: { createdAt: "desc" } } } });
  if (!o) throw new NotFoundError("Opportunity not found.");
  return o;
}

// ═════════════ verification ═════════════
/** Ledger rows that represent the cost the opportunity targets. */
async function targetSpend(ctx, o, start, end) {
  const where = { orgId: ctx.orgId, deletedAt: null, date: { gte: start, lte: new Date(end.getTime() + 86400000 - 1) } };
  if (o.targetType === "Subscription") {
    const s = await prisma.subscription.findFirst({ where: { id: o.targetId, orgId: ctx.orgId } });
    if (!s?.supplierId) throw new AppError("The target subscription is not linked to a supplier, so its spend cannot be measured. Link it, or use manual evidence.");
    where.supplierId = s.supplierId;
  } else if (o.targetType === "Supplier") where.supplierId = o.targetId;
  else if (o.targetType === "Category") {
    where.category = o.targetId;
    if (o.departmentId) where.departmentId = o.departmentId;
  } else throw new AppError("This opportunity has no measurable spend target. Set a target (supplier, subscription or category) or use manual evidence.");
  return prisma.spendTransaction.findMany({ where, select: { id: true, date: true, baseAmount: true, isOneTime: true } });
}

/**
 * Submit a verification. SPEND_COMPARISON measures baseline and actual from the
 * ledger; MANUAL_EVIDENCE takes entered figures and requires written evidence.
 */
export async function submitVerification(ctx, data) {
  requirePerm(ctx, "savings.manage");
  const o = await prisma.savingsOpportunity.findFirst({ where: costScope(ctx, { id: data.opportunityId }) });
  if (!o) throw new NotFoundError("Opportunity not found.");
  if (o.status !== "IMPLEMENTED") throw new AppError("Only implemented opportunities can be verified.");
  if (data.baselineEnd < data.baselineStart || data.verifyEnd < data.verifyStart) throw new AppError("Each period must end after it starts.");
  if (data.verifyStart <= data.baselineEnd) throw new AppError("The verification period must start after the baseline period.");
  if (data.verifyEnd > new Date()) throw new AppError("The verification period cannot end in the future — savings must already have happened.");
  const months = monthsBetween(data.verifyStart, data.verifyEnd);
  let baselineMonthly, actualMonthly, measured = null;
  if (data.method === "SPEND_COMPARISON") {
    const [b, a] = await Promise.all([targetSpend(ctx, o, data.baselineStart, data.baselineEnd), targetSpend(ctx, o, data.verifyStart, data.verifyEnd)]);
    const bm = monthlyAverage(b, data.baselineStart, data.baselineEnd);
    const am = monthlyAverage(a, data.verifyStart, data.verifyEnd);
    if (!bm.count) throw new AppError("No spend found for the target in the baseline period, so a reduction cannot be measured.");
    baselineMonthly = bm.monthly;
    actualMonthly = am.monthly;
    measured = { baseline: bm, actual: am };
  } else {
    if (String(data.evidence || "").trim().length < 20) throw new AppError("Manual verification needs a written description of the evidence (invoices, contracts, statements).");
    baselineMonthly = data.baselineMonthly;
    actualMonthly = data.actualMonthly;
  }
  const calc = computeVerification({ baselineMonthly, actualMonthly, volumeFactor: data.volumeFactor || 1, months, oneTimeSavings: data.oneTimeSavings || 0, implementationCost: data.implementationCost || 0 });
  const v = await prisma.$transaction(async (tx) => {
    const v = await tx.savingsVerification.create({
      data: {
        orgId: ctx.orgId, opportunityId: o.id, method: data.method, baselineStart: data.baselineStart, baselineEnd: data.baselineEnd, verifyStart: data.verifyStart, verifyEnd: data.verifyEnd,
        baselineMonthly: String(baselineMonthly), actualMonthly: String(actualMonthly), volumeFactor: String(data.volumeFactor || 1), months: String(months), monthlyReduction: String(calc.monthlyReduction),
        oneTimeSavings: String(data.oneTimeSavings || 0), implementationCost: String(data.implementationCost || 0), netSavings: String(calc.netSavings), annualizedRecurring: String(calc.annualizedRecurring),
        currency: ctx.org.baseCurrency, evidence: data.evidence || "", calculation: { ...calc, measured, targetType: o.targetType, targetId: o.targetId }, submittedById: ctx.userId,
      },
    });
    await tx.opportunityEvent.create({ data: { opportunityId: o.id, actorId: ctx.userId, type: "VERIFICATION", comment: `Submitted verification: net ${calc.netSavings} ${ctx.org.baseCurrency}` } });
    await audit(ctx, tx, { action: "verification.submit", entityType: "SavingsVerification", entityId: v.id, summary: `Submitted savings verification for #${o.number}: net ${calc.netSavings} ${ctx.org.baseCurrency}` });
    return v;
  });
  return { verification: v, calculation: calc };
}

/** Approve or reject a verification. Independent: verifier ≠ submitter and ≠ responsible owner. */
export async function decideVerification(ctx, { id, decision, note }) {
  requirePerm(ctx, "savings.verify");
  const v = await prisma.savingsVerification.findFirst({ where: { id, orgId: ctx.orgId }, include: { opportunity: true } });
  if (!v) throw new NotFoundError("Verification not found.");
  if (v.status !== "PENDING") throw new AppError("This verification has already been decided.");
  if (v.submittedById === ctx.userId || v.opportunity.ownerId === ctx.userId) throw new ForbiddenError("Savings must be verified by someone independent of the opportunity owner and the submitter.");
  if (!canSeeDepartment(ctx, v.opportunity.departmentId) && !ctx.perms.has("cost.view_all")) throw new NotFoundError("Verification not found.");
  if (decision === "REJECTED" && !String(note || "").trim()) throw new AppError("Give a reason for rejecting.");
  if (decision === "VERIFIED") {
    if (D(v.netSavings).lte(0)) throw new AppError("Net savings are zero or negative; reject this verification or correct the figures.");
    const others = await prisma.savingsVerification.findMany({ where: { orgId: ctx.orgId, status: "VERIFIED", opportunity: { targetType: v.opportunity.targetType, targetId: v.opportunity.targetId } }, include: { opportunity: { select: { targetType: true, targetId: true, number: true } } } });
    const clash = findDoubleCount(
      others.map((x) => ({ ...x, targetType: x.opportunity.targetType, targetId: x.opportunity.targetId })),
      { targetType: v.opportunity.targetType, targetId: v.opportunity.targetId, verifyStart: v.verifyStart, verifyEnd: v.verifyEnd, excludeId: v.id },
    );
    if (clash) throw new AppError(`Double counting: opportunity #${clash.opportunity.number} already has verified savings on the same cost for an overlapping period.`);
  }
  await prisma.$transaction(async (tx) => {
    await tx.savingsVerification.update({ where: { id }, data: { status: decision, verifiedById: ctx.userId, verifiedAt: new Date(), decisionNote: note } });
    if (decision === "VERIFIED") {
      await tx.savingsOpportunity.update({ where: { id: v.opportunityId }, data: { status: "VERIFIED" } });
      await tx.opportunityEvent.create({ data: { opportunityId: v.opportunityId, actorId: ctx.userId, type: "STATUS", fromStatus: v.opportunity.status, toStatus: "VERIFIED", comment: `Verified net savings ${v.netSavings} ${v.currency}${note ? ` — ${note}` : ""}` } });
    } else {
      await tx.opportunityEvent.create({ data: { opportunityId: v.opportunityId, actorId: ctx.userId, type: "VERIFICATION", comment: `Verification rejected: ${note}` } });
    }
    await audit(ctx, tx, { action: `verification.${decision.toLowerCase()}`, entityType: "SavingsVerification", entityId: id, summary: `${decision === "VERIFIED" ? "Verified" : "Rejected"} savings for #${v.opportunity.number}: net ${v.netSavings} ${v.currency}${note ? ` (${note})` : ""}` });
    await notify(tx, { orgId: ctx.orgId, userIds: [v.submittedById, v.opportunity.ownerId].filter(Boolean), type: "STATUS", title: `Savings ${decision === "VERIFIED" ? "verified" : "verification rejected"} for #${v.opportunity.number}`, link: link(ctx, v.opportunityId) });
    if (decision === "VERIFIED") await emitEvent(tx, ctx.orgId, "savings.verified", { verificationId: id, opportunityId: v.opportunityId, number: v.opportunity.number, title: v.opportunity.title, netSavings: String(v.netSavings), annualizedRecurring: String(v.annualizedRecurring ?? ""), oneTime: String(v.oneTimeSavings ?? ""), currency: v.currency, period: { from: v.verifyStart, to: v.verifyEnd }, url: appUrl(link(ctx, v.opportunityId)) });
  });
}

export async function listVerifications(ctx, { status } = {}) {
  return prisma.savingsVerification.findMany({ where: { orgId: ctx.orgId, ...(status ? { status } : {}), opportunity: costScope(ctx) }, orderBy: { createdAt: "desc" }, take: 200, include: { opportunity: { select: { id: true, number: true, title: true, ownerId: true, departmentId: true } } } });
}
