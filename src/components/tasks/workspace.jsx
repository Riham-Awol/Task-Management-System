"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { KanbanSquare, List, CalendarDays, GanttChart, Rows3, Users, Plus, ChevronLeft, ChevronRight, MessageSquare, GitBranch, ListTree } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AvatarStack, EmptyState } from "@/components/ui/misc";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { PriorityBadge, TaskStatusBadge } from "@/components/app/badges";
import { TaskFormDialog } from "@/components/tasks/task-form";
import { changeStatusAction } from "@/server/actions/tasks";
import { cn, fmtDate } from "@/lib/utils";

const DAY = 86400000;
const VIEWS = [
  ["board", "Kanban", KanbanSquare],
  ["list", "Table", List],
  ["calendar", "Calendar", CalendarDays],
  ["timeline", "Timeline", Rows3],
  ["gantt", "Gantt", GanttChart],
  ["team", "Team", Users],
];
const today = () => Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
const isLate = (t) => t.dueDate && new Date(t.dueDate).getTime() < today() && !["DONE", "CANCELLED"].includes(t.status.category);

export function TaskWorkspace({ tasks, statuses, orgSlug, view, opts, canCreate, projectId, showProject = true }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const setView = (v) => { const p = new URLSearchParams(sp.toString()); p.set("view", v); router.replace(`${pathname}?${p}`, { scroll: false }); };
  const base = `/o/${orgSlug}`;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border bg-white p-0.5 shadow-xs">
          {VIEWS.map(([k, label, Icon]) => (
            <button key={k} onClick={() => setView(k)} className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium", view === k ? "bg-primary text-white" : "text-slate-600 hover:bg-muted")}>
              <Icon className="size-3.5" />{label}
            </button>
          ))}
        </div>
        {canCreate && <TaskFormDialog orgSlug={orgSlug} opts={opts} defaults={{ projectId, openAfter: false }} trigger={<Button size="sm"><Plus /> New task</Button>} />}
      </div>
      {tasks.length === 0 ? (
        <EmptyState icon={ListTree} title="No tasks found" description="Adjust the filters or create a task." />
      ) : view === "list" ? <ListView tasks={tasks} base={base} showProject={showProject} />
        : view === "calendar" ? <CalendarView tasks={tasks} base={base} />
        : view === "timeline" ? <TimelineView tasks={tasks} base={base} showProject={showProject} />
        : view === "gantt" ? <GanttView tasks={tasks} base={base} />
        : view === "team" ? <TeamView tasks={tasks} base={base} showProject={showProject} />
        : <BoardView tasks={tasks} statuses={statuses} orgSlug={orgSlug} base={base} showProject={showProject} />}
    </div>
  );
}

function TaskCard({ t, base, showProject, draggable, onDragStart }) {
  return (
    <Link href={`${base}/tasks/${t.id}`} draggable={draggable} onDragStart={onDragStart} className="block rounded-lg border bg-white p-3 shadow-xs transition hover:border-indigo-200 hover:shadow-sm">
      <div className="mb-1 text-[11px] text-muted-foreground">{t.project.code}-{t.number}{showProject ? ` · ${t.project.name}` : ""}</div>
      <div className="text-sm font-medium leading-snug text-slate-900">{t.title}</div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <PriorityBadge priority={t.priority} />
          {t._count.subtasks > 0 && <span className="flex items-center gap-0.5 text-[11px] text-muted-foreground"><GitBranch className="size-3" />{t._count.subtasks}</span>}
          {t._count.comments > 0 && <span className="flex items-center gap-0.5 text-[11px] text-muted-foreground"><MessageSquare className="size-3" />{t._count.comments}</span>}
        </div>
        <AvatarStack users={t.assignees.map((a) => a.user)} size={20} max={3} />
      </div>
      {t.dueDate && <div className={cn("mt-1.5 text-[11px]", isLate(t) ? "font-medium text-red-600" : "text-muted-foreground")}>{isLate(t) ? "Overdue · " : "Due "}{fmtDate(t.dueDate)}</div>}
      {t.reviewStatus === "PENDING" && <div className="mt-1 text-[11px] font-medium text-amber-700">Awaiting review</div>}
    </Link>
  );
}

function BoardView({ tasks, statuses, orgSlug, base, showProject }) {
  const router = useRouter();
  const [local, setLocal] = useState(null);
  const [over, setOver] = useState(null);
  const list = local || tasks;
  const drop = async (statusId) => {
    setOver(null);
    const id = window.__tfDrag;
    const t = list.find((x) => x.id === id);
    if (!t || t.statusId === statusId) return;
    const st = statuses.find((s) => s.id === statusId);
    setLocal(list.map((x) => (x.id === id ? { ...x, statusId, status: st } : x)));
    const res = await changeStatusAction(orgSlug, { taskId: id, statusId });
    if (!res?.ok) { toast.error(res?.error || "Could not move task"); setLocal(null); }
    else toast.success(st.category === "DONE" ? "Task completed" : `Moved to ${st.name}`);
    router.refresh();
    setTimeout(() => setLocal(null), 500);
  };
  return (
    <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-thin">
      {statuses.map((s) => {
        const col = list.filter((t) => t.statusId === s.id);
        return (
          <div key={s.id} onDragOver={(e) => { e.preventDefault(); setOver(s.id); }} onDragLeave={() => setOver(null)} onDrop={() => drop(s.id)} className={cn("flex w-72 shrink-0 flex-col rounded-xl bg-slate-100/70 p-2", over === s.id && "ring-2 ring-primary/40")}>
            <div className="mb-2 flex items-center justify-between px-1.5">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-700"><span className="size-2 rounded-full" style={{ background: s.color }} />{s.name}</span>
              <span className="text-xs text-muted-foreground">{col.length}</span>
            </div>
            <div className="flex min-h-24 flex-col gap-2">
              {col.map((t) => <TaskCard key={t.id} t={t} base={base} showProject={showProject} draggable onDragStart={() => { window.__tfDrag = t.id; }} />)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ListView({ tasks, base, showProject }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const sortBy = (k) => { const p = new URLSearchParams(sp.toString()); p.set("sort", k); router.replace(`${pathname}?${p}`, { scroll: false }); };
  const H = ({ k, children }) => <TH><button onClick={() => sortBy(k)} className={cn("uppercase", sp.get("sort") === k && "text-primary")}>{children}</button></TH>;
  return (
    <div className="overflow-hidden rounded-lg border bg-white">
      <Table>
        <THead><TR><TH>Key</TH><H k="title">Title</H>{showProject && <TH>Project</TH>}<TH>Status</TH><H k="priority">Priority</H><TH>Assignees</TH><H k="due">Due</H><TH className="text-right">Est. h</TH><H k="updated">Updated</H></TR></THead>
        <TBody>
          {tasks.map((t) => (
            <TR key={t.id}>
              <TD className="whitespace-nowrap font-mono text-xs text-muted-foreground">{t.project.code}-{t.number}</TD>
              <TD><Link href={`${base}/tasks/${t.id}`} className="font-medium hover:text-primary">{t.title}</Link>{t.parentId && <span className="ml-1 text-xs text-muted-foreground">(subtask)</span>}</TD>
              {showProject && <TD className="text-sm">{t.project.name}</TD>}
              <TD><TaskStatusBadge status={t.status} /></TD>
              <TD><PriorityBadge priority={t.priority} /></TD>
              <TD>{t.assignees.length ? <AvatarStack users={t.assignees.map((a) => a.user)} size={22} /> : <span className="text-xs text-amber-700">Unassigned</span>}</TD>
              <TD className={cn("whitespace-nowrap text-sm", isLate(t) && "font-medium text-red-600")}>{fmtDate(t.dueDate)}</TD>
              <TD className="text-right tabular-nums text-sm">{t.estimatedHours ?? "—"}</TD>
              <TD className="whitespace-nowrap text-xs text-muted-foreground">{fmtDate(t.updatedAt)}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}

function CalendarView({ tasks, base }) {
  const now = new Date();
  const [ym, setYm] = useState([now.getUTCFullYear(), now.getUTCMonth()]);
  const first = Date.UTC(ym[0], ym[1], 1);
  const startPad = (new Date(first).getUTCDay() + 6) % 7; // Monday first
  const daysIn = new Date(Date.UTC(ym[0], ym[1] + 1, 0)).getUTCDate();
  const cells = Array.from({ length: Math.ceil((startPad + daysIn) / 7) * 7 }, (_, i) => first + (i - startPad) * DAY);
  const byDay = useMemo(() => {
    const m = {};
    for (const t of tasks) if (t.dueDate) (m[new Date(t.dueDate).toISOString().slice(0, 10)] ||= []).push(t);
    return m;
  }, [tasks]);
  const undated = tasks.filter((t) => !t.dueDate).length;
  const move = (n) => setYm(([y, m]) => { const d = new Date(Date.UTC(y, m + n, 1)); return [d.getUTCFullYear(), d.getUTCMonth()]; });
  return (
    <div className="rounded-lg border bg-white">
      <div className="flex items-center justify-between border-b px-4 py-2">
        <div className="flex items-center gap-1"><Button variant="ghost" size="icon" onClick={() => move(-1)} aria-label="Previous month"><ChevronLeft /></Button><Button variant="ghost" size="icon" onClick={() => move(1)} aria-label="Next month"><ChevronRight /></Button><span className="ml-2 text-sm font-semibold">{new Date(first).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}</span></div>
        <span className="text-xs text-muted-foreground">{undated ? `${undated} task(s) without a due date are not shown` : ""}</span>
      </div>
      <div className="grid grid-cols-7 border-b bg-slate-50 text-center text-xs font-medium text-muted-foreground">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-1.5">{d}</div>)}</div>
      <div className="grid grid-cols-7">
        {cells.map((c) => {
          const key = new Date(c).toISOString().slice(0, 10);
          const inMonth = new Date(c).getUTCMonth() === ym[1];
          const list = byDay[key] || [];
          return (
            <div key={key} className={cn("min-h-24 border-b border-r p-1", !inMonth && "bg-slate-50/60")}>
              <div className={cn("mb-1 text-right text-xs", c === today() ? "font-bold text-primary" : inMonth ? "text-slate-600" : "text-slate-300")}>{new Date(c).getUTCDate()}</div>
              <div className="space-y-0.5">
                {list.slice(0, 3).map((t) => <Link key={t.id} href={`${base}/tasks/${t.id}`} title={t.title} className={cn("block truncate rounded px-1 py-0.5 text-[11px]", isLate(t) ? "bg-red-50 text-red-700" : t.status.category === "DONE" ? "bg-emerald-50 text-emerald-700 line-through" : "bg-indigo-50 text-indigo-800")}>{t.title}</Link>)}
                {list.length > 3 && <div className="px-1 text-[11px] text-muted-foreground">+{list.length - 3} more</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TimelineView({ tasks, base, showProject }) {
  const groups = useMemo(() => {
    const g = {};
    for (const t of tasks) {
      let key = "No due date";
      if (t.dueDate) {
        const d = new Date(t.dueDate);
        const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)));
        key = monday.toISOString().slice(0, 10);
      }
      (g[key] ||= []).push(t);
    }
    return Object.entries(g).sort(([a], [b]) => (a === "No due date" ? 1 : b === "No due date" ? -1 : a.localeCompare(b)));
  }, [tasks]);
  return (
    <ol className="relative space-y-6 border-l-2 border-slate-200 pl-6">
      {groups.map(([week, list]) => (
        <li key={week}>
          <span className={cn("absolute -left-[7px] mt-1 size-3 rounded-full border-2 border-white", week !== "No due date" && new Date(week).getTime() + 7 * DAY < today() ? "bg-red-400" : "bg-primary")} />
          <h3 className="mb-2 text-sm font-semibold">{week === "No due date" ? week : `Week of ${fmtDate(week)}`} <span className="font-normal text-muted-foreground">· {list.length}</span></h3>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{list.map((t) => <TaskCard key={t.id} t={t} base={base} showProject={showProject} />)}</div>
        </li>
      ))}
    </ol>
  );
}

function GanttView({ tasks, base }) {
  const dated = tasks.filter((t) => t.dueDate).map((t) => ({ ...t, s: new Date(t.startDate || t.createdAt).getTime(), e: new Date(t.dueDate).getTime() + DAY })).map((t) => ({ ...t, s: Math.min(t.s, t.e - DAY) })).sort((a, b) => a.s - b.s);
  if (!dated.length) return <EmptyState icon={GanttChart} title="No scheduled tasks" description="Give tasks a due date (and optionally a start date) to see them on the Gantt chart." />;
  const min = Math.min(...dated.map((t) => t.s)) - DAY;
  const max = Math.max(...dated.map((t) => t.e), today() + DAY) + DAY;
  const span = max - min;
  const pos = (v) => `${((v - min) / span) * 100}%`;
  const weeks = [];
  for (let w = min; w < max; w += 7 * DAY) weeks.push(w);
  return (
    <div className="overflow-x-auto rounded-lg border bg-white">
      <div className="min-w-[900px]">
        <div className="relative ml-64 h-7 border-b text-[10px] text-muted-foreground">
          {weeks.map((w) => <span key={w} className="absolute top-1.5 -translate-x-1/2 whitespace-nowrap" style={{ left: pos(w) }}>{fmtDate(w, { year: undefined })}</span>)}
        </div>
        {dated.map((t) => (
          <div key={t.id} className="flex h-9 items-center border-b last:border-0 hover:bg-slate-50">
            <Link href={`${base}/tasks/${t.id}`} className="w-64 shrink-0 truncate px-3 text-sm hover:text-primary" title={t.title}><span className="font-mono text-[11px] text-muted-foreground">{t.project.code}-{t.number}</span> {t.title}</Link>
            <div className="relative h-full flex-1">
              {weeks.map((w) => <span key={w} className="absolute inset-y-0 border-l border-slate-100" style={{ left: pos(w) }} />)}
              <span className="absolute inset-y-0 w-px bg-red-400" style={{ left: pos(today()) }} title="Today" />
              <div title={`${fmtDate(t.s)} → ${fmtDate(t.dueDate)} · ${t.status.name}`} className={cn("absolute top-2 h-5 rounded", t.status.category === "DONE" ? "bg-emerald-500" : isLate(t) ? "bg-red-500" : "bg-[#257de0]")} style={{ left: pos(t.s), width: `max(6px, calc(${pos(t.e)} - ${pos(t.s)}))` }} />
              {t.originalDueDate && t.originalDueDate !== t.dueDate && <span title={`Original deadline ${fmtDate(t.originalDueDate)}`} className="absolute top-1.5 h-6 w-0.5 bg-slate-500" style={{ left: pos(new Date(t.originalDueDate).getTime() + DAY) }} />}
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-4 border-t px-3 py-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-[#257de0]" />Scheduled</span>
        <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-red-500" />Overdue</span>
        <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-emerald-500" />Done</span>
        <span className="flex items-center gap-1"><span className="h-3 w-0.5 bg-slate-500" />Original deadline</span>
        <span className="flex items-center gap-1"><span className="h-3 w-px bg-red-400" />Today</span>
      </div>
    </div>
  );
}

function TeamView({ tasks, base, showProject }) {
  const groups = useMemo(() => {
    const g = { __none: { name: "Unassigned", list: [] } };
    for (const t of tasks) {
      if (!t.assignees.length) g.__none.list.push(t);
      for (const a of t.assignees) (g[a.user.id] ||= { name: a.user.name, list: [] }).list.push(t);
    }
    return Object.entries(g).filter(([, v]) => v.list.length).sort(([a, x], [b, y]) => (a === "__none" ? 1 : b === "__none" ? -1 : x.name.localeCompare(y.name)));
  }, [tasks]);
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {groups.map(([id, g]) => {
        const open = g.list.filter((t) => !["DONE", "CANCELLED"].includes(t.status.category));
        return (
          <div key={id} className="rounded-xl border bg-white">
            <div className="flex items-center justify-between border-b px-3 py-2"><span className="text-sm font-semibold">{g.name}</span><span className="text-xs text-muted-foreground">{open.length} open · {open.filter(isLate).length} overdue</span></div>
            <ul className="max-h-96 divide-y overflow-y-auto scrollbar-thin">
              {g.list.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <Link href={`${base}/tasks/${t.id}`} className="min-w-0 truncate hover:text-primary">{t.title}{showProject && <span className="text-xs text-muted-foreground"> · {t.project.code}</span>}</Link>
                  <TaskStatusBadge status={t.status} />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
