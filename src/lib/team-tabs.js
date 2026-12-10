export function teamTabs(slug) {
  return [{ href: `/o/${slug}/team`, label: "Workload" }, { href: `/o/${slug}/team/availability`, label: "Availability" }];
}
