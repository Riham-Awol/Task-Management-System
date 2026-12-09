"use server";
import { z } from "zod";
import { orgAction } from "@/lib/action";
import * as v from "@/lib/validation";
import * as tasks from "@/server/tasks";
import * as time from "@/server/time";
import * as ms from "@/server/milestones";
import { addComment, deleteComment } from "@/server/comms";

export const createTaskAction = orgAction(v.taskSchema, (ctx, d) => tasks.createTask(ctx, d).then((t) => ({ id: t.id })));
export const updateTaskAction = orgAction(v.taskSchema, (ctx, d) => tasks.updateTask(ctx, d));
export const reassignTaskAction = orgAction(v.reassignSchema, (ctx, d) => tasks.reassignTask(ctx, d));
export const changeStatusAction = orgAction(v.statusChangeSchema, (ctx, d) => tasks.changeStatus(ctx, d));
export const completeTaskAction = orgAction(v.completeTaskSchema, (ctx, d) => tasks.completeTask(ctx, d).then(() => null));
export const reviewTaskAction = orgAction(v.reviewTaskSchema, (ctx, d) => tasks.reviewTask(ctx, d));
export const reopenTaskAction = orgAction(v.reopenTaskSchema, (ctx, d) => tasks.reopenTask(ctx, d));
export const changeDueDateAction = orgAction(v.dueDateChangeSchema, (ctx, d) => tasks.changeDueDate(ctx, d));
export const explainDelayAction = orgAction(v.delaySchema, (ctx, d) => tasks.explainDelay(ctx, d));
export const addDependencyAction = orgAction(v.dependencySchema, (ctx, d) => tasks.addDependency(ctx, d));
export const removeDependencyAction = orgAction(v.dependencySchema, (ctx, d) => tasks.removeDependency(ctx, d));
export const addChecklistItemAction = orgAction(v.checklistSchema, (ctx, d) => tasks.addChecklistItem(ctx, d).then(() => null));
export const toggleChecklistItemAction = orgAction(v.id, (ctx, id) => tasks.toggleChecklistItem(ctx, id));
export const deleteChecklistItemAction = orgAction(v.id, (ctx, id) => tasks.deleteChecklistItem(ctx, id));
export const archiveTaskAction = orgAction(z.object({ id: v.id, archive: z.boolean() }), (ctx, d) => tasks.archiveTask(ctx, d.id, d.archive));
export const deleteTaskAction = orgAction(v.id, (ctx, id) => tasks.deleteTask(ctx, id));
export const addCommentAction = orgAction(v.commentSchema, (ctx, d) => addComment(ctx, d).then(() => null), { allowClient: true });
export const deleteCommentAction = orgAction(v.id, (ctx, id) => deleteComment(ctx, id));

// Time tracking
export const startTimerAction = orgAction(v.timerStartSchema, (ctx, d) => time.startTimer(ctx, d).then(() => null));
export const stopTimerAction = orgAction(null, (ctx) => time.stopTimer(ctx).then(() => null));
export const saveTimeEntryAction = orgAction(v.timeEntrySchema, (ctx, d) => time.saveTimeEntry(ctx, d).then(() => null));
export const deleteTimeEntryAction = orgAction(v.id, (ctx, id) => time.deleteTimeEntry(ctx, id));

// Milestones & deliverables
export const saveMilestoneAction = orgAction(v.milestoneSchema, (ctx, d) => ms.saveMilestone(ctx, d).then((m) => ({ id: m.id })));
export const deleteMilestoneAction = orgAction(v.id, (ctx, id) => ms.deleteMilestone(ctx, id));
export const milestoneProgressAction = orgAction(v.milestoneProgressSchema, (ctx, d) => ms.updateMilestoneProgress(ctx, d));
export const milestoneModeAction = orgAction(z.object({ id: v.id, mode: z.enum(["AUTO", "MANUAL"]) }), (ctx, d) => ms.setProgressMode(ctx, d.id, d.mode));
export const submitMilestoneAction = orgAction(z.object({ milestoneId: v.id, comment: v.optStr(2000) }), (ctx, d) => ms.submitMilestone(ctx, d));
export const decideMilestoneAction = orgAction(v.milestoneDecisionSchema, (ctx, d) => ms.decideMilestone(ctx, d));
export const clientDecideMilestoneAction = orgAction(v.milestoneDecisionSchema, (ctx, d) => ms.clientDecideMilestone(ctx, d), { allowClient: true });
export const saveDeliverableAction = orgAction(v.deliverableSchema, (ctx, d) => ms.saveDeliverable(ctx, d).then(() => null));
export const submitDeliverableAction = orgAction(v.id, (ctx, id) => ms.submitDeliverable(ctx, id));
export const decideDeliverableAction = orgAction(v.deliverableDecisionSchema, (ctx, d) => ms.decideDeliverable(ctx, d), { allowClient: true });
export const deleteDeliverableAction = orgAction(v.id, (ctx, id) => ms.deleteDeliverable(ctx, id));
