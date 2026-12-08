import { z } from "zod";
import { searchAssets, type AssetMatch } from "@/core";
import type { ToolDef } from "./tool-def";

const input = z.object({
  query: z
    .string()
    .describe("The ticker symbol of the asset, or a part of it, for example BTC for Bitcoin. Kraken lists tickers, not full names."),
});

// Read. It can call Kraken: the provider search after the catalogue. Kraken gives codes only, thus
// the agent searches the ticker, and tries it before it writes a MANUAL asset (R38).
export const searchAssetsTool: ToolDef<z.infer<typeof input>, { matches: AssetMatch[] }> = {
  name: "search_assets",
  title: "Search the assets",
  description:
    "Find the source and the symbol of an asset from its ticker symbol, for example BTC. Kraken lists tickers, not full names. Call it before `add_operations` if you do not know them.",
  inputSchema: input,
  annotations: { readOnlyHint: true, openWorldHint: true },
  async run(deps, actor, { query }) {
    const matches = await searchAssets(deps, actor, { query });
    const text = matches.length
      ? [`Matches (${matches.length}):`, ...matches.map((m) => `- ${m.source} ${m.symbol}: ${m.name} (${m.assetClass})`)].join("\n")
      : "No match. Kraken lists tickers, not full names: if you searched a name, search its ticker, for example BTC for Bitcoin. Only for an asset that Kraken does not list, write it with the source MANUAL, a name, and an asset class: a MANUAL asset has no price.";
    // A structured result is a JSON object, thus the list is in a field.
    return { structured: { matches }, text };
  },
};
