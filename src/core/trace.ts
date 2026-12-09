import { randomUUID } from "node:crypto";
import { inTransaction } from "@/db/client";
import { completeToolCall, insertToolCall } from "@/db/queries/tool-call";
import type { AgentActor } from "./actor";
import type { Deps } from "./deps";
import { assertBelowRateLimit } from "./rate-limit";

type ToolCallRecord = { toolName: string; args: unknown; status: "OK" | "ERROR"; durationMs: number; activityId?: string };

// The trace of the MCP calls (spec 7.5). The MCP layer records each call of an agent, also a call
// that fails. The detail of an activity item shows the calls that have its id.
export async function recordToolCall(deps: Deps, actor: AgentActor, call: ToolCallRecord): Promise<void> {
  await insertToolCall(deps.db, actor.userId, toRow(deps, actor, call));
}

// The start of a tool call (R32): in one transaction, it counts the calls of the agent in the
// window of the rate limit and records this call. Above the limit it throws RATE_LIMITED and
// records nothing. The Db queue runs these transactions one after the other, thus calls that start
// at the same time cannot pass the limit. The row of a call that runs has the status ERROR until
// completeToolCall gives its end: a call that never ends stays an error. Gives the id of the row.
export async function startToolCall(
  deps: Deps,
  actor: AgentActor,
  call: { toolName: string; args: unknown; status: "OK" | "ERROR"; durationMs: number },
): Promise<string> {
  const row = toRow(deps, actor, call);
  await inTransaction(deps.db, async (tx) => {
    await assertBelowRateLimit(tx, deps, actor.userId, actor.agentId);
    await insertToolCall(tx, actor.userId, row);
  });
  return row.id;
}

// The end of a call that startToolCall recorded. A tool_call row is not an activity item, thus it
// can change.
export async function completeToolCallRecord(
  deps: Deps,
  actor: AgentActor,
  id: string,
  end: { status: "OK" | "ERROR"; durationMs: number; activityId?: string },
): Promise<void> {
  await completeToolCall(deps.db, actor.userId, id, {
    status: end.status,
    durationMs: Math.round(end.durationMs),
    activityId: end.activityId ?? null,
  });
}

function toRow(deps: Deps, actor: AgentActor, call: ToolCallRecord) {
  return {
    id: randomUUID(),
    agentId: actor.agentId,
    toolName: call.toolName,
    arguments: JSON.stringify(call.args) ?? "null", // JSON.stringify(undefined) gives undefined
    status: call.status,
    durationMs: Math.round(call.durationMs),
    activityId: call.activityId ?? null,
    createdAt: deps.now().toISOString(),
  };
}
