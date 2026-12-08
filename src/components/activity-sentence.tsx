import type { ActivityView, OperationSnapshot } from "@/core";
import type { Display } from "./display";
import { Num, qtyKind, toNum } from "./num";

function Qty({ op, display }: { op: OperationSnapshot; display: Display }) {
  return <><Num value={toNum(op.quantity)} kind={qtyKind(op.assetClass)} locale={display.locale} className="type-num" /> {op.symbol}</>;
}

// The sentence of an activity item comes from its structured data. The model does not write it.
export function ActivitySentence({ item, display }: { item: ActivityView; display: Display }) {
  switch (item.type) {
    case "OPERATIONS_ADDED": {
      const ops = item.data.operations;
      if (ops.length !== 1) return <>Recorded {ops.length} operations</>;
      const op = ops[0];
      return <>{op.type === "BUY" ? "Bought" : "Sold"} <Qty op={op} display={display} /> at <Num value={toNum(op.unitPrice)} kind="price" locale={display.locale} className="type-num" /></>;
    }
    case "OPERATION_VOIDED":
    case "OPERATION_RESTORED": {
      const op = item.data.operations[0];
      if (!op) return <>Changed the portfolio</>;
      return <>{item.type === "OPERATION_VOIDED" ? "Voided" : "Restored"} a {op.type === "BUY" ? "buy" : "sell"} of <Qty op={op} display={display} /></>;
    }
    case "UNDO": return <>Undid a change</>;
    case "ACCOUNT_CREATED": return <>Created the account {item.data.accountName} on {item.data.platformName}</>;
    case "AGENT_ADDED": return <>Connected the agent {item.data.callsign}</>;
    case "AGENT_REMOVED": return <>Removed the agent {item.data.callsign}</>;
    case "SYNC_RUN": {
      const d = item.data;
      if (item.status === "FAILED") return <>{`Sync with ${d.platformName} failed`}</>;
      const adopted = d.adopted > 0 ? `, adopted ${d.adopted}` : "";
      const skipped = d.skippedCount > 0 ? `, skipped ${d.skippedCount}` : "";
      return <>{`Synced ${d.written} operations from ${d.platformName}${adopted}${skipped}`}</>;
    }
    case "CONNECTION_ADDED": return <>{`Connected ${item.data.platformName} to the account ${item.data.accountName}`}</>;
    case "CONNECTION_REMOVED": return <>{`Removed the connection to ${item.data.platformName}`}</>;
    default: return <>Changed the portfolio</>; // a type that this version does not know
  }
}
