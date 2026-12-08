import { z } from "zod";
import { restoreOperation } from "@/core";
import type { ToolDef } from "./tool-def";

const input = z.object({ operationId: z.string() });

// Write. It gives a voided operation back to the positions; it removes nothing, thus it is not
// destructive. No call to Kraken.
export const restoreOperationTool: ToolDef<z.infer<typeof input>, { activityId: string }> = {
  name: "restore_operation",
  title: "Restore an operation",
  description: "Remove the void mark from one operation.",
  inputSchema: input,
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  async run(deps, actor, { operationId }) {
    const result = await restoreOperation(deps, actor, operationId);
    return {
      structured: result,
      text: `Restored the operation ${operationId} (activity id ${result.activityId}).`,
      activityId: result.activityId,
    };
  },
};
