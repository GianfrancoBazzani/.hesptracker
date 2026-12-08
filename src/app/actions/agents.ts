"use server";
import { revalidatePath } from "next/cache";
import { removeAgent, updateAgent } from "@/core";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";
import { runAction } from "./run-action";

export async function updateAgentAction(agentId: string, patch: { callsign?: string; name?: string }) {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const result = await runAction(() => updateAgent(deps, actor, agentId, patch), deps.log);
  revalidatePath("/", "layout");
  return result;
}

export async function removeAgentAction(agentId: string) {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const result = await runAction(() => removeAgent(deps, actor, agentId), deps.log);
  revalidatePath("/", "layout");
  return result;
}
