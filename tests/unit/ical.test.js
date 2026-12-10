import { describe, it, expect } from "vitest";
import { buildCalendar, escapeText, foldLine, icsDate, icsDateTime } from "@/lib/ical";

describe("iCalendar writer", () => {
  it("escapes text values", () => {
    expect(escapeText("a,b;c\\d\nline")).toBe("a\\,b\;c\\\\d\\nline");
  });

  it("folds long lines at 75 octets without splitting characters", () => {
    const long = "SUMMARY:" + "é".repeat(80);
    const folded = foldLine(long);
    const enc = new TextEncoder();
    for (const part of folded.split("\r\n")) expect(enc.encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.split("\r\n").map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(long);
  });

  it("formats dates in UTC", () => {
    expect(icsDate(new Date("2026-12-31T23:00:00Z"))).toBe("20261231");
    expect(icsDateTime(new Date("2026-01-02T03:04:05Z"))).toBe("20260102T030405Z");
  });

  it("writes all-day events with an exclusive end and timed events in UTC", () => {
    const out = buildCalendar({
      name: "TaskFlow · Acme",
      now: new Date("2026-12-10T00:00:00Z"),
      events: [
        { uid: "task-1@taskflow", summary: "Ship it, now", start: new Date("2026-12-20T00:00:00Z"), allDay: true, url: "https://app.example/t/1" },
        { uid: "off-1@taskflow", summary: "Vacation", start: new Date("2026-12-22T00:00:00Z"), end: new Date("2026-12-24T00:00:00Z"), allDay: true },
        { uid: "mtg-1@taskflow", summary: "Standup", start: new Date("2026-12-21T09:30:00Z"), url: "javascript:alert(1)" },
      ],
    });
    expect(out.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(out.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(out).toContain("DTSTART;VALUE=DATE:20261220\r\nDTEND;VALUE=DATE:20261221");
    expect(out).toContain("DTSTART;VALUE=DATE:20261222\r\nDTEND;VALUE=DATE:20261225");
    expect(out).toContain("DTSTART:20261221T093000Z\r\nDTEND:20261221T103000Z");
    expect(out).toContain("SUMMARY:Ship it\\, now");
    expect(out).toContain("URL:https://app.example/t/1");
    expect(out).not.toContain("javascript:");
    expect(out.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(out).not.toMatch(/[^\r]\n/); // CRLF only
  });
});
