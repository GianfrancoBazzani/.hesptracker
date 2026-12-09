import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import {
  getActivityRow,
  insertActivity,
  listActivityRows,
  listUnreviewedAgentActivityRows,
  setActivityReviewedAt,
  type ActivityActorColumn,
  type ActivityRow,
} from "@/db/queries/activity";
import { listOperationRowsOfItem, listOperationStatesOfItems, type OperationRow } from "@/db/queries/operation";
import { listToolCallsOfActivity } from "@/db/queries/tool-call";
import { requireHuman, type Actor } from "./actor";
import type { Amount } from "./decimal";
import type { Deps } from "./deps";
import { CoreError, type ErrorCode } from "./errors";
import { toOperationView, type OperationView } from "./operations/read";
import { decodeCursor, encodeCursor, pageLimit } from "./page";

// The record of each change (spec 7.5). An item is not deleted and not changed, but for its review
// time: this module exports no function that deletes an item or changes a different field.

// An operation as an item holds it, at the time of the change.
export type OperationSnapshot = {
  id: string;
  type: "BUY" | "SELL";
  symbol: string;
  assetClass: string;
  quantity: Amount;
  unitPrice: Amount;
  fee: Amount;
  amount: Amount;
  currency: string;
  accountName: string;
  executedAt: string;
};

// A warning of a write that the caller accepted (spec 7.3). The index is the position of the
// operation in the call.
export type AcceptedWarning = { index: number; code: ErrorCode; message: string };

// The operations that a change made active and the operations that it voided. Only an
// OPERATIONS_ADDED item can have acceptedWarnings: the warnings that its call accepted.
export type OperationChange = {
  activated: string[];
  voided: string[];
  operations: OperationSnapshot[];
  acceptedWarnings?: AcceptedWarning[];
  requestFingerprint?: string; // normalized input of an agent write, independent of later operation changes
};

// The counts of a run of the sync (plan 3).
export type SyncRunData = {
  startedBy: string;
  connectionId: string;
  platformName: string;
  written: number;
  adopted: number;
  adoptedIds: string[];
  skipped: { externalId: string; pair: string; reason: string }[];
  skippedOtherCurrency: { count: number; pairs: string[] };
  skippedCount: number;
  error?: { code: string; message: string };
};

// The type of an item and its structured data. The dashboard makes the sentence from the data.
export type ActivityPayload =
  | { type: "OPERATIONS_ADDED" | "OPERATION_VOIDED" | "OPERATION_RESTORED"; data: OperationChange }
  | { type: "UNDO"; data: OperationChange & { undoes: string } }
  | { type: "ACCOUNT_CREATED" | "CONNECTION_ADDED" | "CONNECTION_REMOVED"; data: { accountName: string; platformName: string } }
  | { type: "AGENT_ADDED" | "AGENT_REMOVED"; data: { callsign: string; name: string } }
  | { type: "SYNC_RUN"; data: SyncRunData }; // plan 3 writes the last three types

export type ActivityType = ActivityPayload["type"];

export type ActivityView = {
  id: string;
  actor: "HUMAN" | "AGENT" | "SYNC";
  agentCallsign: string | null;
  status: "DONE" | "FAILED";
  reviewedAt: string | null;
  createdAt: string;
} & ActivityPayload;

export type ActivityDetail = ActivityView & {
  canUndo: boolean;
  operations: OperationView[];
  toolCalls: { toolName: string; args: unknown; status: "OK" | "ERROR"; durationMs: number; createdAt: string }[];
};

export type ActivityFilter = "ALL" | "AGENTS" | "YOU";

const ACTOR_COLUMN: Record<Actor["kind"], ActivityActorColumn> = { human: "HUMAN", agent: "AGENT", sync: "SYNC" };

// AGENTS shows the items of the MCP clients and of the sync (spec 9.2, the Activity page).
const FILTER_ACTORS: Record<ActivityFilter, ActivityActorColumn[] | null> = {
  ALL: null,
  AGENTS: ["AGENT", "SYNC"],
  YOU: ["HUMAN"],
};

// Adds one item in the transaction of the caller, and gives its id. The actor gives the author and
// the user; the agent id is present only for an agent. The time comes from deps.now().
export async function addActivity(
  tx: Db,
  deps: Deps,
  actor: Actor,
  input: ActivityPayload & { status?: "DONE" | "FAILED"; requestId?: string },
): Promise<string> {
  const id = randomUUID();
  await insertActivity(tx, actor.userId, {
    id,
    actor: ACTOR_COLUMN[actor.kind],
    agentId: actor.kind === "agent" ? actor.agentId : null,
    type: input.type,
    status: input.status ?? "DONE",
    data: JSON.stringify(input.data),
    requestId: input.requestId ?? null,
    createdAt: deps.now().toISOString(),
  });
  return id;
}

// One page of the items of the user, the most recent first. Items at the same time come in the
// reverse sequence of their creation (the SQLite rowid). nextCursor is null on the last page.
export async function listActivity(
  deps: Deps,
  actor: Actor,
  opts: { filter?: ActivityFilter; limit?: number; cursor?: string },
): Promise<{ items: ActivityView[]; nextCursor: string | null }> {
  const limit = pageLimit(opts.limit);
  const position = opts.cursor === undefined ? null : decodeCursor(opts.cursor);
  const after = position === null ? null : { createdAt: position.time, rowid: position.rowid };
  // One row more than the page tells whether a next page exists.
  const rows = await listActivityRows(deps.db, actor.userId, {
    actors: FILTER_ACTORS[opts.filter ?? "ALL"],
    after,
    limit: limit + 1,
  });
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: page.map(toView),
    nextCursor: rows.length > limit ? encodeCursor({ time: last.createdAt, rowid: last.rowid }) : null,
  };
}

// One item of the user, with its operations in their current state and its trace. An item of a
// different user gives NOT_FOUND. The operations are those that the data of the item names
// (activated, voided, adoptedIds) and those whose activity id is the item, as a SYNC_RUN item has
// no list of its written operations. canUndo is true if the undo of the item changes a minimum of
// one operation now.
export async function getActivityItem(deps: Deps, actor: Actor, activityId: string): Promise<ActivityDetail> {
  const view = await findActivity(deps.db, actor.userId, activityId);
  const operations = await listItemOperations(deps.db, actor.userId, view);
  const pending = pendingUndo(view, operations);
  const calls = await listToolCallsOfActivity(deps.db, actor.userId, activityId);
  return {
    ...view,
    canUndo: pending !== null && pending.toVoid.length + pending.toRestore.length > 0,
    operations: operations.map(toOperationView),
    toolCalls: calls.map((call) => ({
      toolName: call.toolName,
      args: JSON.parse(call.arguments) as unknown,
      status: call.status,
      durationMs: call.durationMs,
      createdAt: call.createdAt,
    })),
  };
}

// The human opened the item. Only the first open sets the review time. Only the human reviews.
export async function markActivityReviewed(deps: Deps, actor: Actor, activityId: string): Promise<void> {
  requireHuman(actor);
  await findActivity(deps.db, actor.userId, activityId);
  await setActivityReviewedAt(deps.db, actor.userId, activityId, deps.now().toISOString());
}

// The item of the user, read through `db` (the Db or a transaction). An item of a different user
// gives NOT_FOUND.
export async function findActivity(db: Db, userId: string, activityId: string): Promise<ActivityView> {
  const row = await getActivityRow(db, userId, activityId);
  if (!row) throw new CoreError("NOT_FOUND", "No activity item has this id. List the activity to get the ids.");
  return toView(row);
}

// The operations of the user that the item names, in their current state and in the sequence of
// their creation: the ids of its data, and the operations whose activity id is the item.
export function listItemOperations(db: Db, userId: string, item: ActivityView): Promise<OperationRow[]> {
  return listOperationRowsOfItem(db, userId, { activityId: item.id, operationIds: namedOperationIds(item.data) });
}

// The types of item that have an undo (spec 7.3). The items of an account, an agent, a connection,
// and a sync run have none.
const UNDOABLE_TYPES: ReadonlySet<ActivityType> = new Set([
  "OPERATIONS_ADDED",
  "OPERATION_VOIDED",
  "OPERATION_RESTORED",
  "UNDO",
]);

type UndoablePayload = Extract<ActivityPayload, { data: OperationChange }>;

function hasUndo(item: ActivityPayload): item is UndoablePayload {
  return UNDOABLE_TYPES.has(item.type);
}

// What the undo of the item changes now, from the current state of its operations: it voids the
// operations that the item made active and that are active now, and restores the operations that
// the item voided and that are void now. Null if the type has no undo. The undo and canUndo both use
// this function, thus they always agree. It is here, not in operations/undo.ts, to avoid an import
// cycle: undo.ts imports activity.ts, and getActivityItem (canUndo) needs this function.
export function pendingUndo<T extends { id: string; voidedAt: string | null }>(
  item: ActivityPayload,
  operations: T[],
): { toVoid: T[]; toRestore: T[] } | null {
  if (!hasUndo(item)) return null;
  const activated = new Set(item.data.activated);
  const voided = new Set(item.data.voided);
  return {
    toVoid: operations.filter((operation) => activated.has(operation.id) && operation.voidedAt === null),
    toRestore: operations.filter((operation) => voided.has(operation.id) && operation.voidedAt !== null),
  };
}

// The assets of the user with the provenance mark (spec 7.5): an item of an agent with no review
// time whose change is still in effect on an operation of the asset. Its change is in effect on
// an operation that it made active and that is active now, or that it voided and that is void now:
// the operations that its undo would change (pendingUndo). Thus a write, a void, and a restore of
// an agent all give the mark, and a change that a later item reversed gives none. An item of the
// sync or of the human has no mark.
export async function listUnreviewedAgentAssetIds(db: Db, userId: string): Promise<string[]> {
  const items = (await listUnreviewedAgentActivityRows(db, userId)).map(
    (row) => ({ id: row.id, type: row.type, data: JSON.parse(row.data) }) as { id: string } & ActivityPayload,
  );
  const operations = await listOperationStatesOfItems(db, userId, {
    activityIds: items.map((item) => item.id),
    operationIds: items.flatMap((item) => namedOperationIds(item.data)),
  });
  const assetIds = new Set<string>();
  for (const item of items) {
    const named = new Set(namedOperationIds(item.data));
    const ofItem = operations.filter((operation) => operation.activityId === item.id || named.has(operation.id));
    const pending = pendingUndo(item, ofItem);
    if (pending === null) continue;
    for (const operation of [...pending.toVoid, ...pending.toRestore]) assetIds.add(operation.assetId);
  }
  return [...assetIds].sort();
}

function toView(row: ActivityRow): ActivityView {
  const payload = { type: row.type, data: JSON.parse(row.data) } as ActivityPayload;
  return {
    id: row.id,
    actor: row.actor,
    agentCallsign: row.agentCallsign,
    status: row.status,
    reviewedAt: row.reviewedAt,
    createdAt: row.createdAt,
    ...payload,
  };
}

// The ids of the operations that the data of an item names.
function namedOperationIds(data: ActivityPayload["data"]): string[] {
  const fields = data as Record<string, unknown>;
  return ["activated", "voided", "adoptedIds"].flatMap((key) => {
    const value = fields[key];
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  });
}
