import { randomUUID } from "node:crypto";
import { insertToolCall } from "@/db/queries/tool-call";
import type { AgentActor } from "./actor";
import type { Deps } from "./deps";

// The trace of the MCP calls (spec 7.5). The MCP layer records each call of an agent, also a call
// that fails. The detail of an activity item shows the calls that have its id.
export async function recordToolCall(
  deps: Deps,
  actor: AgentActor,
  call: { toolName: string; args: unknown; status: "OK" | "ERROR"; durationMs: number; activityId?: string },
): Promise<void> {
  await insertToolCall(deps.db, actor.userId, {
    id: randomUUID(),
    agentId: actor.agentId,
    toolName: call.toolName,
    arguments: JSON.stringify(call.args) ?? "null", // JSON.stringify(undefined) gives undefined
    status: call.status,
    durationMs: Math.round(call.durationMs),
    activityId: call.activityId ?? null,
    createdAt: deps.now().toISOString(),
  });
}
