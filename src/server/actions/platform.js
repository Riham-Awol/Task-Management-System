"use server";
import { z } from "zod";
import { orgAction } from "@/lib/action";
import * as sched from "@/server/platform/scheduled-reports";

// Scheduled reports (validated in the service)
export const saveScheduleAction = orgAction(null, (ctx, d) => sched.saveSchedule(ctx, d));
export const deleteScheduleAction = orgAction(z.string().min(1).max(40), (ctx, id) => sched.deleteSchedule(ctx, { id }));
export const runScheduleNowAction = orgAction(z.string().min(1).max(40), (ctx, id) => sched.runScheduleNow(ctx, { id }));
