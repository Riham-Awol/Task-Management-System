/**
 * Saved task views store only the task-filter parameters below, so a view can never carry
 * arbitrary data into a URL. Values are length-capped; unknown keys are dropped.
 */
export const VIEW_KEYS = ["view", "scope", "project", "assignee", "status", "priority", "due", "milestone", "department", "label", "subtasks", "q", "sort"];

export function cleanViewQuery(input) {
  const src = new URLSearchParams(typeof input === "string" ? input.replace(/^\?/, "") : input || "");
  const out = new URLSearchParams();
  for (const k of VIEW_KEYS) {
    const v = src.get(k);
    if (v && v.trim()) out.set(k, v.trim().slice(0, 120));
  }
  return out.toString();
}

/** True when the current search params select exactly this view's filters. */
export function sameView(query, current) {
  return cleanViewQuery(query) === cleanViewQuery(current);
}
