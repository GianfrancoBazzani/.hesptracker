import type { Db } from "@/db/client";
import { findAgentByClient } from "@/db/queries/agent";
import { countToolCallsOfAgentAfter } from "@/db/queries/tool-call";
import type { Deps } from "./deps";
import { CoreError } from "./errors";
import { MCP_RATE_LIMIT, MCP_RATE_WINDOW_MS } from "./limits";

// The fast check of the MCP route for each request, before the MCP handler (spec 15): an agent
// makes at most MCP_RATE_LIMIT tool calls in MCP_RATE_WINDOW_MS. The limit is for each agent of
// each user. A client with no agent record passes: its first tool call creates the record. It
// writes nothing. The exact count is in runTool: startToolCall counts and records each call in one
// transaction before the tool runs (R32), thus calls that start at the same time cannot pass it.
export async function checkRateLimit(deps: Deps, input: { userId: string; clientId: string }): Promise<void> {
  const agent = await findAgentByClient(deps.db, input.userId, input.clientId);
  if (!agent) return;
  await assertBelowRateLimit(deps.db, deps, input.userId, agent.id);
}

// Throws RATE_LIMITED if the agent made MCP_RATE_LIMIT calls or more in the window. Give it the
// handle of a transaction to count and record in one step.
export async function assertBelowRateLimit(db: Db, deps: Deps, userId: string, agentId: string): Promise<void> {
  const windowStart = new Date(deps.now().getTime() - MCP_RATE_WINDOW_MS).toISOString();
  const calls = await countToolCallsOfAgentAfter(db, userId, agentId, windowStart);
  if (calls >= MCP_RATE_LIMIT)
    throw new CoreError(
      "RATE_LIMITED",
      `This agent made ${MCP_RATE_LIMIT} tool calls in the last ${MCP_RATE_WINDOW_MS / 1000} seconds. Wait one minute, then call again.`,
    );
}
