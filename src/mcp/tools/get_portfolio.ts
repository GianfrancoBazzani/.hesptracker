import { z } from "zod";
import { getPortfolio, type Portfolio, type PositionView } from "@/core";
import type { ToolDef } from "./tool-def";

const input = z.object({});

// Read. It can call Kraken: the read updates the old prices first.
export const getPortfolioTool: ToolDef<z.infer<typeof input>, Portfolio> = {
  name: "get_portfolio",
  title: "Get the portfolio",
  description: "Give the positions and the totals. All the numbers come from the tracker. Do not calculate them again.",
  inputSchema: input,
  annotations: { readOnlyHint: true, openWorldHint: true },
  async run(deps, actor) {
    const portfolio = await getPortfolio(deps, actor);
    const t = portfolio.totals;
    const currency = portfolio.currency ?? "(no base currency)";
    const lines = [
      `Portfolio in ${currency} at ${portfolio.asOf}.`,
      `Totals: market value ${t.marketValue}, invested ${t.invested}, unrealized ${t.unrealized}, realized ${t.realized}, day change ${t.dayChange}${t.dayChangePct === null ? "" : ` (${t.dayChangePct} %)`}.`,
      ...(t.incomplete ? ["The totals are incomplete: a position has no price."] : []),
      ...(portfolio.positions.length ? ["Positions:"] : ["No position."]),
      ...portfolio.positions.map(positionText),
      ...portfolio.positions
        .filter((p) => p.historyIncomplete)
        .map((p) => `${p.asset.symbol}: a sale is larger than the held quantity, thus the history is incomplete. Record the missing purchase.`),
    ];
    return { structured: portfolio, text: lines.join("\n") };
  },
};

// The numbers of one position, as the tracker gives them.
function positionText(p: PositionView): string {
  const price =
    p.price === null ? "no price" : `price ${p.price} at ${p.priceAt}${p.priceStale ? " (stale)" : ""}, market value ${p.marketValue}`;
  return `- ${p.asset.symbol} (${p.asset.name}): quantity ${p.quantity}, average cost ${p.averageCost}, invested ${p.invested}, ${price}, unrealized ${p.unrealized ?? "unknown"}, realized ${p.realized} (asset id ${p.asset.id})`;
}
