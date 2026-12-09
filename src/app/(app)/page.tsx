import { getAssetDetailAction } from "@/app/actions/position";
import { getSettings, getValueSeries, listActivity, type Period } from "@/core";
import { OverviewView } from "@/components/views/overview-view";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";
import { getRequestPortfolio } from "@/app/(app)/portfolio";

const PERIODS: Period[] = ["1W", "1M", "YTD", "1Y", "ALL"];

export default async function OverviewPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const asked = (await searchParams).period as Period;
  const period = PERIODS.includes(asked) ? asked : "1M";
  const [portfolio, series, activity, settings] = await Promise.all([
    getRequestPortfolio(), getValueSeries(deps, actor, { period }), listActivity(deps, actor, { limit: 5 }), getSettings(deps, actor),
  ]);
  const display = { now: deps.now().toISOString(), timeZone: settings.timeZone, locale: settings.locale };
  return <OverviewView portfolio={portfolio} series={series} period={period} activity={activity.items} display={display} onLoadAsset={getAssetDetailAction} />;
}
