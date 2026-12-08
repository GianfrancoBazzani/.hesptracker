import { notFound } from "next/navigation";
import { PositionPageView } from "@/components/views/position-page-view";
import { CoreError, getPosition, getSettings, getValueSeries, listOperations, type Period } from "@/core";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";

const PERIODS: Period[] = ["1W", "1M", "YTD", "1Y", "ALL"];

export default async function PositionPage({ params, searchParams }: {
  params: Promise<{ assetId: string }>; searchParams: Promise<{ period?: string }>;
}) {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const { assetId } = await params;
  const asked = (await searchParams).period as Period;
  const period = PERIODS.includes(asked) ? asked : "1M";
  // An asset of a different user gives NOT_FOUND.
  const position = await getPosition(deps, actor, assetId).catch((e) => {
    if (e instanceof CoreError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const [series, ops, settings] = await Promise.all([
    getValueSeries(deps, actor, { period, assetId }), listOperations(deps, actor, { assetId, limit: 8 }), getSettings(deps, actor),
  ]);
  const display = { now: deps.now().toISOString(), timeZone: settings.timeZone, locale: settings.locale };
  return (
    <PositionPageView position={position} series={series} period={period} operations={ops.operations}
      hasMoreOperations={ops.nextCursor !== null} currency={settings.baseCurrency} display={display} />
  );
}
