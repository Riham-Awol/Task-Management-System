import { prisma } from "@/lib/db";
import { hasPerm, projectScope, taskScope } from "@/lib/context";

/** Global search across records the context may see. */
export async function globalSearch(ctx, q) {
  const term = String(q || "").trim().slice(0, 100);
  if (term.length < 2) return [];
  const c = { contains: term, mode: "insensitive" };
  const slug = ctx.org.slug;
  const scope = projectScope(ctx);
  const [projects, tasks, bugs, docs, clients, invoices, meetings] = await Promise.all([
    prisma.project.findMany({ where: { ...scope, OR: [{ name: c }, { code: c }, { description: c }] }, take: 6 }),
    prisma.task.findMany({ where: taskScope(ctx, { OR: [{ title: c }, { description: c }] }), include: { project: { select: { code: true } } }, take: 8 }),
    prisma.bug.findMany({ where: { orgId: ctx.orgId, project: scope, OR: [{ title: c }, { description: c }] }, include: { project: { select: { code: true } } }, take: 5 }),
    prisma.attachment.findMany({ where: { orgId: ctx.orgId, category: "DOCUMENT", project: scope, OR: [{ filename: c }, { description: c }] }, take: 5 }),
    hasPerm(ctx, "client.manage") || hasPerm(ctx, "finance.view") ? prisma.client.findMany({ where: { orgId: ctx.orgId, OR: [{ name: c }, { companyName: c }, { email: c }] }, take: 5 }) : [],
    hasPerm(ctx, "finance.view") ? prisma.invoice.findMany({ where: { orgId: ctx.orgId, OR: [{ number: c }, { client: { name: c } }] }, include: { client: true }, take: 5 }) : [],
    prisma.meeting.findMany({ where: { orgId: ctx.orgId, OR: [{ title: c }, { notes: c }] }, take: 4 }),
  ]);
  return [
    ...projects.map((p) => ({ type: "Project", title: `${p.code} · ${p.name}`, href: `/o/${slug}/projects/${p.id}` })),
    ...tasks.map((t) => ({ type: "Task", title: `${t.project.code}-${t.number} · ${t.title}`, href: `/o/${slug}/tasks/${t.id}` })),
    ...bugs.map((b) => ({ type: "Bug", title: `${b.project.code} #${b.number} · ${b.title}`, href: `/o/${slug}/qa/bugs/${b.id}` })),
    ...docs.map((d) => ({ type: "Document", title: d.filename, href: `/o/${slug}/projects/${d.projectId}/documents` })),
    ...clients.map((cl) => ({ type: "Client", title: cl.name, href: `/o/${slug}/clients/${cl.id}` })),
    ...invoices.map((i) => ({ type: "Invoice", title: `${i.number} · ${i.client.name}`, href: `/o/${slug}/finance/invoices/${i.id}` })),
    ...meetings.map((m) => ({ type: "Meeting", title: m.title, href: `/o/${slug}/communication/meetings/${m.id}` })),
  ];
}
