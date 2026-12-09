/**
 * Next run time for a report schedule, strictly after `from` (UTC).
 * DAILY at hourUtc; WEEKLY on dayOfWeek (0 = Sunday); MONTHLY on dayOfMonth
 * (clamped to the month's last day, so 31 means "last day of the month").
 */
export function nextRunAt({ frequency, hourUtc = 6, dayOfWeek = 1, dayOfMonth = 1 }, from = new Date()) {
  const f = new Date(from);
  const at = (y, m, d) => new Date(Date.UTC(y, m, d, hourUtc, 0, 0, 0));
  if (frequency === "DAILY") {
    let t = at(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate());
    if (t <= f) t = at(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate() + 1);
    return t;
  }
  if (frequency === "WEEKLY") {
    const delta = (dayOfWeek - f.getUTCDay() + 7) % 7;
    let t = at(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate() + delta);
    if (t <= f) t = at(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate() + delta + 7);
    return t;
  }
  if (frequency === "MONTHLY") {
    const clamp = (y, m) => Math.min(dayOfMonth, new Date(Date.UTC(y, m + 1, 0)).getUTCDate());
    let y = f.getUTCFullYear(), m = f.getUTCMonth();
    let t = at(y, m, clamp(y, m));
    if (t <= f) {
      m += 1;
      if (m > 11) { m = 0; y += 1; }
      t = at(y, m, clamp(y, m));
    }
    return t;
  }
  throw new Error(`Unknown frequency ${frequency}`);
}
