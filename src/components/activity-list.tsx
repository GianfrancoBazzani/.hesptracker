import type { ActivityView } from "@/core";
import { ActivitySentence } from "./activity-sentence";
import { ActorMark } from "./actor-mark";
import type { Display } from "./display";
import { List, Row } from "./list";
import { Pill } from "./pill";
import { RelTime } from "./rel-time";

export function StatusPill({ status }: { status: "DONE" | "FAILED" }) {
  return status === "DONE"
    ? <Pill tone="up" small><span aria-hidden="true">✓</span>Done</Pill>
    : <Pill tone="down" small><span aria-hidden="true">✕</span>Failed</Pill>;
}

// Activity list (STYLE.md 12.3), the most recent first.
export function ActivityList({ items, display }: { items: ActivityView[]; display: Display }) {
  return (
    <List label="Activity">
      {items.map((item) => (
        <Row key={item.id} href={`/activity/${item.id}`} prefetch={false} data-row="activity"
          first={<span className="type-caption flex items-center gap-2"><ActorMark actor={item.actor} callsign={item.agentCallsign} /><span className="text-ink-muted"><RelTime at={item.createdAt} display={display} /></span></span>}
          second={<span className="type-body text-ink"><ActivitySentence item={item} display={display} /></span>}
          right={<StatusPill status={item.status} />} />
      ))}
    </List>
  );
}
