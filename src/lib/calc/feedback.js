/** Client-satisfaction math: averages over a recent window compared with the window before it. */
export const FEEDBACK_WINDOW_DAYS = 30; // one rating per client user per project per window
export const SUMMARY_DAYS = 90;

const DAY = 86400000;
const avg = (xs) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);

export function summarizeRatings(rows, now = new Date(), days = SUMMARY_DAYS) {
  const t = now.getTime();
  const recent = rows.filter((r) => t - new Date(r.createdAt).getTime() <= days * DAY).map((r) => r.rating);
  const before = rows.filter((r) => { const age = t - new Date(r.createdAt).getTime(); return age > days * DAY && age <= 2 * days * DAY; }).map((r) => r.rating);
  const average = avg(recent);
  const previous = avg(before);
  const distribution = [1, 2, 3, 4, 5].map((n) => recent.filter((r) => r === n).length);
  return { average, previous, count: recent.length, change: average !== null && previous !== null ? Math.round((average - previous) * 10) / 10 : null, distribution };
}

/** Until when a client can still change a rating instead of adding a new one. */
export function editableUntil(createdAt) {
  return new Date(new Date(createdAt).getTime() + FEEDBACK_WINDOW_DAYS * DAY);
}
