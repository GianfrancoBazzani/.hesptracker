"use client";
import { useState } from "react";
import type { ActivityDetail, SyncRunData } from "@/core";
import { StatusPill } from "../activity-list";
import { ActivitySentence } from "../activity-sentence";
import { ActorMark } from "../actor-mark";
import { BlockHeading } from "../block-heading";
import { Button } from "../button";
import { attempt, type ActionResult, type Display } from "../display";
import { Ledger } from "../ledger";
import { List, Row } from "../list";
import { Notice } from "../notice";
import { RelTime } from "../rel-time";

const MAX = 8;

// Who started a run of the sync (plan 3): the schedule, the human, or the callsign of an agent.
function StartedBy({ who }: { who: string }) {
  if (who === "schedule") return <>the schedule</>;
  if (who === "human") return <>You</>;
  return <ActorMark actor="AGENT" callsign={who} />;
}

// The orders that a run skipped: one row for each order, then one row for each pair in a different currency.
function skippedRows(data: SyncRunData): { pair: string; reason: string }[] {
  return [
    ...data.skipped.map((s) => ({ pair: s.pair, reason: s.reason })),
    ...data.skippedOtherCurrency.pairs.map((pair) => ({ pair, reason: "Different currency" })),
  ];
}

// The sentence of a warning that a write accepted, from its code (spec 7.3). The message of the
// core tells the agent what to do; this text tells the human what the agent accepted.
function warningSentence(code: string): string {
  if (code === "POSSIBLE_DUPLICATE") return "A possible duplicate: the same account, asset, type, and quantity on the same day.";
  if (code === "PRICE_FAR_FROM_MARKET") return "The unit price is far from the market price of its day.";
  return code;
}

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
  const sync = item.type === "SYNC_RUN" ? item.data : null;
  const skipped = sync ? skippedRows(sync) : [];
  const shownSkipped = showAll ? skipped : skipped.slice(0, MAX);
  const warnings = (item.type === "OPERATIONS_ADDED" && item.data.acceptedWarnings) || [];

  async function undo() {
    setBusy(true);
    const r = await attempt(onUndo);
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
      {warnings.length > 0 && (
        <section aria-labelledby="item-warnings" className="flex flex-col gap-2">
          <BlockHeading id="item-warnings" title="Accepted warnings" count={warnings.length} />
          <List label="Accepted warnings">
            {warnings.slice(0, MAX).map((w, i) => (
              <Row key={i} first={<span className="text-ink">{`Operation ${w.index + 1}`}</span>} second={<span>{warningSentence(w.code)}</span>} />
            ))}
          </List>
        </section>
      )}
      {(item.operations.length > 0 || sync) && (
        <section aria-labelledby="item-changes" className="flex flex-col gap-2">
          <BlockHeading id="item-changes" title="Changes" count={item.operations.length}
            link={!showAll && (item.operations.length > MAX || skipped.length > MAX) ? { href: `/activity/${item.id}?all=1`, label: "See all" } : undefined} />
          {sync && (
            <div className="flex flex-col gap-1 text-ink-muted">
              <p className="flex items-center gap-2">Started by <StartedBy who={sync.startedBy} /></p>
              {item.status === "FAILED" && sync.error && <p className="text-down"><span aria-hidden="true">✕</span> {sync.error.message}</p>}
            </div>
          )}
          {item.operations.length > 0 && <Ledger operations={ops} display={display} />}
          {shownSkipped.length > 0 && (
            <>
              <h3 className="type-small text-ink-muted">Skipped</h3>
              <List label="Skipped orders">
                {shownSkipped.map((s, i) => (
                  <Row key={i} data-row="skipped" first={<span className="type-num-strong text-ink">{s.pair}</span>} second={s.reason} />
                ))}
              </List>
            </>
          )}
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
