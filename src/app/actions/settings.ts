"use server";
import { revalidatePath } from "next/cache";
import { initTimeZone, updateSettings } from "@/core";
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

// The theme stays in the browser (STYLE.md 16.3): the form does not send it to the core.
export async function updatePreferencesAction(form: FormData) {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const patch: { baseCurrency?: string; timeZone?: string; locale?: string } = {};
  for (const key of ["baseCurrency", "timeZone", "locale"] as const) {
    const value = form.get(key);
    if (typeof value === "string" && value.trim()) patch[key] = value.trim();
  }
  const result = await runAction(() => updateSettings(deps, actor, patch), deps.log);
  revalidatePath("/", "layout");
  return result;
}
