import PDFDocument from "pdfkit";
import { PDF_LOGO } from "@/lib/pdf-logo";
import writeXlsxFile from "write-excel-file/node";

// ───────── CSV ─────────
function csvCell(v) {
  if (v === null || v === undefined) return "";
  let s = String(v);
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function reportToCSV(report) {
  const lines = [report.columns.map((c) => csvCell(c.label)).join(",")];
  for (const r of report.rows) lines.push(report.columns.map((c) => csvCell(r[c.key])).join(","));
  return "﻿" + lines.join("\r\n");
}

// ───────── Excel ─────────
const XLSX_LOGO_H = 36; // logo height in screen pixels; width keeps the aspect ratio

export async function reportToXLSX(report, { color } = {}) {
  color ||= "#76243f";
  const n = Math.max(report.columns.length, 1);
  const span = (cell) => ({ ...cell, columnSpan: n });
  // Row 1 is left blank and made tall enough for the logo image, which sits on its own layer.
  const logoRow = [span({ value: "", height: 40 })];
  const title = [span({ value: report.title, fontWeight: "bold", fontSize: 16, textColor: color, height: 24 })];
  const sub = [span({ value: report.subtitle || "", textColor: "#64748B" })];
  // Text columns that only hold figures ("23.6%", "6.6", "—") become real numbers so Excel can sort and sum them.
  const figureCol = report.columns.map((c) => c.type === "text" && isFigureColumn(report.rows.map((r) => (r[c.key] == null ? "" : String(r[c.key])))));
  const rows = report.rows.map((r) =>
    report.columns.map((c, i) => {
      const v = r[c.key];
      if ((c.type === "number" || c.type === "money") && typeof v === "number") return { value: v, type: Number, format: c.type === "money" ? "#,##0.00" : undefined };
      const str = v === null || v === undefined ? "" : String(v);
      if (figureCol[i]) {
        const pct = /^([-+]?[\d,]*\.?\d+)\s?%$/.exec(str);
        if (pct) return { value: Number((Number(pct[1].replace(/,/g, "")) / 100).toPrecision(12)), type: Number, format: "0.0%" };
        if (/^[-+]?[\d,]*\.?\d+$/.test(str)) return { value: Number(str.replace(/,/g, "")), type: Number };
        return { value: str, type: String, align: "right" };
      }
      return { value: str, type: String };
    }),
  );
  const header = report.columns.map((c, i) => ({ value: c.label, fontWeight: "bold", backgroundColor: "#EEF2FF", borderColor: "#CBD5E1", borderStyle: "thin", wrap: true, alignVertical: "center", align: c.type === "text" && !figureCol[i] ? "left" : "right" }));
  const summary = (report.summary || []).map((s) => [{ value: s.label, fontWeight: "bold" }, typeof s.value === "number" ? { value: s.value, type: Number, format: Number.isInteger(s.value) ? "#,##0" : "#,##0.00" } : { value: String(s.value), type: String }]);
  const data = [logoRow, title, sub, [], header, ...rows];
  if (summary.length) data.push([], [{ value: "Summary", fontWeight: "bold" }], ...summary);
  if (report.note) data.push([], [span({ value: report.note, textColor: "#64748B" })]);
  data.push([], [span({ value: `Exported from TaskFlow on ${new Date(report.generatedAt || Date.now()).toISOString().slice(0, 16).replace("T", " ")} UTC`, textColor: "#94A3B8" })]);
  const images = [
    {
      content: Buffer.from(PDF_LOGO.base64, "base64"),
      contentType: "image/png",
      width: Math.round((PDF_LOGO.width / PDF_LOGO.height) * XLSX_LOGO_H),
      height: XLSX_LOGO_H,
      dpi: 96,
      anchor: { row: 1, column: 1 },
      offsetX: 2,
      offsetY: 3,
      title: "TaskFlow",
      description: "TaskFlow logo",
    },
  ];
  // Size each column to its content (header, values, and summary labels in the first column).
  const textLen = (v) => (typeof v === "number" ? v.toLocaleString("en-US", { maximumFractionDigits: 2 }).length + 3 : String(v ?? "").length);
  const columns = report.columns.map((c, i) => {
    const longest = Math.max(textLen(c.label), ...report.rows.map((r) => textLen(r[c.key])), ...(i === 0 ? (report.summary || []).map((s) => textLen(s.label)) : []));
    return { width: Math.min(45, Math.max(10, longest + 2)) };
  });
  return writeXlsxFile(data, { columns, sheet: "Report", images }, { fontFamily: "Arial", fontSize: 10 }).toBuffer();
}

// ───────── PDF ─────────
let logoBuf;
const docLogos = new WeakMap();
// openImage once per document so every page references a single embedded copy.
const logo = (doc) => {
  if (!docLogos.has(doc)) docLogos.set(doc, doc.openImage((logoBuf ||= Buffer.from(PDF_LOGO.base64, "base64"))));
  return docLogos.get(doc);
};

/** Draw the TaskFlow logo `h` points tall at (x, y). Returns its width. */
export function drawLogo(doc, x, y, h) {
  const w = (PDF_LOGO.width / PDF_LOGO.height) * h;
  doc.image(logo(doc), x, y, { width: w, height: h });
  return w;
}

/** Footer on every page: optional label on the left, small logo + page count on the right. */
function drawFooters(doc, label) {
  const { start, count } = doc.bufferedPageRange();
  for (let i = start; i < start + count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0; // writing inside the margin must not add a page
    const y = doc.page.height - 28;
    const right = doc.page.width - 40;
    doc.moveTo(40, y - 8).lineTo(right, y - 8).strokeColor("#e2e8f0").lineWidth(0.5).stroke();
    doc.font("Helvetica").fontSize(7).fillColor("#94a3b8");
    if (label) doc.text(label, 40, y, { width: 300, lineBreak: false });
    const pageTxt = `Page ${i - start + 1} of ${count}`;
    const tw = doc.widthOfString(pageTxt);
    doc.text(pageTxt, right - tw, y, { lineBreak: false });
    drawLogo(doc, right - tw - 12 - (PDF_LOGO.width / PDF_LOGO.height) * 10, y - 2, 10);
    doc.page.margins.bottom = bottom;
  }
}

function pdfBuffer(build, opts = {}, footer) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margins: { top: 40, left: 40, right: 40, bottom: 52 }, bufferPages: true, info: { Creator: "TaskFlow", Producer: "TaskFlow" }, ...opts });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    try {
      build(doc);
      drawFooters(doc, footer);
      doc.end();
    } catch (e) {
      reject(e);
    }
  });
}

// PDFKit's built-in Helvetica only covers WinAnsi; swap common symbols it can't draw.
const PDF_SUBS = { "→": "->", "←": "<-", "−": "-", "≈": "~", "≤": "<=", "≥": ">=", "✓": "Yes", "✗": "No" };
const pdfText = (v) => (v == null ? "" : String(v).replace(/[→←−≈≤≥✓✗]/g, (c) => PDF_SUBS[c]));

const FIGURE = /^[-+]?[\d.,]+\s?(%|h|d|x|days?|hrs?)?$/i;
const isFigureColumn = (vals) => {
  const filled = vals.filter((v) => v !== "" && v !== "—" && v !== "-");
  return filled.length > 0 && filled.every((v) => FIGURE.test(String(v)));
};

const fmtNum = (v) => (typeof v === "number" ? v.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) : pdfText(v));

export function reportToPDF(report, { color } = {}) {
  color ||= "#76243f";
  return pdfBuffer(
    (doc) => {
      const W = doc.page.width - 80;
      drawLogo(doc, 40, 34, 24);
      doc.rect(40, 66, W, 2).fill(color);
      doc.y = 80;
      doc.fillColor(color).fontSize(18).font("Helvetica-Bold").text(pdfText(report.title), 40);
      doc.fillColor("#64748b").fontSize(9).font("Helvetica").text(`${pdfText(report.subtitle)} · generated ${new Date(report.generatedAt || Date.now()).toISOString().slice(0, 16).replace("T", " ")} UTC`);
      doc.moveDown(0.8);
      if (report.summary?.length) {
        doc.fillColor("#0f172a").fontSize(10).font("Helvetica-Bold").text("Summary");
        doc.font("Helvetica").fontSize(9);
        for (const s of report.summary) doc.text(`${pdfText(s.label)}: ${fmtNum(s.value)}`);
        doc.moveDown(0.6);
      }
      // Table
      const cols = report.columns;
      const cells = report.rows.map((r) => cols.map((c) => fmtNum(r[c.key])));
      // Text columns that only ever hold figures (e.g. "23.6%", "4.2 d", "—") read better right-aligned.
      const align = cols.map((c, i) => (c.type !== "text" || isFigureColumn(cells.map((row) => row[i])) ? "right" : "left"));
      const weights = cols.map((c) => (["reasons", "why", "project", "milestone", "employee"].includes(c.key) ? 2.2 : c.type === "text" ? 1.2 : 1));
      const totalW = weights.reduce((a, b) => a + b, 0);
      const widths = weights.map((w) => (w / totalW) * W);
      const PAD = 4; // per side, so neighbouring columns are always 8pt apart
      const header = cols.map((c) => pdfText(c.label));
      const rowHeight = (row, bold) => {
        doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(7);
        return Math.max(...row.map((c, i) => doc.heightOfString(String(c ?? ""), { width: widths[i] - PAD * 2 })), 8) + 6;
      };
      const drawRow = (row, bold, fill) => {
        const h = rowHeight(row, bold);
        doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(7);
        const y = doc.y;
        if (fill) doc.rect(40, y, W, h).fill(fill);
        let x = 40;
        row.forEach((c, i) => {
          doc.fillColor("#0f172a").text(String(c ?? ""), x + PAD, y + 3, { width: widths[i] - PAD * 2, align: align[i] });
          x += widths[i];
        });
        doc.y = y + h;
        doc.moveTo(40, doc.y).lineTo(40 + W, doc.y).strokeColor("#e2e8f0").lineWidth(0.5).stroke();
      };
      const drawHeader = () => drawRow(header, true, "#eef2ff");
      drawHeader();
      if (!report.rows.length) {
        doc.moveDown().font("Helvetica-Oblique").fontSize(9).fillColor("#64748b").text("No records match these filters.", 40);
      }
      cells.forEach((row, idx) => {
        // New page: repeat the column headings so later pages stay readable.
        if (doc.y + rowHeight(row) > doc.page.height - 52) {
          doc.addPage();
          drawHeader();
        }
        drawRow(row, false, idx % 2 ? "#f8fafc" : null);
      });
      if (report.note) {
        doc.moveDown().font("Helvetica-Oblique").fontSize(8).fillColor("#64748b").text(pdfText(report.note), 40, doc.y, { width: W });
      }
    },
    { layout: report.columns.length > 7 ? "landscape" : "portrait", info: { Title: report.title, Creator: "TaskFlow", Producer: "TaskFlow" } },
    `${report.title} · TaskFlow`,
  );
}

/** Professional invoice PDF. */
export function invoiceToPDF({ invoice, org, client, project, paid }) {
  const money = (v) => `${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${invoice.currency}`;
  const d = (x) => new Date(x).toISOString().slice(0, 10);
  return pdfBuffer((doc) => {
    const color = org.primaryColor || "#76243f";
    doc.rect(0, 0, doc.page.width, 6).fill(color);
    doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(20).text(org.name, 40, 40);
    doc.font("Helvetica").fontSize(9).fillColor("#475569");
    [org.address, org.email, org.phone, org.website, org.taxId ? `Tax ID: ${org.taxId}` : null].filter(Boolean).forEach((l) => doc.text(l));
    doc.font("Helvetica-Bold").fontSize(22).fillColor(color).text("INVOICE", 350, 40, { width: 205, align: "right" });
    doc.font("Helvetica").fontSize(9).fillColor("#0f172a");
    const meta = [["Invoice #", invoice.number], ["Issue date", d(invoice.issueDate)], ["Due date", d(invoice.dueDate)], ["Status", invoice.displayStatus || invoice.status]];
    let y = 72;
    for (const [k, v] of meta) {
      doc.fillColor("#64748b").text(k, 350, y, { width: 90, align: "right" });
      doc.fillColor("#0f172a").text(v, 445, y, { width: 110, align: "right" });
      y += 14;
    }
    doc.moveDown(2);
    y = Math.max(doc.y, 150);
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#64748b").text("BILL TO", 40, y);
    doc.font("Helvetica-Bold").fontSize(11).fillColor("#0f172a").text(client.name, 40, y + 12);
    doc.font("Helvetica").fontSize(9).fillColor("#475569");
    [client.companyName, client.address, client.email, client.taxId ? `Tax ID: ${client.taxId}` : null].filter(Boolean).forEach((l) => doc.text(l, 40));
    if (project) {
      doc.font("Helvetica-Bold").fontSize(9).fillColor("#64748b").text("PROJECT", 350, y, { width: 205, align: "right" });
      doc.font("Helvetica").fontSize(10).fillColor("#0f172a").text(`${project.code} · ${project.name}`, 350, y + 12, { width: 205, align: "right" });
    }
    doc.y = Math.max(doc.y, y + 70) + 10;
    // items
    const cols = [{ l: "Description", w: 215, a: "left" }, { l: "Qty", w: 45, a: "right" }, { l: "Unit price", w: 75, a: "right" }, { l: "Disc. %", w: 45, a: "right" }, { l: "Tax %", w: 40, a: "right" }, { l: "Amount", w: 95, a: "right" }];
    const row = (cells, header) => {
      const yy = doc.y;
      doc.font(header ? "Helvetica-Bold" : "Helvetica").fontSize(9);
      const h = Math.max(...cells.map((c, i) => doc.heightOfString(pdfText(c), { width: cols[i].w - 6 }))) + 8;
      if (yy + h > doc.page.height - 120) {
        doc.addPage();
        if (!header) row(cols.map((c) => c.l), true); // repeat headings on the new page
      }
      doc.font(header ? "Helvetica-Bold" : "Helvetica").fontSize(9);
      const top = doc.y;
      if (header) doc.rect(40, top, 515, h).fill("#eef2ff");
      let x = 40;
      cells.forEach((c, i) => {
        doc.fillColor("#0f172a").text(pdfText(c), x + 3, top + 4, { width: cols[i].w - 6, align: cols[i].a });
        x += cols[i].w;
      });
      doc.y = top + h;
      doc.moveTo(40, doc.y).lineTo(555, doc.y).strokeColor("#e2e8f0").lineWidth(0.5).stroke();
    };
    row(cols.map((c) => c.l), true);
    for (const it of invoice.items) row([it.description, Number(it.quantity), Number(it.unitPrice).toFixed(2), Number(it.discountPct), Number(it.taxPct), Number(it.amount).toFixed(2)]);
    doc.moveDown();
    const tot = [["Subtotal", invoice.subtotal], ["Discounts", `-${Number(invoice.discountTotal).toFixed(2)}`], ["Tax", invoice.taxTotal], ["Total", invoice.total], ["Paid", paid], ["Balance due", Number(invoice.total) - Number(paid)]];
    let ty = doc.y;
    for (const [k, v] of tot) {
      const bold = k === "Total" || k === "Balance due";
      doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(bold ? 11 : 9).fillColor(bold ? color : "#0f172a");
      doc.text(k, 330, ty, { width: 110, align: "right" });
      doc.text(typeof v === "string" && v.startsWith("-") ? `${v} ${invoice.currency}` : money(v), 440, ty, { width: 115, align: "right" });
      ty += bold ? 16 : 13;
    }
    doc.y = ty + 10;
    if (invoice.notes) { doc.font("Helvetica-Bold").fontSize(9).fillColor("#64748b").text("Notes", 40); doc.font("Helvetica").fillColor("#0f172a").text(pdfText(invoice.notes), 40, doc.y, { width: 515 }); doc.moveDown(); }
    if (invoice.terms) { doc.font("Helvetica-Bold").fontSize(9).fillColor("#64748b").text("Terms", 40); doc.font("Helvetica").fillColor("#0f172a").text(pdfText(invoice.terms), 40, doc.y, { width: 515 }); }
  }, { info: { Title: `Invoice ${invoice.number}`, Author: org.name, Creator: "TaskFlow", Producer: "TaskFlow" } }, `Invoice ${invoice.number} · ${org.name} · issued with TaskFlow`);
}
