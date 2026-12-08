import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { findManualAssetRow, findProviderAsset, insertAssetIfAbsent, searchCatalogue } from "@/db/queries/asset";
import { hasPriceOfPair } from "@/db/queries/price";
import { getSettingsRow } from "@/db/queries/settings";
import type { Actor } from "./actor";
import type { Deps } from "./deps";
import { CoreError } from "./errors";

// The catalogue of assets (spec 6.2). It fills on demand. A KRAKEN asset is global; a MANUAL
// asset belongs to one user, and no other user sees it.
export type AssetMatch = { source: "KRAKEN" | "MANUAL"; symbol: string; name: string; assetClass: string };

// The class of each asset of the price provider in the first version.
const PROVIDER_ASSET_CLASS = "CRYPTO";

// The matches of the catalogue first (the KRAKEN assets, and the MANUAL assets of the user only),
// then the matches of the provider in the base currency of the user, with no duplicate. If the
// provider fails, the result holds the matches of the catalogue only.
export async function searchAssets(deps: Deps, actor: Actor, input: { query: string }): Promise<AssetMatch[]> {
  const query = typeof input?.query === "string" ? input.query.trim() : "";
  if (query === "")
    throw new CoreError("INVALID_FIELD", "The query must not be empty. Give a part of the symbol or of the name, for example BTC.");

  const matches: AssetMatch[] = (await searchCatalogue(deps.db, actor.userId, query.toLowerCase())).map((row) => ({
    source: row.source,
    symbol: row.symbol,
    name: row.name,
    assetClass: row.assetClass,
  }));
  const seen = new Set(matches.map((m) => `${m.source}:${m.symbol}`));

  const currency = (await getSettingsRow(deps.db, actor.userId))?.baseCurrency ?? null;
  let found: Awaited<ReturnType<Deps["prices"]["searchAssets"]>>;
  try {
    found = await deps.prices.searchAssets(query, currency);
  } catch (error) {
    deps.log.error("The price provider failed in the asset search; the result has the catalogue only.", {
      source: deps.prices.source,
      query,
      currency,
      error,
    });
    return matches;
  }
  for (const item of found) {
    const match: AssetMatch = { source: deps.prices.source, symbol: item.symbol, name: item.name, assetClass: item.assetClass };
    const key = `${match.source}:${match.symbol}`;
    if (seen.has(key)) continue;
    seen.add(key);
    matches.push(match);
  }
  return matches;
}

// The id of the KRAKEN asset of the symbol (in uppercase). An asset of the catalogue with a stored
// price in the currency needs no call. Else the provider must know the pair in the currency (R35):
// null gives UNKNOWN_SYMBOL, also for an asset of the catalogue, because a position that can never
// have a price is a silent error; a price creates the global asset if it is absent. A failure of
// the provider throws PROVIDER_UNAVAILABLE, because the core cannot know if the pair is correct.
export async function resolveKrakenAsset(
  deps: Deps,
  symbol: string,
  currency: string,
): Promise<{ id: string } | { code: "UNKNOWN_SYMBOL" }> {
  const code = symbol.toUpperCase();
  const stored = await findProviderAsset(deps.db, "KRAKEN", code);
  if (stored && (await hasPriceOfPair(deps.db, stored.id, currency))) return { id: stored.id };

  let current: Awaited<ReturnType<Deps["prices"]["getCurrentPrice"]>>;
  try {
    current = await deps.prices.getCurrentPrice(code, currency);
  } catch (error) {
    deps.log.error("The price provider failed to check a symbol.", { source: deps.prices.source, symbol: code, currency, error });
    throw new CoreError(
      "PROVIDER_UNAVAILABLE",
      `The price provider is not available, thus the symbol ${code} in ${currency} cannot be checked. Try again in a minute.`,
    );
  }
  if (current === null) return { code: "UNKNOWN_SYMBOL" };
  if (stored) return { id: stored.id };

  await insertAssetIfAbsent(deps.db, {
    id: randomUUID(),
    source: "KRAKEN",
    symbol: code,
    name: await providerName(deps, code, currency),
    assetClass: PROVIDER_ASSET_CLASS,
    ownerUserId: null,
  });
  const created = await findProviderAsset(deps.db, "KRAKEN", code);
  if (!created) throw new CoreError("INTERNAL", `The asset ${code} could not be created. Try again.`);
  return { id: created.id };
}

// The MANUAL asset of the user with the symbol (in uppercase), or null. It takes the handle of the
// caller, thus the write path can call it inside its transaction.
export async function findManualAsset(db: Db, userId: string, symbol: string): Promise<{ id: string } | null> {
  const row = await findManualAssetRow(db, userId, symbol.toUpperCase());
  return row ? { id: row.id } : null;
}

// The name that the provider search gives for the symbol, or the symbol. The name is optional,
// thus a failure of the search gives the symbol.
async function providerName(deps: Deps, symbol: string, currency: string): Promise<string> {
  try {
    const found = await deps.prices.searchAssets(symbol, currency);
    return found.find((item) => item.symbol === symbol)?.name ?? symbol;
  } catch (error) {
    deps.log.error("The price provider failed to give the name of an asset; the name is the symbol.", {
      source: deps.prices.source,
      symbol,
      error,
    });
    return symbol;
  }
}
