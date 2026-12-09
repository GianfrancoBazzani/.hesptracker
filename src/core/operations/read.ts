// The read of the operations of the user, and the forms in which a result and an item give an operation.
import { listOperationRows, type OperationRow } from "@/db/queries/operation";
import type { Actor } from "../actor";
import type { OperationSnapshot } from "../activity";
import { D, toAmount, type Amount } from "../decimal";
import type { Deps } from "../deps";
import { CoreError } from "../errors";
import { decodeCursor, encodeCursor, pageLimit } from "../page";
import { parseInstant } from "../time";

// An operation as a result gives it (contract).
export type OperationView = {
  id: string;
  accountId: string;
  accountName: string;
  asset: { id: string; source: string; symbol: string; name: string; assetClass: string };
  type: "BUY" | "SELL";
  quantity: Amount;
  unitPrice: Amount;
  fee: Amount;
  amount: Amount; // quantity × unitPrice
  currency: string;
  executedAt: string;
  origin: "AGENT" | "SYNC" | "MANUAL";
  agentCallsign: string | null;
  activityId: string | null;
  note: string | null;
  voidedAt: string | null;
};

export type OperationFilter = {
  accountId?: string;
  assetId?: string;
  from?: string; // ISO with an offset, inclusive
  to?: string; // ISO with an offset, inclusive
  includeVoided?: boolean;
  cursor?: string;
  limit?: number;
};

// The amount of an operation: quantity × unit price. The fee is not part of it.
export function amountOf(quantity: Amount, unitPrice: Amount): Amount {
  return toAmount(D(quantity).times(D(unitPrice)));
}

export function toOperationView(row: OperationRow): OperationView {
  return {
    id: row.id,
    accountId: row.accountId,
    accountName: row.accountName,
    asset: { ...row.asset },
    type: row.type,
    quantity: row.quantity,
    unitPrice: row.unitPrice,
    fee: row.fee,
    amount: amountOf(row.quantity, row.unitPrice),
    currency: row.currency,
    executedAt: row.executedAt,
    origin: row.origin,
    agentCallsign: row.agentCallsign,
    activityId: row.activityId,
    note: row.note,
    voidedAt: row.voidedAt,
  };
}

// The operation as an activity item holds it, at the time of the change.
export function toSnapshot(view: OperationView): OperationSnapshot {
  return {
    id: view.id,
    type: view.type,
    symbol: view.asset.symbol,
    assetClass: view.asset.assetClass,
    quantity: view.quantity,
    unitPrice: view.unitPrice,
    fee: view.fee,
    amount: view.amount,
    currency: view.currency,
    accountName: view.accountName,
    executedAt: view.executedAt,
  };
}

// One page of the operations of the user, the most recent execution time first. Operations at the
// same time come in the reverse sequence of their creation (the SQLite rowid). The voided
// operations are left out unless includeVoided is true. nextCursor is null on the last page.
export async function listOperations(
  deps: Deps,
  actor: Actor,
  filter: OperationFilter,
): Promise<{ operations: OperationView[]; nextCursor: string | null }> {
  const limit = pageLimit(filter.limit);
  const from = filterTime(filter.from, "from");
  const to = filterTime(filter.to, "to");
  const position = filter.cursor === undefined ? null : decodeCursor(filter.cursor);
  // One row more than the page tells whether a next page exists.
  const rows = await listOperationRows(deps.db, actor.userId, {
    accountId: filter.accountId ?? null,
    assetId: filter.assetId ?? null,
    from,
    to,
    includeVoided: filter.includeVoided === true,
    after: position === null ? null : { executedAt: position.time, rowid: position.rowid },
    limit: limit + 1,
  });
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    operations: page.map(toOperationView),
    nextCursor: rows.length > limit ? encodeCursor({ time: last.executedAt, rowid: last.rowid }) : null,
  };
}

// The UTC time of a filter, or null if the filter is absent.
function filterTime(text: string | undefined, name: "from" | "to"): string | null {
  if (text === undefined) return null;
  const time = parseInstant(text);
  if (time === null)
    throw new CoreError(
      "INVALID_FIELD",
      `The filter ${name} must be an ISO 8601 time with its offset, for example 2026-12-08T00:00:00+01:00.`,
    );
  return time;
}
