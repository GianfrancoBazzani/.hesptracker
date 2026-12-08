import type { OperationView } from "@/core";
import type { Display } from "./display";
import { List, Row } from "./list";
import { Num, qtyKind, toNum } from "./num";
import { Pill } from "./pill";
import { RelTime } from "./rel-time";

function Source({ op }: { op: OperationView }) {
  if (op.origin === "AGENT") return <span className="type-num-strong text-agent"><span aria-hidden="true">◆</span> {op.agentCallsign}</span>;
  return <span>{op.origin === "SYNC" ? "Broker" : "Manual"}</span>;
}

// Ledger (STYLE.md 13.3). A note is plain text.
export function Ledger({ operations, display }: { operations: OperationView[]; display: Display }) {
  return (
    <List label="Ledger">
      {operations.map((op) => (
        <Row key={op.id} data-row="operation"
          first={<>
            <Pill tone={op.type === "BUY" ? "up" : "down"} small>{op.type === "BUY" ? "Buy" : "Sell"}</Pill>
            <span className="type-num-strong text-ink">{op.asset.symbol}</span>
            <Num value={toNum(op.quantity)} kind={qtyKind(op.asset.assetClass)} locale={display.locale} className="type-num text-ink" />
          </>}
          second={<>
            <RelTime at={op.executedAt} display={display} />
            <span aria-hidden="true">·</span>
            <Source op={op} />
            {op.voidedAt && <><span aria-hidden="true">·</span><span>Voided</span></>}
            {op.note && <><span aria-hidden="true">·</span><span className="truncate" title={op.note}>{op.note}</span></>}
          </>}
          right={<Num value={toNum(op.amount)} kind="money" locale={display.locale} className={op.voidedAt ? "text-ink-muted" : "text-ink"} />} />
      ))}
    </List>
  );
}
