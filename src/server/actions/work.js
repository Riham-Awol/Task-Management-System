"use server";
import { z } from "zod";
import { orgAction } from "@/lib/action";
import * as v from "@/lib/validation";
import * as qa from "@/server/qa";
import * as comms from "@/server/comms";
import * as su from "@/server/status-updates";
import * as to from "@/server/time-off";
import * as cal from "@/server/calendar-feed";
import * as views from "@/server/saved-views";
import * as ho from "@/server/handover";
import * as fb from "@/server/client-feedback";
import * as cr from "@/server/client-requests";
import * as cl from "@/server/checklist-templates";
import * as retro from "@/server/retros";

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
export const saveStatusUpdateAction = orgAction(v.statusUpdateSchema, (ctx, d) => su.saveStatusUpdate(ctx, d).then(() => null));
export const deleteStatusUpdateAction = orgAction(v.id, (ctx, id) => su.deleteStatusUpdate(ctx, id));

export const postAnnouncementAction = orgAction(v.announcementSchema, (ctx, d) => comms.postAnnouncement(ctx, d).then(() => null));
export const deleteAnnouncementAction = orgAction(v.id, (ctx, id) => comms.deleteAnnouncement(ctx, id));
export const saveMeetingAction = orgAction(v.meetingSchema, (ctx, d) => comms.saveMeeting(ctx, d).then((m) => ({ id: m.id })));
export const addActionItemAction = orgAction(v.actionItemSchema, (ctx, d) => comms.addActionItem(ctx, d).then(() => null));
export const toggleActionItemAction = orgAction(v.id, (ctx, id) => comms.toggleActionItem(ctx, id));
export const recordDecisionAction = orgAction(v.decisionSchema, (ctx, d) => comms.recordDecision(ctx, d).then(() => null));

export const saveTimeOffAction = orgAction(v.timeOffSchema, (ctx, d) => to.saveTimeOff(ctx, d).then(() => null));
export const deleteTimeOffAction = orgAction(v.id, (ctx, id) => to.deleteTimeOff(ctx, id));
export const rotateCalendarFeedAction = orgAction(null, (ctx) => cal.rotateFeed(ctx));
export const revokeCalendarFeedAction = orgAction(null, (ctx) => cal.revokeFeed(ctx));

export const saveViewAction = orgAction(v.savedViewSchema, (ctx, d) => views.saveView(ctx, d).then((r) => ({ id: r.id, query: r.query })));
export const deleteViewAction = orgAction(v.id, (ctx, id) => views.deleteView(ctx, id));
export const handOverAction = orgAction(v.handoverSchema, (ctx, d) => ho.handOver(ctx, d));
export const submitFeedbackAction = orgAction(v.clientFeedbackSchema, (ctx, d) => fb.submitFeedback(ctx, d), { allowClient: true });

export const submitClientRequestAction = orgAction(v.clientRequestSchema, (ctx, d) => cr.submitClientRequest(ctx, d).then(() => null), { allowClient: true });
export const replyClientRequestAction = orgAction(v.clientRequestReplySchema, (ctx, d) => cr.replyToRequest(ctx, d).then(() => null));
export const clientRequestToTaskAction = orgAction(v.id, (ctx, id) => cr.requestToTask(ctx, id));
export const clientRequestToChangeAction = orgAction(v.id, (ctx, id) => cr.requestToChange(ctx, id));
export const saveChecklistTemplateAction = orgAction(v.checklistTemplateSchema, (ctx, d) => cl.saveChecklistTemplate(ctx, d).then(() => null));
export const deleteChecklistTemplateAction = orgAction(v.id, (ctx, id) => cl.deleteChecklistTemplate(ctx, id));
export const applyChecklistTemplateAction = orgAction(v.applyChecklistSchema, (ctx, d) => cl.applyChecklistTemplate(ctx, d));
export const addRetroItemAction = orgAction(v.retroItemSchema, (ctx, d) => retro.addRetroItem(ctx, d).then(() => null));
export const toggleRetroVoteAction = orgAction(v.id, (ctx, id) => retro.toggleRetroVote(ctx, id));
export const deleteRetroItemAction = orgAction(v.id, (ctx, id) => retro.deleteRetroItem(ctx, id));
export const retroItemToTaskAction = orgAction(v.id, (ctx, id) => retro.retroItemToTask(ctx, id));
