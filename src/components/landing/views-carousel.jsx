"use client";
import { useEffect, useRef, useState } from "react";
import { KanbanSquare, LayoutList, CalendarDays, Rows3, GanttChart, Users, Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

/*
 * Rotating 3D carousel of the six task views, filled with SAMPLE data.
 * - Spins on its own until the visitor interacts.
 * - Clicking a chip or a card turns that card to the front and stops.
 * - Play / pause toggles the spin. Reduced-motion visitors start paused.
 */
const VIEWS = [
  { key: "board", name: "Board", icon: KanbanSquare },
  { key: "list", name: "List", icon: LayoutList },
  { key: "calendar", name: "Calendar", icon: CalendarDays },
  { key: "timeline", name: "Timeline", icon: Rows3 },
  { key: "gantt", name: "Gantt", icon: GanttChart },
  { key: "team", name: "Team", icon: Users },
];
const STEP = 360 / VIEWS.length;
const RADIUS = 300;
const SPEED = 9; // degrees per second

export function ViewsCarousel() {
  const ring = useRef(null);
  const angle = useRef(0);
  const [playing, setPlaying] = useState(true);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
  }, []);

  // Auto-rotate with requestAnimationFrame while playing.
  useEffect(() => {
    if (!playing) return;
    const el = ring.current;
    el.style.transition = "none";
    let last = performance.now();
    let raf;
    const tick = (now) => {
      angle.current -= ((now - last) / 1000) * SPEED;
      last = now;
      el.style.transform = `translateZ(-${RADIUS}px) rotateY(${angle.current}deg)`;
      const front = ((Math.round(-angle.current / STEP) % VIEWS.length) + VIEWS.length) % VIEWS.length;
      setActive((a) => (a === front ? a : front));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const show = (i) => {
    setPlaying(false);
    setActive(i);
    // Turn the shortest way to card i.
    const target = -i * STEP;
    let delta = (target - angle.current) % 360;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    angle.current += delta;
    const el = ring.current;
    el.style.transition = "transform 900ms cubic-bezier(.2,.8,.2,1)";
    el.style.transform = `translateZ(-${RADIUS}px) rotateY(${angle.current}deg)`;
  };

  return (
    <div>
      <div className="relative mx-auto mt-10 h-[360px] max-w-5xl [perspective:1400px] sm:h-[400px]">
        <div className="absolute inset-0 origin-center scale-[0.72] [transform-style:preserve-3d] [transform:rotateX(-8deg)] sm:scale-100">
          <div ref={ring} className="absolute left-1/2 top-1/2 -ml-[150px] -mt-[135px] h-[270px] w-[300px] [transform-style:preserve-3d]" style={{ transform: `translateZ(-${RADIUS}px) rotateY(0deg)` }}>
            {VIEWS.map((v, i) => (
              <button
                key={v.key}
                type="button"
                onClick={() => show(i)}
                aria-label={`Show the ${v.name} view`}
                className={cn("absolute inset-0 cursor-pointer text-left transition-opacity duration-500 [backface-visibility:hidden]", active === i ? "opacity-100" : "opacity-80 hover:opacity-100")}
                style={{ transform: `rotateY(${i * STEP}deg) translateZ(${RADIUS}px)` }}
              >
                <ViewCard view={v} front={active === i} />
              </button>
            ))}
          </div>
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-2 mx-auto h-10 w-2/3 rounded-[100%] bg-navy/15 blur-2xl" aria-hidden />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2" role="tablist" aria-label="Task views">
        {VIEWS.map((v, i) => (
          <button
            key={v.key}
            type="button"
            role="tab"
            aria-selected={active === i}
            onClick={() => show(i)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium shadow-xs transition",
              active === i ? "border-primary bg-primary text-white shadow-[0_8px_20px_-8px_rgba(118,36,63,0.7)]" : "bg-white text-navy hover:border-primary/40 hover:bg-primary/5",
            )}
          >
            <v.icon className={cn("size-4", active === i ? "text-white" : "text-primary")} />{v.name}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          className="ml-1 inline-flex size-9 items-center justify-center rounded-full border bg-white text-navy shadow-xs transition hover:border-primary/40 hover:text-primary"
          aria-label={playing ? "Pause rotation" : "Play rotation"}
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </button>
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground">Sample data for illustration. Click a view to bring it to the front.</p>
    </div>
  );
}

/* ─── Cards ──────────────────────────────────────────────────────── */

function ViewCard({ view, front }) {
  const Icon = view.icon;
  return (
    <div className={cn("flex h-full flex-col rounded-3xl border bg-white p-4 shadow-[0_30px_60px_-30px_rgba(23,43,69,0.55)] transition-shadow", front ? "border-primary/30 ring-4 ring-primary/10" : "border-border/60")}>
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
        <span className="grid size-7 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="size-4" /></span>
        {view.name}
        <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">Website redesign</span>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden text-[11px] text-navy">
        {view.key === "board" && <BoardSample />}
        {view.key === "list" && <ListSample />}
        {view.key === "calendar" && <CalendarSample />}
        {view.key === "timeline" && <TimelineSample />}
        {view.key === "gantt" && <GanttSample />}
        {view.key === "team" && <TeamSample />}
      </div>
    </div>
  );
}

const Who = ({ n, c = "#76243f" }) => <span className="grid size-5 shrink-0 place-items-center rounded-full text-[8px] font-bold text-white" style={{ background: c }}>{n}</span>;

function BoardSample() {
  const cols = [
    ["To do", [["Hero copy", "SA"], ["SEO audit", "MK"]]],
    ["Doing", [["Pricing page", "AB", true], ["Contact form", "LY"]]],
    ["Done", [["Wireframes", "SA"], ["Style guide", "MK"]]],
  ];
  return (
    <div className="grid h-full grid-cols-3 gap-1.5">
      {cols.map(([name, cards]) => (
        <div key={name} className="rounded-xl bg-muted/80 p-1.5">
          <div className="mb-1 px-0.5 text-[10px] font-semibold text-navy/60">{name} · {cards.length}</div>
          <div className="space-y-1.5">
            {cards.map(([t, w, hot]) => (
              <div key={t} className={cn("rounded-lg p-1.5 shadow-xs", hot ? "bg-primary text-white" : "bg-white")}>
                <div className="truncate font-semibold leading-tight">{t}</div>
                <div className="mt-1 flex items-center justify-between"><span className={cn("text-[9px]", hot ? "text-white/70" : "text-muted-foreground")}>{name === "Done" ? "✓ Done" : "Due Fri"}</span><Who n={w} c={hot ? "#172b45" : "#76243f"} /></div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function ListSample() {
  const rows = [
    ["Pricing page", "In progress", "May 16", "AB", "bg-[#fff4dc] text-[#8a5a00]"],
    ["Contact form", "In progress", "May 17", "LY", "bg-[#fff4dc] text-[#8a5a00]"],
    ["Hero copy", "To do", "May 20", "SA", "bg-muted text-navy/70"],
    ["SEO audit", "To do", "May 22", "MK", "bg-muted text-navy/70"],
    ["Wireframes", "Done", "May 9", "SA", "bg-[#e3f6e7] text-[#0b7a24]"],
  ];
  return (
    <div className="divide-y rounded-xl border">
      {rows.map(([t, s, d, w, cls]) => (
        <div key={t} className="flex items-center gap-2 px-2 py-1.5">
          <span className="flex-1 truncate font-medium">{t}</span>
          <span className={cn("rounded-full px-1.5 py-0.5 text-[9px] font-medium", cls)}>{s}</span>
          <span className="w-10 text-right text-[10px] text-muted-foreground">{d}</span>
          <Who n={w} />
        </div>
      ))}
    </div>
  );
}

function CalendarSample() {
  const events = { 2: ["Kickoff", "bg-navy"], 8: ["Design review", "bg-primary"], 11: ["Client demo", "bg-[#0aac23]"], 17: ["Sprint review", "bg-primary"], 23: ["Launch", "bg-navy"] };
  return (
    <div>
      <div className="mb-1 flex justify-between px-0.5 text-[10px] font-semibold text-navy/60"><span>May</span><span>Mon – Sun</span></div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: 28 }).map((_, i) => (
          <div key={i} className={cn("relative h-[30px] rounded-md p-0.5", events[i] ? "bg-primary/5 ring-1 ring-primary/20" : "bg-muted/70")}>
            <span className="text-[8px] text-muted-foreground">{i + 1}</span>
            {events[i] && <span className={cn("absolute inset-x-0.5 bottom-0.5 truncate rounded px-0.5 text-[7px] font-semibold leading-tight text-white", events[i][1])}>{events[i][0]}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function TimelineSample() {
  const rows = [["Discovery", 0, 22, "bg-navy"], ["Design", 15, 30, "bg-primary"], ["Build", 38, 42, "bg-[#a33a5e]"], ["QA & fixes", 70, 20, "bg-navy/70"], ["Launch", 88, 10, "bg-[#0aac23]"]];
  return (
    <div>
      <div className="mb-1.5 ml-16 flex justify-between text-[9px] text-muted-foreground"><span>Apr</span><span>May</span><span>Jun</span></div>
      <div className="space-y-2">
        {rows.map(([n, l, w, c]) => (
          <div key={n} className="flex items-center gap-2">
            <span className="w-14 shrink-0 truncate text-[10px] font-medium">{n}</span>
            <div className="relative h-4 flex-1 rounded-full bg-muted/70"><div className={cn("absolute h-4 rounded-full", c)} style={{ left: `${l}%`, width: `${w}%` }} /></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function GanttSample() {
  const rows = [["Wireframes", 0, 25, 100], ["Style guide", 15, 25, 100], ["Pricing page", 35, 30, 60], ["Contact form", 45, 25, 40], ["SEO audit", 65, 20, 0], ["Go live", 88, 8, 0]];
  return (
    <div className="space-y-1.5">
      {rows.map(([n, l, w, p]) => (
        <div key={n} className="flex items-center gap-2">
          <span className="w-16 shrink-0 truncate text-[10px] font-medium">{n}</span>
          <div className="relative h-3.5 flex-1 border-l border-dashed border-border">
            <div className="absolute h-3.5 overflow-hidden rounded bg-[#e9c6d2]" style={{ left: `${l}%`, width: `${w}%` }}>
              <div className="h-full bg-primary" style={{ width: `${p}%` }} />
            </div>
          </div>
        </div>
      ))}
      <div className="flex gap-3 pt-1 text-[9px] text-muted-foreground"><span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-primary" />Done</span><span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-[#e9c6d2]" />Remaining</span></div>
    </div>
  );
}

function TeamSample() {
  const people = [["Sara A.", "SA", 32, "#76243f"], ["Abel B.", "AB", 38, "#172b45"], ["Liya Y.", "LY", 24, "#a33a5e"], ["Mika K.", "MK", 18, "#2b4466"]];
  return (
    <div className="space-y-2.5">
      {people.map(([n, i, h, c]) => (
        <div key={n} className="flex items-center gap-2">
          <Who n={i} c={c} />
          <span className="w-12 shrink-0 truncate text-[10px] font-medium">{n}</span>
          <div className="h-2.5 flex-1 rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${(h / 40) * 100}%`, background: c }} /></div>
          <span className="w-12 text-right text-[10px] tabular-nums text-muted-foreground">{h}h / 40h</span>
        </div>
      ))}
      <p className="pt-1 text-[9px] text-muted-foreground">Open-task hours this week against capacity.</p>
    </div>
  );
}
