import { z } from "zod";
import { searchAssets, type AssetMatch } from "@/core";
import type { ToolDef } from "./tool-def";

const input = z.object({
  query: z.string().describe("A part of the name or of the symbol, for example bitcoin or BTC."),
});

// Read. It can call Kraken: the provider search after the catalogue.
export const searchAssetsTool: ToolDef<z.infer<typeof input>, { matches: AssetMatch[] }> = {
  name: "search_assets",
  title: "Search the assets",
  description:
    "Find the source and the symbol of an asset from a name or a symbol. Call it before `add_operations` if you do not know them.",
  inputSchema: input,
  annotations: { readOnlyHint: true, openWorldHint: true },
  async run(deps, actor, { query }) {
    const matches = await searchAssets(deps, actor, { query });
    const text = matches.length
      ? [`Matches (${matches.length}):`, ...matches.map((m) => `- ${m.source} ${m.symbol}: ${m.name} (${m.assetClass})`)].join("\n")
      : "No match. Try a different name or symbol. For an asset that Kraken does not list, write it with the source MANUAL, a name, and an asset class.";
    // A structured result is a JSON object, thus the list is in a field.
    return { structured: { matches }, text };
  },
};
