import { prisma } from "@/lib/db";
import { emailLogoAttachment } from "@/lib/email-template";

/**
 * Optional email delivery. Disabled by default (EMAIL_PROVIDER unset or "none"):
 * messages are logged to the server console in development and recorded in
 * EmailLog as SKIPPED. Set EMAIL_PROVIDER=smtp with SMTP_* variables to send.
 */
export function emailEnabled() {
  return process.env.EMAIL_PROVIDER === "smtp" && !!process.env.SMTP_HOST;
}

let transporter;
async function getTransport() {
  if (transporter) return transporter;
  const nodemailer = (await import("nodemailer")).default;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
  });
  return transporter;
}

/** Send an email. Pass html (from brandedEmail) to get the logo attached inline; text is always sent too. */
export async function sendEmail({ to, subject, text, html, attachments }) {
  if (!emailEnabled()) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`\n[email:disabled] To: ${to}\nSubject: ${subject}\n${text}\n`);
    }
    await prisma.emailLog.create({ data: { to, subject, status: "SKIPPED" } }).catch(() => {});
    return { sent: false };
  }
  try {
    const t = await getTransport();
    const all = [...(html ? [emailLogoAttachment()] : []), ...(attachments || [])];
    await t.sendMail({ from: process.env.EMAIL_FROM || "TaskFlow <no-reply@localhost>", to, subject, text, ...(html ? { html } : {}), ...(all.length ? { attachments: all } : {}) });
    await prisma.emailLog.create({ data: { to, subject, status: "SENT" } }).catch(() => {});
    return { sent: true };
  } catch (e) {
    console.error("[email] failed", e.message);
    await prisma.emailLog.create({ data: { to, subject, status: "FAILED", error: String(e.message).slice(0, 500) } }).catch(() => {});
    return { sent: false, error: e.message };
  }
}

export { appUrl, baseUrl } from "@/lib/url";
