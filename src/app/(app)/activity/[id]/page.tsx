import { notFound } from "next/navigation";
import { undoActivityAction } from "@/app/actions/activity";
import { MarkReviewed } from "@/components/mark-reviewed";
import { ActivityItemView } from "@/components/views/activity-item-view";
import { CoreError, getActivityItem, getSettings } from "@/core";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";

export default async function ActivityItemPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ all?: string }>;
}) {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const { id } = await params;
  const [item, settings] = await Promise.all([
    getActivityItem(deps, actor, id).catch((e) => {
      if (e instanceof CoreError && e.code === "NOT_FOUND") notFound();
      throw e;
    }),
    getSettings(deps, actor),
  ]);
  const display = { now: deps.now().toISOString(), timeZone: settings.timeZone, locale: settings.locale };
  return (
    <>
      <ActivityItemView item={item} showAll={(await searchParams).all === "1"} onUndo={undoActivityAction.bind(null, id)} display={display} />
      {item.reviewedAt === null && <MarkReviewed activityId={id} />}
    </>
  );
}
