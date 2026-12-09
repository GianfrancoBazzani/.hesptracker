import { getAssetDetailAction } from "@/app/actions/position";
import { getSettings } from "@/core";
import { HoldingsView } from "@/components/views/holdings-view";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";
import { getRequestPortfolio } from "@/app/(app)/portfolio";

export default async function HoldingsPage() {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const [portfolio, settings] = await Promise.all([getRequestPortfolio(), getSettings(deps, actor)]);
  const display = { now: deps.now().toISOString(), timeZone: settings.timeZone, locale: settings.locale };
  return <HoldingsView portfolio={portfolio} display={display} onLoadAsset={getAssetDetailAction} />;
}
