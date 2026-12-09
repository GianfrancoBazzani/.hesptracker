import { z } from "zod";
import { addOperations, ASSET_CLASS_HINT, type AddOperationsResult, type Issue } from "@/core";
import { AMOUNT_HINT, TIME_HINT, type ToolDef } from "./tool-def";

const operation = z.object({
  accountId: z.string().describe("The id of an account of get_context."),
  asset: z.object({
    source: z.enum(["KRAKEN", "YAHOO", "MANUAL"]),
    symbol: z.string().describe("The symbol of search_assets, for example BTC (KRAKEN) or VOO (YAHOO)."),
    name: z.string().optional().describe("Required for a new MANUAL asset."),
    assetClass: z.string().optional().describe(`Required for a new MANUAL asset. ${ASSET_CLASS_HINT}`),
  }),
  type: z.enum(["BUY", "SELL"]),
  quantity: z.string().describe(AMOUNT_HINT),
  unitPrice: z.string().describe(`The price of one unit in the currency. ${AMOUNT_HINT}`),
  fee: z.string().optional().describe(`Default "0". ${AMOUNT_HINT}`),
  currency: z.string().describe("The base currency of get_context, for example EUR."),
  executedAt: z.string().describe(TIME_HINT),
  note: z.string().optional(),
});

const input = z.object({
  requestId: z.string().describe("A new random text for each new write. The same text to repeat a call or to accept its warnings."),
  operations: z.array(operation),
  acceptWarnings: z.boolean().optional().describe("True only after the user accepts each warning of the previous call."),
});

// Write. Idempotent: a second call with the same request id writes nothing and gives the first
// result. It adds operations and changes none, thus it is not destructive. It can call Kraken: to
// check a new symbol and to get the daily prices of the price check.
export const addOperationsTool: ToolDef<z.infer<typeof input>, AddOperationsResult> = {
  name: "add_operations",
  title: "Add operations",
  description:
    "Validate and write one or more BUY or SELL operations. Give each amount as a decimal string and each time with its offset. If the result has warnings, tell the user, and call again with `acceptWarnings` only if the user accepts.",
  inputSchema: input,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  async run(deps, actor, args) {
    const result = await addOperations(deps, actor, args);
    if (result.status === "written") {
      const lines = result.operations.map(
        (o) =>
          `- ${o.type} ${o.quantity} ${o.asset.symbol} at ${o.unitPrice} ${o.currency}, fee ${o.fee}, amount ${o.amount}, at ${o.executedAt}, account ${o.accountName} (operation id ${o.id})`,
      );
      return {
        structured: result,
        text: [`Wrote these operations (${result.operations.length}), activity id ${result.activityId}:`, ...lines].join("\n"),
        activityId: result.activityId,
      };
    }
    // A call that writes nothing is an error for the agent, with all the issues in the structured result.
    if (result.status === "rejected")
      return { structured: result, text: issuesText("Rejected: nothing was written. Correct each error, then call again.", result.errors), isError: true };
    return {
      structured: result,
      text: issuesText(
        "Warnings: nothing was written. Tell the user each warning. Call again with the same requestId and acceptWarnings true only if the user accepts.",
        result.warnings,
      ),
      isError: true,
    };
  },
};

// One line for each issue: `index code: message`. Index -1 is an issue of the call.
function issuesText(head: string, issues: Issue[]): string {
  return [head, ...issues.map((i) => `${i.index} ${i.code}: ${i.message}`)].join("\n");
}
