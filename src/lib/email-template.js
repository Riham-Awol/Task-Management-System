import { EMAIL_LOGO } from "@/lib/email-logo";

/*
 * Branded TaskFlow email: logo header, heading, paragraphs, optional details and
 * button, footnote. Returns { html, text } so every email keeps a plain-text part.
 * All values are escaped; links must be http(s). Table layout + inline styles for
 * broad email-client support. The logo is attached inline (cid), see lib/email.js.
 */
export const EMAIL_LOGO_CID = "taskflow-logo@taskflow";

const BRAND = "#76243F";
const NAVY = "#172B45";
const BG = "#F1F3F6";

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function safeUrl(url) {
  try {
    const u = new URL(String(url));
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * @param {object} o
 * @param {string} o.heading         Main line, e.g. "Reset your password"
 * @param {string} [o.preheader]     Inbox preview text
 * @param {string} [o.greeting]      e.g. "Hi Selam,"
 * @param {string[]} [o.paragraphs]
 * @param {{label:string,value:string}[]} [o.details]
 * @param {{label:string,url:string}} [o.action]
 * @param {string} [o.footnote]
 */
export function brandedEmail({ heading, preheader, greeting, paragraphs = [], details = [], action, footnote }) {
  const url = action ? safeUrl(action.url) : null;
  const paras = paragraphs.filter(Boolean);
  const rows = details.filter((d) => d && d.value);

  // ---- plain text ----
  const text = [
    greeting,
    heading,
    ...paras,
    rows.length ? rows.map((d) => `${d.label}: ${d.value}`).join("\n") : null,
    url ? `${action.label}:\n${url}` : null,
    footnote,
    "-- \nTaskFlow",
  ].filter(Boolean).join("\n\n");

  // ---- html ----
  const p = (t) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(t)}</p>`;
  const detailHtml = rows.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border-collapse:separate;background:${BG};border-radius:12px;">${rows
        .map((d) => `<tr><td style="padding:10px 16px;font-size:13px;color:#64748b;white-space:nowrap;">${escapeHtml(d.label)}</td><td style="padding:10px 16px;font-size:14px;font-weight:600;color:${NAVY};word-break:break-word;overflow-wrap:anywhere;">${escapeHtml(d.value)}</td></tr>`)
        .join("")}</table>`
    : "";
  const button = url
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 22px;"><tr><td style="border-radius:999px;background:${BRAND};">
         <a href="${escapeHtml(url)}" style="display:inline-block;padding:13px 28px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;">${escapeHtml(action.label)}</a>
       </td></tr></table>
       <p style="margin:0 0 18px;font-size:12px;line-height:1.5;color:#64748b;">Button not working? Paste this link into your browser:<br><a href="${escapeHtml(url)}" style="color:${BRAND};word-break:break-all;">${escapeHtml(url)}</a></p>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${escapeHtml(heading)}</title></head>
<body style="margin:0;padding:0;background:${BG};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader || heading)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BG};"><tr><td align="center" style="padding:32px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
    <tr><td style="background:#ffffff;border-radius:20px 20px 0 0;padding:24px 32px 18px;">
      <img src="cid:${EMAIL_LOGO_CID}" width="${EMAIL_LOGO.width}" height="${EMAIL_LOGO.height}" alt="TaskFlow" style="display:block;border:0;outline:none;height:${EMAIL_LOGO.height}px;width:${EMAIL_LOGO.width}px;">
    </td></tr>
    <tr><td style="height:4px;line-height:4px;font-size:0;background:${BRAND};background-image:linear-gradient(90deg,${BRAND},${NAVY});">&nbsp;</td></tr>
    <tr><td style="background:#ffffff;border-radius:0 0 20px 20px;padding:28px 32px 26px;">
      ${greeting ? `<p style="margin:0 0 6px;font-size:14px;color:#64748b;">${escapeHtml(greeting)}</p>` : ""}
      <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:700;color:${NAVY};">${escapeHtml(heading)}</h1>
      ${paras.map(p).join("")}
      ${detailHtml}
      ${button}
      ${footnote ? `<p style="margin:0;padding-top:16px;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.5;color:#64748b;">${escapeHtml(footnote)}</p>` : ""}
    </td></tr>
    <tr><td align="center" style="padding:18px 12px 0;font-size:12px;color:#94a3b8;">Sent by TaskFlow &middot; Project, task and financial management</td></tr>
  </table>
</td></tr></table>
</body></html>`;

  return { html, text };
}

/** The inline logo attachment that the html above refers to. */
export function emailLogoAttachment() {
  return { filename: "taskflow-logo.png", content: Buffer.from(EMAIL_LOGO.base64, "base64"), contentType: "image/png", cid: EMAIL_LOGO_CID };
}
