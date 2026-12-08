"use server";
import { revalidatePath } from "next/cache";
import { markActivityReviewed, undoActivity } from "@/core";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";
import { runAction } from "./run-action";

export async function undoActivityAction(activityId: string) {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const result = await runAction(() => undoActivity(deps, actor, activityId), deps.log);
  revalidatePath("/", "layout");
  return result;
}

export async function markReviewedAction(activityId: string) {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const result = await runAction(() => markActivityReviewed(deps, actor, activityId), deps.log);
  revalidatePath("/", "layout");
  return result;
}
