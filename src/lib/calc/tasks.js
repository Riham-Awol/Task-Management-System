const DAY = 86400000;

export function startOfDayUTC(d) {
  const x = new Date(d);
  return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
}

export function isClosedCategory(category) {
  return category === "DONE" || category === "CANCELLED";
}

/** A task is overdue once its whole due day has passed and it is not done/cancelled. */
export function isOverdue({ dueDate, category }, now = new Date()) {
  if (!dueDate || isClosedCategory(category)) return false;
  return startOfDayUTC(now) > startOfDayUTC(dueDate);
}

export function daysOverdue({ dueDate, category }, now = new Date()) {
  if (!isOverdue({ dueDate, category }, now)) return 0;
  return Math.round((startOfDayUTC(now) - startOfDayUTC(dueDate)) / DAY);
}

export function daysUntil(date, now = new Date()) {
  if (!date) return null;
  return Math.round((startOfDayUTC(date) - startOfDayUTC(now)) / DAY);
}

/** Was a completed task completed on or before its (current, possibly revised) due day? */
export function completedOnTime({ completedAt, dueDate }) {
  if (!completedAt) return null;
  if (!dueDate) return true;
  return startOfDayUTC(completedAt) <= startOfDayUTC(dueDate);
}

/** Percent of non-cancelled tasks that are done. */
export function taskProgress(tasks) {
  const relevant = tasks.filter((t) => t.category !== "CANCELLED");
  if (relevant.length === 0) return 0;
  const done = relevant.filter((t) => t.category === "DONE").length;
  return Math.round((done / relevant.length) * 100);
}

/** Milestone progress: automatic from related tasks, or the manual value. */
export function milestoneProgress({ progressMode, manualProgress, approvalStatus, tasks = [] }) {
  if (approvalStatus === "APPROVED") return 100;
  if (progressMode === "MANUAL") return Math.max(0, Math.min(100, manualProgress || 0));
  return taskProgress(tasks);
}

/** Next occurrence date for a recurring task. */
export function nextOccurrence(date, recurrence) {
  if (!recurrence || !date) return null;
  const interval = Math.max(1, Number(recurrence.interval) || 1);
  const d = new Date(date);
  if (recurrence.frequency === "DAILY") d.setUTCDate(d.getUTCDate() + interval);
  else if (recurrence.frequency === "WEEKLY") d.setUTCDate(d.getUTCDate() + 7 * interval);
  else if (recurrence.frequency === "MONTHLY") d.setUTCMonth(d.getUTCMonth() + interval);
  else return null;
  if (recurrence.until && d > new Date(recurrence.until)) return null;
  return d;
}

/** Extract @mentions (by email-local-part / handle) from a comment body. */
export function extractMentionHandles(body) {
  const set = new Set();
  const re = /(^|[\s(])@([a-zA-Z0-9._-]{2,64})/g;
  let m;
  while ((m = re.exec(body || ""))) set.add(m[2].toLowerCase().replace(/[.]+$/, ""));
  return [...set];
}

/** Detects whether adding dependency task→dependsOn would create a cycle. edges: [{taskId, dependsOnId}] */
export function createsCycle(edges, taskId, dependsOnId) {
  if (taskId === dependsOnId) return true;
  const graph = new Map();
  for (const e of edges) {
    if (!graph.has(e.taskId)) graph.set(e.taskId, []);
    graph.get(e.taskId).push(e.dependsOnId);
  }
  // cycle iff taskId is reachable from dependsOnId
  const stack = [dependsOnId];
  const seen = new Set();
  while (stack.length) {
    const cur = stack.pop();
    if (cur === taskId) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const n of graph.get(cur) || []) stack.push(n);
  }
  return false;
}
