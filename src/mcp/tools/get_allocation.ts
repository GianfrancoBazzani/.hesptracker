import { z } from "zod";
import { getAllocation, roundAmount, type Allocation, type AllocationGroup, type AllocationRow } from "@/core";
import type { ToolDef } from "./tool-def";

const input = z.object({
  basis: z
    .enum(["MARKET", "INVESTED"])
    .optional()
    .describe(
      "MARKET: the market value, only for the positions with a price. INVESTED: the invested amount (the cost), for all the positions. Absent: INVESTED if the positions with no price hold more than half of the invested amount, else MARKET.",
    ),
  accountId: z
    .string()
    .optional()
    .describe("The id of an account of get_context: the asset classes and the assets of that account only. Absent: all the accounts."),
});

// Read. It can call Kraken: the read of the portfolio updates the old prices first.
export const getAllocationTool: ToolDef<z.infer<typeof input>, Allocation> = {
  name: "get_allocation",
  title: "Get the allocation",
  description:
    "Give the value and the weight of each asset class, each asset, each account, and each platform. Call this for a question about the allocation, the weights, or the concentration of the portfolio. A weight is a part of the positions that the tracker records: the tracker records no cash balance and no transfer between accounts. Tell the user the basis of the numbers, and the positions with no price that are not in them. All the numbers come from the tracker. Do not add or divide the values of get_portfolio, and do not add two rows of this result.",
  inputSchema: input,
  annotations: { readOnlyHint: true, openWorldHint: true },
  async run(deps, actor, args) {
    const a = await getAllocation(deps, actor, args);
    const scope = a.scope ? `the account ${a.scope.accountName} on ${a.scope.platformName}` : "all the accounts";
    const basis = a.basis === "MARKET" ? "market value" : "invested amount (the cost of the positions, not their market value)";
    const lines = [
      `Allocation in ${a.currency ?? "(no base currency)"} at ${a.asOf}, by ${basis}, for ${scope}.`,
      `Total: ${rounded(a.total)}. Positions with a value: ${a.positions}.`,
      ...(a.unpriced ? [unpricedText(a)] : []),
      ...(a.stale ? ["A price is stale."] : []),
      ...groupText("By asset class:", a.byClass, (r) => `${r.label}: ${amountText(r)}, positions ${r.positions} (${r.detail})`),
      ...groupText("By asset:", a.byAsset, (r) => `${r.label} (${r.detail}): ${amountText(r)} (asset id ${r.key})`),
      ...groupText("By account, always for all the accounts:", a.byAccount, accountText),
      ...groupText("By platform, always for all the accounts:", a.byPlatform, (r) => `${r.label}: ${amountText(r)}`),
      ...(a.basis === "INVESTED" ? [SPLIT_NOTE] : []),
      ...(a.unassigned.length
        ? [`Not assigned: ${a.unassigned.join(", ")}. An account sold more of the asset than it bought, thus the tracker cannot say which account holds it. Ask the user before you correct a sale: after a transfer between accounts the sale is correct, and the tracker cannot record a transfer.`]
        : []),
    ];
    return { structured: a, text: lines.join("\n") };
  },
};

// The text gives each amount with a maximum of two decimals, so that the agent does not round. The
// structured result holds the exact amounts.
const rounded = (amount: string) => roundAmount(amount, 2);

// The invested amount of an asset is one value for all its accounts (allocation design 5.2).
const SPLIT_NOTE =
  "An account or a platform has its part, by quantity, of the invested amount of each asset. It is not the amount that the user paid in that account.";

function unpricedText(a: Allocation): string {
  const u = a.unpriced!;
  const start = `Positions with no price: ${u.symbols.join(", ")} (invested ${rounded(u.invested)}).`;
  return a.basis === "MARKET" ? `${start} They are not in the values below. Call again with the basis INVESTED to get all the positions.` : start;
}

function groupText(title: string, group: AllocationGroup, row: (r: AllocationRow) => string): string[] {
  return [title, ...(group.rows.length ? group.rows.map((r) => `- ${row(r)}`) : ["- none"])];
}

// The value and the weight of a row, as the tracker gives them.
function amountText(r: AllocationRow): string {
  if (r.value === null) return "value unknown, because its positions have no price or no account";
  return r.weight === null ? rounded(r.value) : `${rounded(r.value)}, ${rounded(r.weight)} %`;
}

function accountText(r: AllocationRow): string {
  if (r.detail === null) return `${r.label}: ${amountText(r)}`; // the row of the positions with no account
  return `${r.label} on ${r.detail}: ${amountText(r)} (account id ${r.key})`;
}
