import { getSettings, listActivity, listOperations } from "@/core";
import { ActivityPageView } from "@/components/views/activity-page-view";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";

type Query = { filter?: string; cursor?: string; opsCursor?: string; assetId?: string };

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const q = await searchParams;
  const filter = q.filter === "AGENTS" || q.filter === "YOU" ? q.filter : "ALL";
  const [activity, ledger, settings] = await Promise.all([
    listActivity(deps, actor, { filter, cursor: q.cursor }),
    listOperations(deps, actor, { assetId: q.assetId, cursor: q.opsCursor, includeVoided: true }),
    getSettings(deps, actor),
  ]);
  const display = { now: deps.now().toISOString(), timeZone: settings.timeZone, locale: settings.locale };
  return (
    <ActivityPageView filter={filter} items={activity.items} nextCursor={activity.nextCursor} operations={ledger.operations}
      nextOperationsCursor={ledger.nextCursor} assetId={q.assetId} cursor={q.cursor} opsCursor={q.opsCursor} display={display} />
  );
}
