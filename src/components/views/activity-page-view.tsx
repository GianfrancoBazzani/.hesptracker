import Link from "next/link";
import type { ActivityView, OperationView } from "@/core";
import { ActivityList } from "../activity-list";
import { BlockHeading } from "../block-heading";
import type { Display } from "../display";
import { EmptyState } from "../empty-state";
import { Ledger } from "../ledger";
import { Segmented } from "../segmented";

type Filter = "ALL" | "AGENTS" | "YOU";

function href(params: Record<string, string | null | undefined>, hash = "") {
  const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1]));
  return `/activity?${q}${hash}`;
}

const older = "type-small self-start text-ink-muted transition-colors duration-100 hover:text-ink";

// Each "Older" link keeps the page of the other list: `cursor` and `opsCursor` are the pages shown now.
export function ActivityPageView({ filter, items, nextCursor, operations, nextOperationsCursor, assetId, cursor, opsCursor, display }: {
  filter: Filter; items: ActivityView[]; nextCursor: string | null; operations: OperationView[];
  nextOperationsCursor: string | null; assetId?: string; cursor?: string; opsCursor?: string; display: Display;
}) {
  const f = filter === "ALL" ? null : filter;
  return (
    <>
      <section aria-labelledby="activity-title" className="flex flex-wrap items-center justify-between gap-6">
        <h1 id="activity-title" className="type-title text-ink">Activity</h1>
        <Segmented label="Author" value={filter} options={[
          { value: "ALL", label: "All", href: href({ assetId }) },
          { value: "AGENTS", label: "Agents", href: href({ filter: "AGENTS", assetId }) },
          { value: "YOU", label: "You", href: href({ filter: "YOU", assetId }) },
        ]} />
      </section>
      <section aria-labelledby="changes" className="flex flex-col gap-2">
        <BlockHeading id="changes" title="Changes" />
        {items.length ? <ActivityList items={items} display={display} /> : <EmptyState><p>No activity yet</p></EmptyState>}
        {nextCursor && <Link href={href({ filter: f, cursor: nextCursor, opsCursor, assetId })} className={older}>Older</Link>}
      </section>
      <section id="ledger" aria-labelledby="ledger-title" className="flex flex-col gap-2">
        <BlockHeading id="ledger-title" title="Ledger" />
        {operations.length ? <Ledger operations={operations} display={display} /> : <EmptyState><p>No operations yet</p></EmptyState>}
        {nextOperationsCursor && <Link href={href({ filter: f, cursor, assetId, opsCursor: nextOperationsCursor }, "#ledger")} className={older}>Older</Link>}
      </section>
    </>
  );
}
