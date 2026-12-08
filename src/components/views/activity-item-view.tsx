"use client";
import Link from "next/link";
import { useState } from "react";
import type { ActivityDetail } from "@/core";
import { StatusPill } from "../activity-list";
import { ActivitySentence } from "../activity-sentence";
import { ActorMark } from "../actor-mark";
import { BlockHeading } from "../block-heading";
import { Button } from "../button";
import type { ActionResult, Display } from "../display";
import { Ledger } from "../ledger";
import { List, Row } from "../list";
import { Notice } from "../notice";
import { RelTime } from "../rel-time";

const MAX = 8;

function Args({ args }: { args: unknown }) {
  const text = JSON.stringify(args) ?? "";
  return <span className="truncate" title={text}>{text.length > 200 ? `${text.slice(0, 200)}…` : text}</span>;
}

export function ActivityItemView({ item, showAll, onUndo, display }: {
  item: ActivityDetail; showAll: boolean; onUndo: () => Promise<ActionResult<unknown>>; display: Display;
}) {
  const [result, setResult] = useState<{ n: number; r: ActionResult<unknown> } | null>(null);
  const [busy, setBusy] = useState(false);
  const undone = result?.r.ok === true;
  const ops = showAll ? item.operations : item.operations.slice(0, MAX);

  async function undo() {
    setBusy(true);
    const r = await onUndo();
    setResult((prev) => ({ n: (prev?.n ?? 0) + 1, r }));
    setBusy(false);
  }

  return (
    <>
      <section aria-labelledby="item" className="flex flex-col gap-3">
        <div className="type-caption flex flex-wrap items-center gap-3">
          <ActorMark actor={item.actor} callsign={item.agentCallsign} />
          <span className="type-num-sm text-ink-muted"><RelTime at={item.createdAt} display={display} full /></span>
          <StatusPill status={item.status} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 id="item" className="type-title text-ink"><ActivitySentence item={item} display={display} /></h1>
          {item.canUndo && !undone && <Button variant="text" onClick={undo} disabled={busy}>Undo</Button>}
        </div>
      </section>
      {item.operations.length > 0 && (
        <section aria-labelledby="item-changes" className="flex flex-col gap-2">
          <BlockHeading id="item-changes" title="Changes" count={item.operations.length}
            link={!showAll && item.operations.length > MAX ? { href: `/activity/${item.id}?all=1`, label: "See all" } : undefined} />
          <Ledger operations={ops} display={display} />
        </section>
      )}
      {item.toolCalls.length > 0 && (
        <section aria-labelledby="trace" className="flex flex-col gap-2">
          <BlockHeading id="trace" title="Trace" count={item.toolCalls.length} />
          <List label="Tool calls">
            {item.toolCalls.map((c, i) => (
              <Row key={i} first={<span className="type-num text-ink">{c.toolName}</span>} second={<Args args={c.args} />}
                right={<span className="type-num-sm flex gap-2 text-ink-muted">
                  <span className={c.status === "OK" ? "text-up" : "text-down"}>{c.status === "OK" ? "OK" : "Error"}</span>
                  <span>{c.durationMs} ms</span>
                </span>} />
            ))}
          </List>
        </section>
      )}
      {result && (
        result.r.ok
          ? <Notice key={result.n} tone="up" pill="✓ Done">The change is undone.</Notice>
          : <Notice key={result.n} tone="down" pill="✕ Failed">{result.r.message}</Notice>
      )}
    </>
  );
}
