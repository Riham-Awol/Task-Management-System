/**
 * Time-off arithmetic. Entries are { userId|null, startDate, endDate } with whole, inclusive
 * UTC days; userId null means an organization-wide holiday that applies to everyone.
 * Only Monday–Friday count as working days.
 */
const DAY = 86400000;

export function toDay(d) {
  const x = new Date(d);
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()));
}

export const isWeekday = (d) => {
  const w = new Date(d).getUTCDay();
  return w !== 0 && w !== 6;
};

export function eachDay(from, to) {
  const out = [];
  for (let t = toDay(from).getTime(); t <= toDay(to).getTime(); t += DAY) out.push(new Date(t));
  return out;
}

export function workdaysBetween(from, to) {
  return eachDay(from, to).filter(isWeekday).length;
}

const applies = (e, userId) => e.userId === null || e.userId === undefined || e.userId === userId;

export function overlaps(e, from, to) {
  return toDay(e.startDate) <= toDay(to) && toDay(e.endDate) >= toDay(from);
}

/** The entry that makes `userId` away on `date`, preferring their own over a holiday; null if available. */
export function awayOn(entries, userId, date) {
  const day = toDay(date);
  const hits = entries.filter((e) => applies(e, userId) && toDay(e.startDate) <= day && toDay(e.endDate) >= day);
  return hits.find((e) => e.userId) || hits[0] || null;
}

/** Working days in [from, to] that `userId` is away (own time off or holidays), each day counted once. */
export function daysOffInRange(entries, userId, from, to) {
  const mine = entries.filter((e) => applies(e, userId) && overlaps(e, from, to));
  if (!mine.length) return 0;
  return eachDay(from, to).filter((d) => isWeekday(d) && mine.some((e) => toDay(e.startDate) <= d && toDay(e.endDate) >= d)).length;
}

/** Weekly capacity scaled to the working days actually available in the range. */
export function availableCapacity(weeklyHours, entries, userId, from, to) {
  const workdays = workdaysBetween(from, to);
  if (!weeklyHours || !workdays) return 0;
  const free = workdays - daysOffInRange(entries, userId, from, to);
  return Math.round(((weeklyHours / 5) * free) * 10) / 10;
}

/** Monday 00:00 UTC of the week containing `d`. */
export function weekStart(d = new Date()) {
  const day = toDay(d);
  return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY);
}

export const addDays = (d, n) => new Date(toDay(d).getTime() + n * DAY);
