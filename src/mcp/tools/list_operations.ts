import { z } from "zod";
import { listOperations, type OperationView } from "@/core";
import { TIME_HINT, type ToolDef } from "./tool-def";

const input = z.object({
  accountId: z.string().optional(),
  assetId: z.string().optional().describe("The asset id of an operation or of a position."),
  from: z.string().optional().describe(`Inclusive. ${TIME_HINT}`),
  to: z.string().optional().describe(`Inclusive. ${TIME_HINT}`),
  includeVoided: z.boolean().optional(),
  cursor: z.string().optional().describe("The nextCursor of the previous page."),
  limit: z.number().optional().describe("The operations of one page: 1 to 100, default 50."),
});

// Read. No call to Kraken.
export const listOperationsTool: ToolDef<z.infer<typeof input>, { operations: OperationView[]; nextCursor: string | null }> = {
  name: "list_operations",
  title: "List the operations",
  description:
    "Give the operations, the most recent first, one page for each call. Use the filters for the account, the asset, and the dates. Set `includeVoided` to get the voided operations.",
  inputSchema: input,
  annotations: { readOnlyHint: true, openWorldHint: false },
  async run(deps, actor, filter) {
    const page = await listOperations(deps, actor, filter);
    const lines = page.operations.map(
      (o) =>
        `- ${o.executedAt} ${o.type} ${o.quantity} ${o.asset.symbol} at ${o.unitPrice} ${o.currency}, fee ${o.fee}, account ${o.accountName}${o.voidedAt ? ", voided" : ""} (operation id ${o.id})`,
    );
    const next = page.nextCursor ? `More operations: call again with the cursor ${page.nextCursor}.` : "This is the last page.";
    return { structured: page, text: [`Operations on this page (${page.operations.length}):`, ...lines, next].join("\n") };
  },
};
