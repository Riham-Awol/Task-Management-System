"use server";
import { z } from "zod";
import { orgAction } from "@/lib/action";
import * as v from "@/lib/validation";
import * as qa from "@/server/qa";
import * as comms from "@/server/comms";

export const saveBugAction = orgAction(v.bugSchema, (ctx, d) => qa.saveBug(ctx, d).then((b) => ({ id: b.id })));
export const changeBugStatusAction = orgAction(v.bugStatusSchema, (ctx, d) => qa.changeBugStatus(ctx, d));
export const saveTestCaseAction = orgAction(v.testCaseSchema, (ctx, d) => qa.saveTestCase(ctx, d).then(() => null));
export const toggleTestCaseAction = orgAction(v.id, (ctx, id) => qa.toggleTestCase(ctx, id));
export const recordExecutionAction = orgAction(v.testExecutionSchema, (ctx, d) => qa.recordExecution(ctx, d).then(() => null));
export const saveBacklogAction = orgAction(v.backlogSchema, (ctx, d) => qa.saveBacklogItem(ctx, d).then(() => null));
export const saveChangeRequestAction = orgAction(v.changeRequestSchema, (ctx, d) => qa.saveChangeRequest(ctx, d).then(() => null));
export const decideChangeRequestAction = orgAction(v.changeRequestDecisionSchema, (ctx, d) => qa.decideChangeRequest(ctx, d));
export const saveReleaseAction = orgAction(v.releaseSchema, (ctx, d) => qa.saveRelease(ctx, d).then(() => null));
export const recordDeploymentAction = orgAction(v.deploymentSchema, (ctx, d) => qa.recordDeployment(ctx, d).then(() => null));
export const saveRiskAction = orgAction(v.riskSchema, (ctx, d) => qa.saveRisk(ctx, d).then(() => null));

export const postAnnouncementAction = orgAction(v.announcementSchema, (ctx, d) => comms.postAnnouncement(ctx, d).then(() => null));
export const deleteAnnouncementAction = orgAction(v.id, (ctx, id) => comms.deleteAnnouncement(ctx, id));
export const saveMeetingAction = orgAction(v.meetingSchema, (ctx, d) => comms.saveMeeting(ctx, d).then((m) => ({ id: m.id })));
export const addActionItemAction = orgAction(v.actionItemSchema, (ctx, d) => comms.addActionItem(ctx, d).then(() => null));
export const toggleActionItemAction = orgAction(v.id, (ctx, id) => comms.toggleActionItem(ctx, id));
export const recordDecisionAction = orgAction(v.decisionSchema, (ctx, d) => comms.recordDecision(ctx, d).then(() => null));
