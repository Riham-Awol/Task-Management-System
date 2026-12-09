import crypto from "node:crypto";
import { prisma } from "@/lib/db";
import { AppError, NotFoundError } from "@/lib/errors";
import { requirePerm } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { encryptSecret, decryptSecret } from "@/lib/security/secrets";
import { assertPublicUrl } from "@/lib/security/net";

export const WEBHOOK_EVENTS = {
  "finding.detected": "A new cost leakage finding was detected",
  "opportunity.status_changed": "A savings opportunity changed status",
  "savings.verified": "Savings were independently verified",
  "automation.fired": "An automation rule ran its actions",
};

const MAX_ATTEMPTS = 6;
const BACKOFF_MIN = [1, 5, 30, 120, 720];
const TIMEOUT_MS = 10000;

const audit = (ctx, db, a) => writeAudit(db, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, entityType: "Webhook", ...a });

function cleanEvents(events) {
  const list = [...new Set(events || [])].filter((e) => WEBHOOK_EVENTS[e]);
  if (!list.length) throw new AppError("Choose at least one event.");
  return list;
}

async function checkUrl(url) {
  try {
    return (await assertPublicUrl(url)).toString();
  } catch (e) {
    throw new AppError(e.message);
  }
}

export async function listWebhooks(ctx) {
  requirePerm(ctx, "integration.manage");
  const hooks = await prisma.webhook.findMany({ where: { orgId: ctx.orgId }, orderBy: { createdAt: "asc" }, include: { deliveries: { orderBy: { createdAt: "desc" }, take: 10 } } });
  return hooks.map(({ secretEnc, ...h }) => h);
}

/** Returns the signing secret once; afterwards only its encrypted form is stored. */
export async function createWebhook(ctx, { name, url, events }) {
  requirePerm(ctx, "integration.manage");
  const secret = `whsec_${crypto.randomBytes(24).toString("base64url")}`;
  const hook = await prisma.webhook.create({ data: { orgId: ctx.orgId, name, url: await checkUrl(url), events: cleanEvents(events), secretEnc: encryptSecret(secret), createdById: ctx.userId } });
  await audit(ctx, prisma, { action: "webhook.create", entityId: hook.id, summary: `Added webhook ${name} (${hook.events.join(", ")})` });
  return { id: hook.id, secret };
}

export async function updateWebhook(ctx, { id, name, url, events, enabled }) {
  requirePerm(ctx, "integration.manage");
  const h = await prisma.webhook.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!h) throw new NotFoundError("Webhook not found.");
  const data = { name, url: await checkUrl(url), events: cleanEvents(events), enabled: !!enabled };
  await prisma.webhook.update({ where: { id }, data });
  await audit(ctx, prisma, { action: "webhook.update", entityId: id, summary: `Updated webhook ${name}${data.enabled ? "" : " (disabled)"}`, before: { url: h.url, events: h.events, enabled: h.enabled }, after: data });
}

export async function deleteWebhook(ctx, { id }) {
  requirePerm(ctx, "integration.manage");
  const h = await prisma.webhook.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!h) throw new NotFoundError("Webhook not found.");
  await prisma.webhook.delete({ where: { id } });
  await audit(ctx, prisma, { action: "webhook.delete", entityId: id, summary: `Deleted webhook ${h.name}` });
}

/**
 * Queue an event for every enabled webhook subscribed to it (outbox pattern:
 * pass the transaction so the event exists only if the change commits).
 */
export async function emitEvent(db, orgId, event, data) {
  const hooks = await db.webhook.findMany({ where: { orgId, enabled: true, events: { has: event } }, select: { id: true } });
  if (!hooks.length) return 0;
  const payload = { event, createdAt: new Date().toISOString(), data };
  await db.webhookDelivery.createMany({ data: hooks.map((h) => ({ orgId, webhookId: h.id, event, payload })) });
  kickDeliveries();
  return hooks.length;
}

let kickTimer = null;
function kickDeliveries() {
  if (process.env.NODE_ENV === "test" || kickTimer) return;
  // Shortly after the surrounding transaction commits; anything missed is
  // retried by the background job runner.
  kickTimer = setTimeout(() => {
    kickTimer = null;
    deliverPending().catch((e) => console.error("[webhooks]", e.message));
  }, 1500);
  kickTimer.unref?.();
}

export function signPayload(secret, timestamp, body) {
  return crypto.createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

async function attempt(delivery, hook, now) {
  const body = JSON.stringify({ id: delivery.id, ...delivery.payload });
  const ts = Math.floor(now.getTime() / 1000);
  let code = null, error = null;
  try {
    await assertPublicUrl(hook.url);
    const res = await fetch(hook.url, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "content-type": "application/json",
        "user-agent": "CostIQ-Webhooks/1.0",
        "x-costiq-event": delivery.event,
        "x-costiq-delivery": delivery.id,
        "x-costiq-signature": `t=${ts},v1=${signPayload(decryptSecret(hook.secretEnc), ts, body)}`,
      },
      body,
    });
    code = res.status;
    if (res.status < 200 || res.status >= 300) error = `HTTP ${res.status}`;
  } catch (e) {
    error = String(e.message || e).slice(0, 300);
  }
  const attempts = delivery.attempts + 1;
  if (!error) {
    await prisma.webhookDelivery.update({ where: { id: delivery.id }, data: { status: "SUCCESS", attempts, responseCode: code, error: null, deliveredAt: now } });
    return true;
  }
  const failed = attempts >= MAX_ATTEMPTS;
  await prisma.webhookDelivery.update({
    where: { id: delivery.id },
    data: { status: failed ? "FAILED" : "PENDING", attempts, responseCode: code, error, nextAttemptAt: new Date(now.getTime() + (BACKOFF_MIN[attempts - 1] || 720) * 60000) },
  });
  return false;
}

/** Deliver queued events; retries with backoff, gives up after 6 attempts. */
export async function deliverPending({ now = new Date(), limit = 100, webhookId } = {}) {
  const due = await prisma.webhookDelivery.findMany({ where: { status: "PENDING", nextAttemptAt: { lte: now }, ...(webhookId ? { webhookId } : {}) }, orderBy: { createdAt: "asc" }, take: limit, include: { webhook: true } });
  let delivered = 0, failed = 0;
  for (const d of due) {
    if (!d.webhook.enabled) continue;
    // Claim the row so parallel runners do not send it twice.
    const claimed = await prisma.webhookDelivery.updateMany({ where: { id: d.id, status: "PENDING", attempts: d.attempts }, data: { nextAttemptAt: new Date(now.getTime() + 60000) } });
    if (!claimed.count) continue;
    if (await attempt(d, d.webhook, now)) delivered++;
    else failed++;
  }
  return { delivered, failed };
}

/** Send a "ping" now and report the real outcome. */
export async function testWebhook(ctx, { id }) {
  requirePerm(ctx, "integration.manage");
  const h = await prisma.webhook.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!h) throw new NotFoundError("Webhook not found.");
  const d = await prisma.webhookDelivery.create({ data: { orgId: ctx.orgId, webhookId: id, event: "ping", payload: { event: "ping", createdAt: new Date().toISOString(), data: { message: "Test event from CostIQ" } } }, include: { webhook: true } });
  const ok = await attempt({ ...d, attempts: MAX_ATTEMPTS - 1 }, h, new Date());
  const after = await prisma.webhookDelivery.findUnique({ where: { id: d.id } });
  return { ok, responseCode: after.responseCode, error: after.error };
}
