import { describe, it, expect } from "vitest";
import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { reportToXLSX } from "@/lib/export";

// Lists the entries of a zip (xlsx) without extra dependencies.
function zipEntries(buf) {
  const names = [];
  let i = 0;
  while ((i = buf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), i)) !== -1) {
    const nameLen = buf.readUInt16LE(i + 28);
    names.push(buf.subarray(i + 46, i + 46 + nameLen).toString());
    i += 46;
  }
  return names;
}

describe("Excel export", () => {
  const report = { title: "Test report", subtitle: "Acme · All time", note: "Note", summary: [{ label: "Rows", value: 2 }], columns: [{ key: "name", label: "Name", type: "text" }, { key: "amt", label: "Amount", type: "money" }], rows: [{ name: "A", amt: 10 }, { name: "=1+1", amt: 2.5 }] };

  it("embeds the TaskFlow logo as an image on the sheet", async () => {
    const buf = Buffer.from(await reportToXLSX(report));
    const entries = zipEntries(buf);
    expect(entries.some((e) => /^xl\/media\/.+\.png$/.test(e))).toBe(true);
    expect(entries.some((e) => /^xl\/drawings\/drawing\d+\.xml$/.test(e))).toBe(true);
  });

  it("accepts a missing organization colour", async () => {
    const buf = Buffer.from(await reportToXLSX(report, { color: null }));
    expect(buf.subarray(0, 2).toString()).toBe("PK");
  });

  it("keeps cell values as values, not formulas", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xlsx-"));
    const file = path.join(dir, "r.xlsx");
    fs.writeFileSync(file, Buffer.from(await reportToXLSX(report)));
    let xml;
    try { xml = execFileSync("unzip", ["-p", file, "xl/worksheets/sheet1.xml"]).toString(); } catch { return; } // unzip unavailable
    expect(xml).not.toContain("<f>");
  });

  it("stores percentage and numeric text columns as numbers", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xlsx-"));
    const file = path.join(dir, "m.xlsx");
    const r = { title: "M", columns: [{ key: "p", label: "Project", type: "text" }, { key: "m", label: "Margin", type: "text" }], rows: [{ p: "A", m: "23.6%" }, { p: "B", m: "—" }] };
    fs.writeFileSync(file, Buffer.from(await reportToXLSX(r)));
    let xml;
    try { xml = execFileSync("unzip", ["-p", file, "xl/worksheets/sheet1.xml"]).toString(); } catch { return; }
    expect(xml).toMatch(/<v>0\.236<\/v>/);
  });
});
