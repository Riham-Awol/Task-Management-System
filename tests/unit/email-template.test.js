import { describe, it, expect } from "vitest";
import { brandedEmail, escapeHtml, emailLogoAttachment, EMAIL_LOGO_CID } from "@/lib/email-template";

describe("brandedEmail", () => {
  const base = { heading: "Reset your password", greeting: "Hi Sam,", paragraphs: ["Choose a new one."], action: { label: "Choose a new password", url: "https://app.example.com/reset-password?token=abc" }, footnote: "Expires in 1 hour." };

  it("embeds the logo by cid and keeps a plain-text part with the link", () => {
    const { html, text } = brandedEmail(base);
    expect(html).toContain(`src="cid:${EMAIL_LOGO_CID}"`);
    expect(html).toContain('alt="TaskFlow"');
    expect(html).toContain('href="https://app.example.com/reset-password?token=abc"');
    expect(text).toContain("Choose a new password:\nhttps://app.example.com/reset-password?token=abc");
    expect(text).toContain("Hi Sam,");
    expect(text).not.toContain("<");
  });

  it("escapes user-provided values in the HTML", () => {
    const { html } = brandedEmail({ heading: "<script>alert(1)</script>", paragraphs: ['Org "A&B" <img src=x onerror=1>'], details: [{ label: "Role", value: "<b>Admin</b>" }] });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>Admin</b>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("Org &quot;A&amp;B&quot; &lt;img src=x onerror=1&gt;");
  });

  it("drops buttons whose link is not http(s)", () => {
    const { html, text } = brandedEmail({ heading: "x", action: { label: "Click", url: "javascript:alert(1)" } });
    expect(html).not.toContain("javascript:");
    expect(text).not.toContain("javascript:");
  });

  it("skips empty paragraphs and details", () => {
    const { html } = brandedEmail({ heading: "x", paragraphs: [null, "", "Kept"], details: [{ label: "Empty", value: "" }] });
    expect(html).toContain("Kept");
    expect(html).not.toContain("Empty");
  });

  it("provides a valid inline PNG attachment for the logo", () => {
    const a = emailLogoAttachment();
    expect(a.cid).toBe(EMAIL_LOGO_CID);
    expect(a.contentType).toBe("image/png");
    expect(a.content.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  });

  it("escapeHtml handles all special characters", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});
