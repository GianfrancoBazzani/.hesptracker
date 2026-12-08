import { z } from "zod";
import { voidOperation } from "@/core";
import type { ToolDef } from "./tool-def";

const input = z.object({ operationId: z.string() });

// Write, destructive: the operation leaves the positions. The row stays, and restore_operation or
// the undo of the human gives it back. No call to Kraken.
export const voidOperationTool: ToolDef<z.infer<typeof input>, { activityId: string }> = {
  name: "void_operation",
  title: "Void an operation",
  description: "Mark one operation as void. To correct an operation, void it and add a new one.",
  inputSchema: input,
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  async run(deps, actor, { operationId }) {
    const result = await voidOperation(deps, actor, operationId);
    return {
      structured: result,
      text: `Voided the operation ${operationId} (activity id ${result.activityId}).`,
      activityId: result.activityId,
    };
  },
};
