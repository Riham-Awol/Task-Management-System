import { z } from "zod";
import { brandedEmail } from "@/lib/email-template";
import { prisma } from "@/lib/db";
import { AppError, NotFoundError, ForbiddenError } from "@/lib/errors";
import { hasPerm, loadOrgContext } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { sendEmail, emailEnabled, appUrl } from "@/lib/email";
import { putObject, newStorageKey } from "@/lib/storage";
import { reportToCSV, reportToPDF, reportToXLSX } from "@/lib/export";
import { REPORTS, generateReport, availableReports } from "@/server/reports";
import { nextRunAt } from "@/lib/schedule";

export const scheduleSchema = z
  .object({
    id: z.string().max(40).optional().nullable(),
    name: z.string().trim().min(1).max(120),
    reportKey: z.string().max(60),
    format: z.enum(["xlsx", "csv", "pdf"]).default("xlsx"),
    frequency: z.enum(["DAILY", "WEEKLY", "MONTHLY"]),
    dayOfWeek: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(0).max(6).nullable()).default(null),
    dayOfMonth: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(1).max(31).nullable()).default(null),
    hourUtc: z.preprocess((v) => Number(v ?? 6), z.number().int().min(0).max(23)),
    recipientIds: z.array(z.string().max(40)).min(1, "Choose at least one recipient").max(50),
    enabled: z.boolean().default(true),
  })
  .refine((s) => s.frequency !== "WEEKLY" || s.dayOfWeek !== null, { message: "Choose a day of the week", path: ["dayOfWeek"] })
  .refine((s) => s.frequency !== "MONTHLY" || s.dayOfMonth !== null, { message: "Choose a day of the month", path: ["dayOfMonth"] });

const MIME = { xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", csv: "text/csv; charset=utf-8", pdf: "application/pdf" };

function canSchedule(ctx) {
  return availableReports(ctx).length > 0;
}

/** Schedules the user created, or all of them for members with report.schedule. */
export async function listSchedules(ctx) {
  if (!canSchedule(ctx)) throw new ForbiddenError();
  const where = { orgId: ctx.orgId, ...(hasPerm(ctx, "report.schedule") ? {} : { createdById: ctx.userId }) };
  return prisma.scheduledReport.findMany({ where, orderBy: { createdAt: "asc" }, include: { runs: { orderBy: { createdAt: "desc" }, take: 6 } } });
}

/**
 * Anyone who can run a report may schedule it for themselves. Sending to other
 * people needs report.schedule. Each recipient receives the report generated
 * with their own permissions and data scope, never the scheduler's.
 */
export async function saveSchedule(ctx, input) {
  const s = scheduleSchema.parse(input);
  const def = REPORTS[s.reportKey];
  if (!def || !hasPerm(ctx, def.perm)) throw new AppError("You cannot run that report.");
  const recipients = [...new Set(s.recipientIds)];
  if (recipients.some((id) => id !== ctx.userId) && !hasPerm(ctx, "report.schedule")) throw new ForbiddenError("You can only schedule reports for yourself.");
  const n = await prisma.membership.count({ where: { orgId: ctx.orgId, status: "ACTIVE", userId: { in: recipients } } });
  if (n !== recipients.length) throw new AppError("Every recipient must be an active member.");
  const data = { name: s.name, reportKey: s.reportKey, format: s.format, frequency: s.frequency, dayOfWeek: s.frequency === "WEEKLY" ? s.dayOfWeek : null, dayOfMonth: s.frequency === "MONTHLY" ? s.dayOfMonth : null, hourUtc: s.hourUtc, recipientIds: recipients, enabled: s.enabled };
  data.nextRunAt = nextRunAt(data, new Date());
  if (s.id) {
    const ex = await prisma.scheduledReport.findFirst({ where: { id: s.id, orgId: ctx.orgId } });
    if (!ex) throw new NotFoundError("Schedule not found.");
    if (ex.createdById !== ctx.userId && !hasPerm(ctx, "report.schedule")) throw new ForbiddenError();
    await prisma.scheduledReport.update({ where: { id: s.id }, data });
    await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, action: "schedule.update", entityType: "ScheduledReport", entityId: s.id, summary: `Updated scheduled report ${s.name}` });
    return { id: s.id };
  }
  const r = await prisma.scheduledReport.create({ data: { ...data, orgId: ctx.orgId, createdById: ctx.userId } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, action: "schedule.create", entityType: "ScheduledReport", entityId: r.id, summary: `Scheduled ${def.title} (${s.frequency.toLowerCase()}, ${recipients.length} recipient(s))` });
  return { id: r.id };
}

export async function deleteSchedule(ctx, { id }) {
  const ex = await prisma.scheduledReport.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!ex) throw new NotFoundError("Schedule not found.");
  if (ex.createdById !== ctx.userId && !hasPerm(ctx, "report.schedule")) throw new ForbiddenError();
  await prisma.scheduledReport.delete({ where: { id } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, action: "schedule.delete", entityType: "ScheduledReport", entityId: id, summary: `Deleted scheduled report ${ex.name}` });
}

async function render(data, format, org) {
  if (format === "pdf") return Buffer.from(await reportToPDF(data, { color: org.primaryColor }));
  if (format === "csv") return Buffer.from(reportToCSV(data), "utf8");
  return Buffer.from(await reportToXLSX(data, { color: org.primaryColor }));
}

/** Generate and deliver one schedule to every recipient. */
export async function deliverSchedule(schedule, now = new Date()) {
  const org = await prisma.organization.findUnique({ where: { id: schedule.orgId } });
  const results = [];
  for (const userId of schedule.recipientIds) {
    const base = { orgId: org.id, scheduleId: schedule.id, recipientId: userId };
    const ctx = await loadOrgContext(userId, org.id, { byId: true });
    const def = REPORTS[schedule.reportKey];
    if (!ctx || !def || !hasPerm(ctx, def.perm)) {
      results.push(await prisma.reportRun.create({ data: { ...base, status: "SKIPPED", error: !ctx ? "Recipient is no longer an active member" : "Recipient is not allowed to see this report" } }));
      continue;
    }
    try {
      const data = await generateReport(ctx, schedule.reportKey, {});
      const buf = await render(data, schedule.format, org);
      const fileName = `${schedule.reportKey}-${now.toISOString().slice(0, 10)}.${schedule.format}`;
      const key = newStorageKey(org.id, fileName);
      await putObject(key, buf, MIME[schedule.format]);
      const run = await prisma.reportRun.create({ data: { ...base, status: "DELIVERED", fileKey: key, fileName, mimeType: MIME[schedule.format], size: buf.length } });
      const link = `/api/report-runs/${run.id}`;
      await notify(prisma, { orgId: org.id, userIds: [userId], type: "REPORT", title: `Scheduled report ready: ${schedule.name}`, body: data.title, link });
      if (emailEnabled()) {
        const mail = brandedEmail({
          heading: data.title,
          preheader: `Your scheduled report "${schedule.name}" is ready.`,
          paragraphs: [data.subtitle, `Your scheduled report "${schedule.name}" is attached as ${fileName}.`],
          details: [{ label: "Organization", value: org.name }, { label: "Format", value: String(schedule.format).toUpperCase() }],
          action: { label: "Open in TaskFlow", url: appUrl(link) },
        });
        await sendEmail({ to: ctx.user.email, subject: `[TaskFlow] ${schedule.name}`, ...mail, attachments: [{ filename: fileName, content: buf, contentType: MIME[schedule.format] }] });
      }
      results.push(run);
    } catch (e) {
      results.push(await prisma.reportRun.create({ data: { ...base, status: "FAILED", error: String(e.message).slice(0, 300) } }));
    }
  }
  return results;
}

/** Called by the job runner: deliver every schedule that is due, then move it to its next slot. */
export async function runDueSchedules(now = new Date()) {
  const due = await prisma.scheduledReport.findMany({ where: { enabled: true, nextRunAt: { lte: now }, org: { suspendedAt: null } }, take: 200 });
  let delivered = 0;
  for (const s of due) {
    // Claim it first so parallel runners skip it.
    const claimed = await prisma.scheduledReport.updateMany({ where: { id: s.id, nextRunAt: s.nextRunAt }, data: { nextRunAt: nextRunAt(s, now), lastRunAt: now } });
    if (!claimed.count) continue;
    const runs = await deliverSchedule(s, now);
    delivered += runs.filter((r) => r.status === "DELIVERED").length;
  }
  return { schedules: due.length, delivered };
}

export async function runScheduleNow(ctx, { id }) {
  const s = await prisma.scheduledReport.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!s) throw new NotFoundError("Schedule not found.");
  if (s.createdById !== ctx.userId && !hasPerm(ctx, "report.schedule")) throw new ForbiddenError();
  const runs = await deliverSchedule(s);
  await prisma.scheduledReport.update({ where: { id }, data: { lastRunAt: new Date() } });
  return { delivered: runs.filter((r) => r.status === "DELIVERED").length, skipped: runs.filter((r) => r.status !== "DELIVERED").map((r) => r.error) };
}
