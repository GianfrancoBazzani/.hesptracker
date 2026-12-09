"use server";
import { getAssetDetail, type Period } from "@/core";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";
import { runAction } from "./run-action";

// Loads the detail of one asset for the authenticated human user (price + average unit price
// evolution, metrics, recent activities, and per-account breakdown).
export async function getAssetDetailAction(assetId: string, period?: Period) {
  const actor = await requireHumanActor();
  const deps = getDeps();
  return runAction(() => getAssetDetail(deps, actor, { assetId, period }), deps.log);
}
