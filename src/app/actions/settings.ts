"use server";
import { revalidatePath } from "next/cache";
import { initTimeZone } from "@/core";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";
import { runAction } from "./run-action";

export async function initTimeZoneAction(timeZone: string) {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const result = await runAction(() => initTimeZone(deps, actor, timeZone), deps.log);
  revalidatePath("/", "layout");
  return result;
}
