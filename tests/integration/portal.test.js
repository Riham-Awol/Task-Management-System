import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, makeOrg, addMember, projectInput, prisma, day } from "./helpers";
import { createProject } from "@/server/projects";
import { addComment } from "@/server/comms";
import { saveInvoice, sendInvoice } from "@/server/finance";
import { portalProjects, portalProject, portalInvoices } from "@/server/portal";

let A, B, client, otherClient, shared, notShared, otherProj, c, pm;

beforeAll(async () => {
  await resetDb();
  A = await makeOrg("PortalCo");
  B = await makeOrg("OtherOrg");
  client = await prisma.client.create({ data: { orgId: A.org.id, name: "Client Co", currency: "USD" } });
  otherClient = await prisma.client.create({ data: { orgId: A.org.id, name: "Other Co", currency: "USD" } });
  pm = await addMember(A.org, "PROJECT_MANAGER");
  shared = await createProject(A.ownerCtx, projectInput({ name: "Shared", clientId: client.id, clientPortalEnabled: true, managerId: pm.user.id }));
  notShared = await createProject(A.ownerCtx, projectInput({ name: "Internal only", clientId: client.id, clientPortalEnabled: false }));
  otherProj = await createProject(A.ownerCtx, projectInput({ name: "Someone else", clientId: otherClient.id, clientPortalEnabled: true }));
  c = await addMember(A.org, "CLIENT", { clientId: client.id });
});

describe("client portal visibility", () => {
  it("lists only the client's own shared projects, without financial fields", async () => {
    const list = await portalProjects(c.ctx);
    expect(list.map((p) => p.id)).toEqual([shared.id]);
    for (const key of ["budget", "contractValue", "estimatedCost"]) expect(list[0]).not.toHaveProperty(key);
  });

  it("refuses staff contexts and projects that are not shared", async () => {
    await expect(portalProjects(A.ownerCtx)).rejects.toThrow();
    await expect(portalProject(c.ctx, notShared.id)).rejects.toThrow(/not found/i);
    await expect(portalProject(c.ctx, otherProj.id)).rejects.toThrow(/not found/i);
  });

  it("hides internal comments, draft milestones, hidden deliverables and internal files", async () => {
    await addComment(A.ownerCtx, { projectId: shared.id, body: "internal margin talk", isInternal: true });
    await addComment(A.ownerCtx, { projectId: shared.id, body: "Hi client, update attached", isInternal: false });
    await prisma.milestone.create({ data: { orgId: A.org.id, projectId: shared.id, title: "Draft MS", approvalStatus: "DRAFT" } });
    await prisma.milestone.create({ data: { orgId: A.org.id, projectId: shared.id, title: "Ready MS", approvalStatus: "AWAITING_CLIENT" } });
    await prisma.deliverable.create({ data: { projectId: shared.id, title: "Internal QA report", clientVisible: false } });
    await prisma.deliverable.create({ data: { projectId: shared.id, title: "Design mockups", clientVisible: true, status: "SUBMITTED" } });
    const base = { orgId: A.org.id, mimeType: "application/pdf", size: 10, uploadedById: A.owner.id, projectId: shared.id };
    await prisma.attachment.create({ data: { ...base, storageKey: "k-int", filename: "costs.pdf", clientVisible: false } });
    await prisma.attachment.create({ data: { ...base, storageKey: "k-pub", filename: "brief.pdf", clientVisible: true } });

    const d = await portalProject(c.ctx, shared.id);
    expect(d.messages.map((m) => m.body)).toEqual(["Hi client, update attached"]);
    expect(d.milestones.map((m) => m.title)).toEqual(["Ready MS"]);
    expect(d.deliverables.map((x) => x.title)).toEqual(["Design mockups"]);
    expect(d.documents.map((x) => x.filename)).toEqual(["brief.pdf"]);
    expect(d.project).not.toHaveProperty("budget");
  });

  it("notifies the client's portal users when staff post a client-visible message", async () => {
    const n = await prisma.notification.findMany({ where: { userId: c.user.id, orgId: A.org.id } });
    expect(n.some((x) => x.link === `/portal/${A.org.slug}/projects/${shared.id}`)).toBe(true);
  });

  it("shows only issued invoices of the client's own account on shared projects", async () => {
    const item = [{ description: "Work", quantity: "1", unitPrice: "100" }];
    const issued = await saveInvoice(A.ownerCtx, { clientId: client.id, projectId: shared.id, currency: "USD", issueDate: day(0), dueDate: day(10), items: item });
    await sendInvoice(A.ownerCtx, issued.id);
    await saveInvoice(A.ownerCtx, { clientId: client.id, projectId: shared.id, currency: "USD", issueDate: day(0), dueDate: day(10), items: item }); // draft
    const hidden = await saveInvoice(A.ownerCtx, { clientId: client.id, projectId: notShared.id, currency: "USD", issueDate: day(0), dueDate: day(10), items: item });
    await sendInvoice(A.ownerCtx, hidden.id);
    const other = await saveInvoice(A.ownerCtx, { clientId: otherClient.id, currency: "USD", issueDate: day(0), dueDate: day(10), items: item });
    await sendInvoice(A.ownerCtx, other.id);
    const { invoices } = await portalInvoices(c.ctx);
    expect(invoices.map((i) => i.id)).toEqual([issued.id]);
    expect(invoices[0].balance).toBe("100.00");
  });
});
