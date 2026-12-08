import { z } from "zod";
import { CoreError, syncNow, type SyncResult } from "@/core";
import { requireSyncDeps } from "@/core/sync-deps";
import type { ToolDef } from "./tool-def";

// No key field: a key comes in only through the Settings page. A field that the schema does not
// know, for example a key that an agent sends by mistake, is removed by the parse and not stored.
const input = z.object({ connectionId: z.string().describe("The id of a connection of get_sync_status.") });

// Write: the run writes the orders of the exchange as operations. It calls Kraken, with the
// read-only key of the connection. destructiveHint is not set, thus the MCP default (true) holds: an
// adoption changes the price, the fee, and the time of an operation of an agent. The SYNC_RUN item is
// the item of this call, also for a run that failed, thus the item shows the call in its trace (spec 7.5).
export const syncNowTool: ToolDef<z.infer<typeof input>, SyncResult> = {
  name: "sync_now",
  title: "Sync an exchange connection",
  description: "Start a sync of one exchange connection and give the counts of the written and skipped orders.",
  inputSchema: input,
  annotations: { readOnlyHint: false, openWorldHint: true },
  async run(deps, actor, { connectionId }) {
    let result: SyncResult;
    try {
      result = await syncNow(requireSyncDeps(deps), actor, { connectionId });
    } catch (error) {
      throw withNextStep(error);
    }
    if (result.status === "FAILED") {
      // A run that failed can have written the orders of its first pages: the structured result has the counts.
      const failure = result.error ?? { code: "INTERNAL", message: "Something went wrong." };
      return { structured: result, text: `${failure.code}: ${failure.message}`, activityId: result.activityId, isError: true };
    }
    const more = result.hasMore ? " The exchange has more orders: call sync_now again." : "";
    return {
      structured: result,
      text: `Synced the connection ${connectionId} (activity id ${result.activityId}): written ${result.written}, adopted ${result.adopted}, skipped ${result.skippedCount}.${more}`,
      activityId: result.activityId,
    };
  },
};

// The two errors that the agent can act on get the next step with get_sync_status. The code stays.
function withNextStep(error: unknown): unknown {
  if (!(error instanceof CoreError)) return error;
  if (error.code === "NOT_FOUND")
    return new CoreError("NOT_FOUND", "No connection has this id. Call get_sync_status to get the connections.");
  if (error.code === "SYNC_ALREADY_RUNNING")
    return new CoreError("SYNC_ALREADY_RUNNING", "A sync already runs. Call get_sync_status later.");
  return error;
}
