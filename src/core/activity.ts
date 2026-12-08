import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import {
  getActivityRow,
  insertActivity,
  listActivityRows,
  setActivityReviewedAt,
  type ActivityActorColumn,
  type ActivityPosition,
  type ActivityRow,
} from "@/db/queries/activity";
import { listToolCallsOfActivity } from "@/db/queries/tool-call";
import { requireHuman, type Actor } from "./actor";
import type { Amount } from "./decimal";
import type { Deps } from "./deps";
import { CoreError } from "./errors";
import { PAGE_SIZE_DEFAULT, PAGE_SIZE_MAX } from "./limits";
import type { OperationView } from "./operations/read";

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

// The operations that a change made active and the operations that it voided.
export type OperationChange = { activated: string[]; voided: string[]; operations: OperationSnapshot[] };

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
  const limit = opts.limit ?? PAGE_SIZE_DEFAULT;
  if (!Number.isInteger(limit) || limit < 1 || limit > PAGE_SIZE_MAX)
    throw new CoreError("INVALID_FIELD", `The limit must be a whole number from 1 to ${PAGE_SIZE_MAX}.`);
  const after = opts.cursor === undefined ? null : decodeCursor(opts.cursor);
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
    nextCursor: rows.length > limit ? encodeCursor({ createdAt: last.createdAt, rowid: last.rowid }) : null,
  };
}

// One item of the user, with its trace. An item of a different user gives NOT_FOUND.
export async function getActivityItem(deps: Deps, actor: Actor, activityId: string): Promise<ActivityDetail> {
  const row = await findItem(deps, actor, activityId);
  const calls = await listToolCallsOfActivity(deps.db, actor.userId, activityId);
  return {
    ...toView(row),
    // Placeholders: Task 10 fills `operations` and Task 11 computes `canUndo` (ruling R7).
    canUndo: false,
    operations: [],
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
  await findItem(deps, actor, activityId);
  await setActivityReviewedAt(deps.db, actor.userId, activityId, deps.now().toISOString());
}

async function findItem(deps: Deps, actor: Actor, activityId: string): Promise<ActivityRow> {
  const row = await getActivityRow(deps.db, actor.userId, activityId);
  if (!row) throw new CoreError("NOT_FOUND", "No activity item has this id. List the activity to get the ids.");
  return row;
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

// The cursor is opaque to the caller: the time and the rowid of the last item of the page.
function encodeCursor(position: ActivityPosition): string {
  return Buffer.from(JSON.stringify([position.createdAt, position.rowid])).toString("base64url");
}

function decodeCursor(cursor: string): ActivityPosition {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    value = null;
  }
  if (Array.isArray(value) && value.length === 2 && typeof value[0] === "string" && Number.isSafeInteger(value[1]))
    return { createdAt: value[0], rowid: value[1] };
  throw new CoreError("INVALID_FIELD", "The cursor is not valid. Give the nextCursor of the previous page, or no cursor.");
}
