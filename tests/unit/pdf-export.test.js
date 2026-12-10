import { describe, it, expect } from "vitest";
import { reportToPDF, invoiceToPDF } from "@/lib/export";
import zlib from "zlib";
import { PDF_LOGO } from "@/lib/pdf-logo";

const pageCount = (buf) => (buf.toString("latin1").match(/\/Type \/Page\b/g) || []).length;
const imageCount = (buf) => (buf.toString("latin1").match(/\/Subtype \/Image/g) || []).length;

describe("PDF exports", () => {
  it("logo asset is a PNG", () => {
    expect(Buffer.from(PDF_LOGO.base64, "base64").subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  });

  it("report PDF embeds the logo and paginates long tables", async () => {
    const rows = Array.from({ length: 140 }, (_, i) => ({ name: `Row ${i}`, value: i }));
    const buf = await reportToPDF({ title: "Test report", columns: [{ key: "name", label: "Name", type: "text" }, { key: "value", label: "Value", type: "number" }], rows });
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pageCount(buf)).toBeGreaterThan(1);
    // header + a footer on every page, yet one embedded image (+ its alpha mask)
    expect(imageCount(buf)).toBe(2);
  });

  it("empty report is a single page", async () => {
    const buf = await reportToPDF({ title: "Empty", columns: [{ key: "a", label: "A", type: "text" }], rows: [] });
    expect(pageCount(buf)).toBe(1);
  });

  it("invoice PDF embeds the logo", async () => {
    const buf = await invoiceToPDF({
      invoice: { number: "INV-1", currency: "USD", issueDate: new Date(), dueDate: new Date(), status: "SENT", items: [{ description: "Work", quantity: 1, unitPrice: 10, discountPct: 0, taxPct: 0, amount: 10 }], subtotal: 10, discountTotal: 0, taxTotal: 0, total: 10 },
      org: { name: "Acme" }, client: { name: "Client" }, project: null, paid: 0,
    });
    expect(imageCount(buf)).toBe(2);
    expect(pageCount(buf)).toBe(1);
  });
});

describe("PDF text", () => {
  it("renders reports containing arrows and minus signs without throwing", async () => {
    const buf = await reportToPDF({ title: "Range", subtitle: "All time → 2026-12-10", note: "a − b", columns: [{ key: "a", label: "A", type: "text" }], rows: [{ a: "≥ 3" }] });
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
  });
});

// Decompress page content streams and return the text shown on each page (pdfkit hex-encodes strings).
function pageTexts(buf) {
  const raw = buf.toString("latin1");
  const out = [];
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let s;
    try { s = zlib.inflateSync(Buffer.from(m[1], "latin1")).toString("latin1"); } catch { continue; }
    if (!/ Tf/.test(s)) continue;
    out.push([...s.matchAll(/<([0-9a-f]+)>/gi)].map((h) => Buffer.from(h[1], "hex").toString("latin1")).join(""));
  }
  return out;
}

describe("PDF tables", () => {
  it("repeats column headings on every page of a long report", async () => {
    const rows = Array.from({ length: 150 }, (_, i) => ({ name: `Row ${i}`, value: i }));
    const buf = await reportToPDF({ title: "Long", columns: [{ key: "name", label: "NameHeading", type: "text" }, { key: "value", label: "ValueHeading", type: "number" }], rows });
    const pages = pageTexts(buf).filter((t) => t.includes("Row "));
    expect(pages.length).toBeGreaterThan(1);
    for (const t of pages) expect(t).toContain("NameHeading");
  });

  it("repeats invoice item headings when items overflow a page", async () => {
    const items = Array.from({ length: 60 }, (_, i) => ({ description: `Item ${i}`, quantity: 1, unitPrice: 1, discountPct: 0, taxPct: 0, amount: 1 }));
    const buf = await invoiceToPDF({
      invoice: { number: "INV-2", currency: "USD", issueDate: new Date(), dueDate: new Date(), status: "SENT", items, subtotal: 60, discountTotal: 0, taxTotal: 0, total: 60 },
      org: { name: "Acme" }, client: { name: "Client" }, project: null, paid: 0,
    });
    const pages = pageTexts(buf).filter((t) => t.includes("Item "));
    expect(pages.length).toBeGreaterThan(1);
    for (const t of pages) expect(t).toContain("Description");
  });
});
