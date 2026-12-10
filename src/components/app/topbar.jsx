"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Bell, Check, LogOut, User, Building2, Plus, Timer, Square, Shield } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Dropdown, DropdownTrigger, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator } from "@/components/ui/dropdown";
import { Avatar } from "@/components/ui/misc";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { MobileMenuButton } from "./shell";
import { relTime, cn } from "@/lib/utils";
import { logoutAction } from "@/server/actions/auth";
import { markNotificationsReadAction } from "@/server/actions/org";
import { stopTimerAction } from "@/server/actions/tasks";
import { useAction } from "./use-action";

/** Notification bell and account menu on their own, for headers that bring their own layout. */
export function TopbarControls({ org, user, orgs, unread, basePath }) {
  return (
    <div className="flex shrink-0 items-center gap-1.5 rounded-full bg-white p-1 pr-2 shadow-lg shadow-black/20">
      <Notifications org={org} unread={unread} />
      <UserMenu org={org} user={user} orgs={orgs} basePath={basePath} />
    </div>
  );
}

export function Topbar({ org, user, orgs, unread, timer, basePath = `/o/${org.slug}`, isClient = false }) {
  return (
    <header className="sticky top-0 z-30 px-3 pt-3 sm:px-4 lg:px-5">
      <div className="flex h-16 items-center gap-3 rounded-3xl bg-white/95 px-4 shadow-[0_1px_3px_rgba(23,43,69,0.06)] backdrop-blur sm:px-5">
      {!isClient && <MobileMenuButton />}
      {!isClient && <GlobalSearch org={org} />}
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {timer && <RunningTimer org={org} timer={timer} />}
        <Notifications org={org} unread={unread} />
        <UserMenu org={org} user={user} orgs={orgs} basePath={basePath} />
      </div>
      </div>
    </header>
  );
}

function RunningTimer({ org, timer }) {
  const [now, setNow] = useState(Date.now());
  const { run, pending } = useAction();
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const secs = Math.max(0, Math.floor((now - new Date(timer.startedAt).getTime()) / 1000));
  const hms = [Math.floor(secs / 3600), Math.floor((secs % 3600) / 60), secs % 60].map((n) => String(n).padStart(2, "0")).join(":");
  return (
    <div className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 py-1 pl-3 pr-1 text-xs text-emerald-800 sm:flex">
      <Timer className="size-3.5" />
      <Link href={`/o/${org.slug}/tasks/${timer.taskId}`} className="max-w-40 truncate font-medium hover:underline">{timer.task?.title}</Link>
      <span className="font-mono tabular-nums">{hms}</span>
      <button disabled={pending} onClick={() => run(stopTimerAction, org.slug, {}, { success: "Timer stopped and time logged" })} className="grid size-6 place-items-center rounded-full bg-emerald-600 text-white hover:bg-emerald-700" aria-label="Stop timer"><Square className="size-3" /></button>
    </div>
  );
}

function GlobalSearch({ org }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const timer = useRef();
  useEffect(() => {
    const onKey = (e) => { if ((e.metaKey || e.ctrlKey) && e.key === "k") { e.preventDefault(); setOpen(true); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    clearTimeout(timer.current);
    if (q.trim().length < 2) { setResults([]); return; }
    setLoading(true);
    timer.current = setTimeout(async () => {
      const r = await fetch(`/api/search?org=${encodeURIComponent(org.slug)}&q=${encodeURIComponent(q)}`);
      setResults(r.ok ? await r.json() : []);
      setLoading(false);
    }, 200);
  }, [q, org.slug]);
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex h-10 w-full min-w-0 max-w-md items-center gap-2 rounded-full border border-primary/25 bg-white px-4 text-sm text-muted-foreground transition hover:border-primary/50">
        <Search className="size-4" />
        <span className="truncate">Search projects, tasks, clients…</span>
        <kbd className="ml-auto hidden rounded-full bg-primary px-2 py-0.5 text-[10px] font-medium text-white sm:inline">Ctrl K</kbd>
      </button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQ(""); }}>
        <DialogContent title="Search" className="max-w-xl">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type at least 2 characters…" className="h-10 w-full rounded-md border px-3 text-sm outline-none focus:ring-2 focus:ring-primary/30" />
          <div className="mt-3 max-h-80 space-y-0.5 overflow-y-auto">
            {loading && <p className="px-2 py-3 text-sm text-muted-foreground">Searching…</p>}
            {!loading && q.length >= 2 && results.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">No results for “{q}”.</p>}
            {results.map((r, i) => (
              <button key={i} onClick={() => { setOpen(false); router.push(r.href); }} className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-muted">
                <span className="w-20 shrink-0 text-xs font-medium text-muted-foreground">{r.type}</span>
                <span className="truncate">{r.title}</span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Notifications({ org, unread: initialUnread }) {
  const [items, setItems] = useState(null);
  const [unread, setUnread] = useState(initialUnread);
  const { run } = useAction();
  useEffect(() => setUnread(initialUnread), [initialUnread]);
  const load = async () => {
    const r = await fetch(`/api/notifications?org=${encodeURIComponent(org.slug)}`);
    if (r.ok) { const j = await r.json(); setItems(j.items); setUnread(j.unread); }
  };
  useEffect(() => {
    const t = setInterval(async () => {
      const r = await fetch(`/api/notifications?org=${encodeURIComponent(org.slug)}&countOnly=1`);
      if (r.ok) setUnread((await r.json()).unread);
    }, 60000);
    return () => clearInterval(t);
  }, [org.slug]);
  return (
    <Popover onOpenChange={(o) => o && load()}>
      <PopoverTrigger asChild>
        <button className="relative grid size-10 place-items-center rounded-full border border-primary/20 text-primary hover:bg-primary/5" aria-label="Notifications">
          <Bell className="size-5" />
          {unread > 0 && <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{unread > 99 ? "99+" : unread}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[22rem] p-0">
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <span className="text-sm font-semibold">Notifications</span>
          <button className="flex items-center gap-1 text-xs text-primary hover:underline" onClick={async () => { await run(markNotificationsReadAction, org.slug, [], { refresh: false }); setUnread(0); load(); }}><Check className="size-3" /> Mark all read</button>
        </div>
        <div className="max-h-96 overflow-y-auto">
          {items === null && <p className="p-4 text-sm text-muted-foreground">Loading…</p>}
          {items?.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">You&apos;re all caught up.</p>}
          {items?.map((n) => (
            <Link key={n.id} href={n.link || "#"} onClick={() => !n.readAt && run(markNotificationsReadAction, org.slug, [n.id], { refresh: false })} className={cn("block border-b px-4 py-3 hover:bg-muted/60", !n.readAt && "bg-indigo-50/50")}>
              <div className="flex items-start gap-2">
                {!n.readAt && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{n.title}</p>
                  {n.body && <p className="line-clamp-2 text-xs text-muted-foreground">{n.body}</p>}
                  <p className="mt-0.5 text-[11px] text-slate-400">{relTime(n.createdAt)}</p>
                </div>
              </div>
            </Link>
          ))}
        </div>
        <Link href={`${org.isClientView ? `/portal/${org.slug}` : `/o/${org.slug}`}/notifications`} className="block px-4 py-2 text-center text-xs font-medium text-primary hover:bg-muted">View all &amp; preferences</Link>
      </PopoverContent>
    </Popover>
  );
}

function UserMenu({ org, user, orgs, basePath }) {
  return (
    <Dropdown>
      <DropdownTrigger asChild>
        <button className="flex items-center gap-2.5 rounded-full p-0.5 pr-2 hover:bg-muted" aria-label="User menu">
          <Avatar name={user.name} color={user.avatarColor} size={36} />
          <span className="hidden min-w-0 text-left md:block">
            <span className="block max-w-40 truncate text-sm font-semibold text-navy">{user.name}</span>
            <span className="block max-w-40 truncate text-xs text-muted-foreground">{user.email}</span>
          </span>
        </button>
      </DropdownTrigger>
      <DropdownContent className="w-64">
        <div className="px-2.5 py-2">
          <p className="truncate text-sm font-semibold">{user.name}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
        <DropdownSeparator />
        <DropdownLabel>Organizations</DropdownLabel>
        {orgs.map((o) => (
          <DropdownItem key={o.slug} asChild>
            <Link href={o.isClient ? `/portal/${o.slug}` : `/o/${o.slug}/dashboard`}>
              <Building2 />
              <span className="truncate">{o.name}</span>
              {o.slug === org.slug && <Check className="ml-auto !text-primary" />}
            </Link>
          </DropdownItem>
        ))}
        <DropdownItem asChild><Link href="/orgs?new=1"><Plus /> New organization</Link></DropdownItem>
        <DropdownSeparator />
        <DropdownItem asChild><Link href="/account"><User /> Profile &amp; security</Link></DropdownItem>
        {user.isSuperAdmin && <DropdownItem asChild><Link href="/admin"><Shield /> Platform admin</Link></DropdownItem>}
        <DropdownItem onSelect={() => logoutAction()}><LogOut /> Sign out</DropdownItem>
      </DropdownContent>
    </Dropdown>
  );
}
