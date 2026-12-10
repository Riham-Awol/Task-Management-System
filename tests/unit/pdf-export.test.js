import { describe, it, expect } from "vitest";
import { reportToPDF, invoiceToPDF } from "@/lib/export";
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
