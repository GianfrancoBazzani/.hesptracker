import { findAgentByClient } from "@/db/queries/agent";
import { countToolCallsOfAgentAfter } from "@/db/queries/tool-call";
import type { Deps } from "./deps";
import { CoreError } from "./errors";
import { MCP_RATE_LIMIT, MCP_RATE_WINDOW_MS } from "./limits";

// The check of the MCP route for each request, before a tool runs (spec 15): an agent makes at
// most MCP_RATE_LIMIT tool calls in MCP_RATE_WINDOW_MS. The limit is for each agent of each user.
// A client with no agent record passes: its first tool call creates the record. It writes nothing.
export async function checkRateLimit(deps: Deps, input: { userId: string; clientId: string }): Promise<void> {
  const agent = await findAgentByClient(deps.db, input.userId, input.clientId);
  if (!agent) return;
  const windowStart = new Date(deps.now().getTime() - MCP_RATE_WINDOW_MS).toISOString();
  const calls = await countToolCallsOfAgentAfter(deps.db, input.userId, agent.id, windowStart);
  if (calls >= MCP_RATE_LIMIT)
    throw new CoreError(
      "RATE_LIMITED",
      `This agent made ${MCP_RATE_LIMIT} tool calls in the last ${MCP_RATE_WINDOW_MS / 1000} seconds. Wait one minute, then call again.`,
    );
}
