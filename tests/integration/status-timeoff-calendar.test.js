import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, makeOrg, addMember, projectInput, taskInput, prisma, day } from "./helpers";
import { createProject } from "@/server/projects";
import { createTask } from "@/server/tasks";
import { portalProject } from "@/server/portal";
import { saveStatusUpdate, listStatusUpdates, deleteStatusUpdate } from "@/server/status-updates";
import { saveTimeOff, listTimeOff, deleteTimeOff, openTasksDueBetween } from "@/server/time-off";
import { rotateFeed, revokeFeed, contextForToken, feedEvents, renderFeed } from "@/server/calendar-feed";

let A, B, pm, dev, viewer, c, client, proj;
const iso = (d) => d.toISOString().slice(0, 10);
const tokenOf = (url) => url.match(/\/api\/calendar\/([A-Za-z0-9_-]+)\.ics$/)[1];

beforeAll(async () => {
  await resetDb();
  A = await makeOrg("StatusCo");
  B = await makeOrg("Elsewhere");
  pm = await addMember(A.org, "PROJECT_MANAGER");
  dev = await addMember(A.org, "DEVELOPER");
  viewer = await addMember(A.org, "VIEWER");
  client = await prisma.client.create({ data: { orgId: A.org.id, name: "Client Co", currency: "USD" } });
  c = await addMember(A.org, "CLIENT", { clientId: client.id });
  proj = await createProject(A.ownerCtx, projectInput({ name: "Portal project", clientId: client.id, clientPortalEnabled: true, managerId: pm.user.id, memberIds: [dev.user.id] }));
});

describe("project status updates", () => {
  it("only project leads can post; members are notified, the author is not", async () => {
    await expect(saveStatusUpdate(dev.ctx, { projectId: proj.id, state: "ON_TRACK", summary: "dev tries" })).rejects.toThrow(/permission|forbidden/i);
    await expect(saveStatusUpdate(B.ownerCtx, { projectId: proj.id, state: "ON_TRACK", summary: "other tenant" })).rejects.toThrow(/not found/i);
    await expect(saveStatusUpdate(c.ctx, { projectId: proj.id, state: "ON_TRACK", summary: "client" })).rejects.toThrow();
    await saveStatusUpdate(pm.ctx, { projectId: proj.id, state: "AT_RISK", summary: "Shared summary", blockers: "Vendor", sharedWithClient: true });
    await saveStatusUpdate(pm.ctx, { projectId: proj.id, state: "ON_TRACK", summary: "Internal margin note", sharedWithClient: false });
    const updateNote = { type: "PROJECT", title: { startsWith: "Portal project: " } };
    expect(await prisma.notification.count({ where: { userId: dev.user.id, ...updateNote } })).toBe(2);
    expect(await prisma.notification.count({ where: { userId: pm.user.id, ...updateNote } })).toBe(0);
    // client portal users hear only about the shared one
    expect(await prisma.notification.count({ where: { userId: c.user.id, title: { startsWith: "Project update:" } } })).toBe(1);
  });

  it("clients see only shared updates, through the portal and the list function", async () => {
    const portal = await portalProject(c.ctx, proj.id);
    expect(portal.updates.map((u) => u.summary)).toEqual(["Shared summary"]);
    const list = await listStatusUpdates(c.ctx, proj.id);
    expect(list.map((u) => u.summary)).toEqual(["Shared summary"]);
    expect((await listStatusUpdates(dev.ctx, proj.id)).length).toBe(2);
  });

  it("members cannot delete; leads can, and it is audited", async () => {
    const [latest] = await listStatusUpdates(pm.ctx, proj.id);
    await expect(deleteStatusUpdate(dev.ctx, latest.id)).rejects.toThrow(/permission|forbidden/i);
    await expect(deleteStatusUpdate(B.ownerCtx, latest.id)).rejects.toThrow(/not found/i);
    await deleteStatusUpdate(pm.ctx, latest.id);
    expect(await prisma.auditLog.count({ where: { orgId: A.org.id, action: "status_update.delete" } })).toBe(1);
  });
});

describe("time off", () => {
  let entry;
  it("people record their own time off but not other people's or holidays", async () => {
    entry = await saveTimeOff(dev.ctx, { kind: "SICK", startDate: day(3), endDate: day(4), note: "doctor" });
    expect(entry.userId).toBe(dev.user.id);
    await expect(saveTimeOff(dev.ctx, { userId: viewer.user.id, kind: "VACATION", startDate: day(1), endDate: day(1) })).rejects.toThrow(/permission|forbidden/i);
    await expect(saveTimeOff(dev.ctx, { kind: "HOLIDAY", startDate: day(1), endDate: day(1), note: "x" })).rejects.toThrow(/managers/i);
    await expect(saveTimeOff(dev.ctx, { kind: "VACATION", startDate: day(5), endDate: day(4) })).rejects.toThrow(/end date/i);
    await expect(saveTimeOff(c.ctx, { kind: "VACATION", startDate: day(1), endDate: day(1) })).rejects.toThrow();
    const hol = await saveTimeOff(A.ownerCtx, { kind: "HOLIDAY", startDate: day(10), endDate: day(10), note: "Founders day" });
    expect(hol.userId).toBeNull();
  });

  it("colleagues see that someone is away but not why; managers and the person see the reason", async () => {
    const seenByViewer = (await listTimeOff(viewer.ctx, { from: day(0), to: day(30) })).find((e) => e.id === entry.id);
    expect(seenByViewer.kind).toBe("AWAY");
    expect(seenByViewer.note).toBeNull();
    const seenByOwner = (await listTimeOff(A.ownerCtx, { from: day(0), to: day(30) })).find((e) => e.id === entry.id);
    expect(seenByOwner.kind).toBe("SICK");
    expect(seenByOwner.note).toBe("doctor");
    const seenBySelf = (await listTimeOff(dev.ctx, { from: day(0), to: day(30) })).find((e) => e.id === entry.id);
    expect(seenBySelf.kind).toBe("SICK");
    await expect(listTimeOff(c.ctx, {})).rejects.toThrow();
    expect(await listTimeOff(B.ownerCtx, { from: day(0), to: day(30) })).toEqual([]);
    const audit = await prisma.auditLog.findFirst({ where: { orgId: A.org.id, action: "time_off.create", entityId: entry.id } });
    expect(audit.summary).not.toMatch(/sick|doctor/i);
  });

  it("only the person or a people manager can remove an entry", async () => {
    await expect(deleteTimeOff(viewer.ctx, entry.id)).rejects.toThrow(/permission|forbidden/i);
    await expect(deleteTimeOff(B.ownerCtx, entry.id)).rejects.toThrow(/not found/i);
    await deleteTimeOff(dev.ctx, entry.id);
    expect(await prisma.timeOff.count({ where: { id: entry.id } })).toBe(0);
  });

  it("finds open tasks due during the time off", async () => {
    await createTask(pm.ctx, taskInput(proj.id, { title: "Due midway", assigneeIds: [dev.user.id], dueDate: day(6) }));
    await createTask(pm.ctx, taskInput(proj.id, { title: "Due after", assigneeIds: [dev.user.id], dueDate: day(9) }));
    const due = await openTasksDueBetween(dev.ctx, dev.user.id, day(5), day(7));
    expect(due.map((t) => t.title)).toEqual(["Due midway"]);
  });
});

describe("calendar feed", () => {
  it("serves the member's events by token and stops when replaced or turned off", async () => {
    await saveTimeOff(dev.ctx, { kind: "VACATION", startDate: day(20), endDate: day(22), note: "private trip note" });
    const { url } = await rotateFeed(dev.ctx);
    const t1 = tokenOf(url);
    const ctx = await contextForToken(t1);
    expect(ctx.userId).toBe(dev.user.id);
    const events = await feedEvents(ctx);
    const summaries = events.map((e) => e.summary);
    expect(summaries.some((s) => s.includes("Due midway"))).toBe(true);
    expect(summaries).toContain("Time off: Vacation");
    expect(summaries).toContain("Holiday: Founders day");
    const ics = await renderFeed(ctx);
    expect(ics).not.toContain("private trip note");
    expect(await prisma.calendarFeed.count({ where: { tokenHash: t1 } })).toBe(0); // only the hash is stored

    const { url: url2 } = await rotateFeed(dev.ctx);
    expect(await contextForToken(t1)).toBeNull();
    const t2 = tokenOf(url2);
    expect((await contextForToken(t2)).userId).toBe(dev.user.id);
    await revokeFeed(dev.ctx);
    expect(await contextForToken(t2)).toBeNull();
  });

  it("stops serving when the member loses access, and refuses clients and junk tokens", async () => {
    const { url } = await rotateFeed(viewer.ctx);
    const t = tokenOf(url);
    expect(await contextForToken(t)).not.toBeNull();
    await prisma.membership.update({ where: { orgId_userId: { orgId: A.org.id, userId: viewer.user.id } }, data: { status: "SUSPENDED" } });
    expect(await contextForToken(t)).toBeNull();
    await expect(rotateFeed(c.ctx)).rejects.toThrow();
    expect(await contextForToken("not a token")).toBeNull();
    expect(await contextForToken("a".repeat(43))).toBeNull();
  });
});
