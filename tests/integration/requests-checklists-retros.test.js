import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, makeOrg, addMember, projectInput, taskInput, prisma } from "./helpers";
import { createProject } from "@/server/projects";
import { createTask, completeTask } from "@/server/tasks";
import { submitClientRequest, listClientRequests, replyToRequest, requestToTask, requestToChange } from "@/server/client-requests";
import { saveChecklistTemplate, deleteChecklistTemplate, applyChecklistTemplate, listChecklistTemplates } from "@/server/checklist-templates";
import { addRetroItem, retroBoard, toggleRetroVote, deleteRetroItem, retroItemToTask } from "@/server/retros";
import * as v from "@/lib/validation";

let A, B, pm, dev, viewer, c, other, proj, internal;

beforeAll(async () => {
  await resetDb();
  A = await makeOrg("ReqCo");
  B = await makeOrg("Elsewhere");
  pm = await addMember(A.org, "PROJECT_MANAGER");
  dev = await addMember(A.org, "DEVELOPER");
  viewer = await addMember(A.org, "VIEWER");
  const client = await prisma.client.create({ data: { orgId: A.org.id, name: "Client Co", currency: "USD" } });
  const otherClient = await prisma.client.create({ data: { orgId: A.org.id, name: "Other Co", currency: "USD" } });
  c = await addMember(A.org, "CLIENT", { clientId: client.id });
  other = await addMember(A.org, "CLIENT", { clientId: otherClient.id });
  proj = await createProject(A.ownerCtx, projectInput({ name: "Portal app", clientId: client.id, clientPortalEnabled: true, managerId: pm.user.id, memberIds: [dev.user.id] }));
  internal = await createProject(A.ownerCtx, projectInput({ name: "Internal tool", managerId: pm.user.id, memberIds: [dev.user.id] }));
});

describe("client requests", () => {
  let change, issue;
  it("portal users raise requests on their shared projects only; the manager is notified", async () => {
    change = await submitClientRequest(c.ctx, { projectId: proj.id, kind: "CHANGE", title: "Add CSV export", description: "For the finance team" });
    issue = await submitClientRequest(c.ctx, { projectId: proj.id, kind: "ISSUE", title: "Login fails on Safari" });
    await expect(submitClientRequest(other.ctx, { projectId: proj.id, kind: "QUESTION", title: "x" })).rejects.toThrow(/not found/i);
    await expect(submitClientRequest(c.ctx, { projectId: internal.id, kind: "QUESTION", title: "x" })).rejects.toThrow(/not found/i);
    await expect(submitClientRequest(dev.ctx, { projectId: proj.id, kind: "QUESTION", title: "x" })).rejects.toThrow(/portal/i);
    expect(await prisma.notification.count({ where: { userId: pm.user.id, title: { startsWith: "Client request on Portal app" } } })).toBe(2);
  });

  it("the client sees no internal links; staff see everything", async () => {
    const forClient = await listClientRequests(c.ctx, proj.id);
    expect(forClient).toHaveLength(2);
    expect(forClient[0]).not.toHaveProperty("taskId");
    expect(forClient[0].author).not.toHaveProperty("email");
    expect((await listClientRequests(dev.ctx, proj.id))[0]).toHaveProperty("taskId");
    await expect(listClientRequests(other.ctx, proj.id)).rejects.toThrow(/not found/i);
    await expect(listClientRequests(B.ownerCtx, proj.id)).rejects.toThrow(/not found/i);
  });

  it("only leads reply; declining needs a reason; the client is notified", async () => {
    await expect(replyToRequest(dev.ctx, { requestId: change.id, status: "IN_PROGRESS", reply: "x" })).rejects.toThrow(/permission|forbidden/i);
    await expect(replyToRequest(B.ownerCtx, { requestId: change.id, status: "IN_PROGRESS" })).rejects.toThrow(/not found/i);
    await expect(replyToRequest(pm.ctx, { requestId: change.id, status: "DECLINED" })).rejects.toThrow(/why/i);
    await replyToRequest(pm.ctx, { requestId: change.id, status: "OPEN", reply: "We'll estimate this tomorrow." });
    const seen = (await listClientRequests(c.ctx, proj.id)).find((r) => r.id === change.id);
    expect(seen.reply).toBe("We'll estimate this tomorrow.");
    expect(await prisma.notification.count({ where: { userId: c.user.id, title: "Received: Add CSV export" } })).toBe(1);
  });

  it("a request becomes a task, and finishing the task closes the request", async () => {
    const { taskId } = await requestToTask(pm.ctx, issue.id);
    const task = await prisma.task.findUnique({ where: { id: taskId } });
    expect(task.priority).toBe("HIGH");
    expect(task.labels).toContain("client-request");
    await expect(requestToTask(pm.ctx, issue.id)).rejects.toThrow(/already linked/i);
    expect((await prisma.clientRequest.findUnique({ where: { id: issue.id } })).status).toBe("IN_PROGRESS");
    await completeTask(pm.ctx, { taskId });
    expect((await prisma.clientRequest.findUnique({ where: { id: issue.id } })).status).toBe("DONE");
    expect(await prisma.notification.count({ where: { userId: c.user.id, title: "Done: Login fails on Safari" } })).toBe(1);
  });

  it("a change request can be created from a change, carrying the client's name", async () => {
    const { changeRequestId } = await requestToChange(pm.ctx, change.id);
    const cr = await prisma.changeRequest.findUnique({ where: { id: changeRequestId } });
    expect(cr.requestedBy).toBe(c.user.name);
    expect(cr.status).toBe("PROPOSED");
  });

  it("limits how many unanswered requests one person can stack up", async () => {
    for (let i = 0; i < 10; i++) await submitClientRequest(c.ctx, { projectId: proj.id, kind: "QUESTION", title: `Q${i}` });
    await expect(submitClientRequest(c.ctx, { projectId: proj.id, kind: "QUESTION", title: "one too many" })).rejects.toThrow(/wait for the team/i);
  });
});

describe("checklist templates", () => {
  let tpl, task;
  it("parses one item per line and only leads and admins manage them", () => {
    expect(v.checklistTemplateSchema.parse({ name: "Release", items: "Tag\n\n  Changelog  \nDeploy" }).items).toEqual(["Tag", "Changelog", "Deploy"]);
    expect(() => v.checklistTemplateSchema.parse({ name: "Empty", items: "\n \n" })).toThrow();
  });

  it("creates, applies without duplicates, and is scoped to the organization", async () => {
    await expect(saveChecklistTemplate(dev.ctx, { name: "x", items: ["a"] })).rejects.toThrow(/permission|forbidden/i);
    tpl = await saveChecklistTemplate(pm.ctx, { name: "Release", items: ["Tag the build", "Update changelog", "Deploy to staging"] });
    task = await createTask(pm.ctx, taskInput(internal.id, { title: "Ship 1.2", assigneeIds: [dev.user.id] }));
    await prisma.taskChecklistItem.create({ data: { taskId: task.id, text: "update   CHANGELOG", order: 0 } });
    const r = await applyChecklistTemplate(dev.ctx, { taskId: task.id, templateId: tpl.id });
    expect(r).toEqual({ added: 2, skipped: 1 });
    const items = await prisma.taskChecklistItem.findMany({ where: { taskId: task.id }, orderBy: { order: "asc" } });
    expect(items.map((i) => i.text)).toEqual(["update   CHANGELOG", "Tag the build", "Deploy to staging"]);
    expect(await applyChecklistTemplate(dev.ctx, { taskId: task.id, templateId: tpl.id })).toEqual({ added: 0, skipped: 3 });
    await expect(applyChecklistTemplate(viewer.ctx, { taskId: task.id, templateId: tpl.id })).rejects.toThrow();
    await expect(applyChecklistTemplate(B.ownerCtx, { taskId: task.id, templateId: tpl.id })).rejects.toThrow(/not found/i);
    expect(await listChecklistTemplates(B.ownerCtx)).toEqual([]);
    await expect(deleteChecklistTemplate(B.ownerCtx, tpl.id)).rejects.toThrow(/not found/i);
    await deleteChecklistTemplate(A.ownerCtx, tpl.id);
    expect(await prisma.taskChecklistItem.count({ where: { taskId: task.id } })).toBe(3); // tasks keep their items
  });
});

describe("retrospectives", () => {
  let well, improve;
  it("project staff add cards and vote once each; clients and outsiders can't", async () => {
    well = await addRetroItem(dev.ctx, { projectId: proj.id, column: "WENT_WELL", text: "Daily demos kept the client close" });
    improve = await addRetroItem(dev.ctx, { projectId: proj.id, column: "IMPROVE", text: "Test data setup took too long" });
    await addRetroItem(pm.ctx, { projectId: proj.id, column: "IMPROVE", text: "Estimate QA time separately" });
    await expect(addRetroItem(c.ctx, { projectId: proj.id, column: "IDEA", text: "x" })).rejects.toThrow();
    await expect(addRetroItem(B.ownerCtx, { projectId: proj.id, column: "IDEA", text: "x" })).rejects.toThrow(/not found/i);
    expect(await toggleRetroVote(pm.ctx, improve.id)).toEqual({ voted: true });
    expect(await toggleRetroVote(dev.ctx, improve.id)).toEqual({ voted: true });
    expect(await toggleRetroVote(dev.ctx, improve.id)).toEqual({ voted: false });
    await toggleRetroVote(dev.ctx, improve.id);
    const board = await retroBoard(dev.ctx, proj.id);
    expect(board.IMPROVE[0]).toMatchObject({ id: improve.id, votes: 2, voted: true, canConvert: false });
    expect(board.WENT_WELL).toHaveLength(1);
    await expect(toggleRetroVote(B.ownerCtx, improve.id)).rejects.toThrow(/not found/i);
  });

  it("only the author or a lead deletes; only leads turn improvements into tasks", async () => {
    await expect(deleteRetroItem(viewer.ctx, well.id)).rejects.toThrow(/permission|forbidden/i);
    await expect(retroItemToTask(dev.ctx, improve.id)).rejects.toThrow(/permission|forbidden/i);
    await expect(retroItemToTask(pm.ctx, well.id)).rejects.toThrow(/improvements and ideas/i);
    const { taskId } = await retroItemToTask(pm.ctx, improve.id);
    expect((await prisma.task.findUnique({ where: { id: taskId } })).labels).toContain("retro");
    await expect(retroItemToTask(pm.ctx, improve.id)).rejects.toThrow(/already has a task/i);
    await deleteRetroItem(dev.ctx, well.id);
    expect(await prisma.retroItem.count({ where: { projectId: proj.id } })).toBe(2);
  });
});
