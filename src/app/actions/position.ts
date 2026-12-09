"use server";
import { getAssetDetail, type Period } from "@/core";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";
import { runAction } from "./run-action";

// The detail of one asset of the user of the session, for the asset dialog of the Allocation page. A read:
// it changes nothing. The core checks the period, and that the user has an operation of the asset.
export async function getAssetDetailAction(assetId: string, period?: Period) {
  const actor = await requireHumanActor();
  const deps = getDeps();
  return runAction(() => getAssetDetail(deps, actor, { assetId, period }), deps.log);
}
