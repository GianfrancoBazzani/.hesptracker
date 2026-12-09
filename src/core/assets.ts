import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { findManualAssetRow, findProviderAsset, insertAssetIfAbsent, searchCatalogue } from "@/db/queries/asset";
import { hasPriceOfPair } from "@/db/queries/price";
import { getSettingsRow } from "@/db/queries/settings";
import type { AssetSource, PriceProvider, PriceSource } from "@/providers/price-provider";
import type { Actor } from "./actor";
import { providerFor, providersOf, type Deps } from "./deps";
import { CoreError } from "./errors";

// The catalogue of assets (spec 6.2). It fills on demand. A provider asset (KRAKEN or YAHOO) is
// global; a MANUAL asset belongs to one user, and no other user sees it.
export type AssetMatch = { source: AssetSource; symbol: string; name: string; assetClass: string };

// The advice for the class of a new MANUAL asset (allocation design 5.3). The core accepts any text:
// the list is advice, with the words that the price providers give (STOCK, ETF, FUND for Yahoo, CRYPTO
// for Kraken), so that the allocation by asset class has one group for each kind of asset.
export const ASSET_CLASS_HINT =
  "The assetClass is one of CRYPTO, STOCK, ETF, FUND, BOND, COMMODITY, REAL_ESTATE, CASH, OTHER: the words of search_assets. The class of an asset cannot change later.";

// The matches of the catalogue first (the global assets, and the MANUAL assets of the user only),
// then the matches of each configured price provider in the base currency of the user, with no
// duplicate. If one provider fails, the others and the catalogue still return their matches.
export async function searchAssets(deps: Deps, actor: Actor, input: { query: string }): Promise<AssetMatch[]> {
  const query = typeof input?.query === "string" ? input.query.trim() : "";
  if (query === "")
    throw new CoreError("INVALID_FIELD", "The query must not be empty. Give a part of the symbol or of the name, for example BTC or VOO.");

  const matches: AssetMatch[] = (await searchCatalogue(deps.db, actor.userId, query.toLowerCase())).map((row) => ({
    source: row.source,
    symbol: row.symbol,
    name: row.name,
    assetClass: row.assetClass,
  }));
  const seen = new Set(matches.map((m) => `${m.source}:${m.symbol}`));

  const currency = (await getSettingsRow(deps.db, actor.userId))?.baseCurrency ?? null;
  for (const provider of providersOf(deps)) {
    let found: Awaited<ReturnType<PriceProvider["searchAssets"]>>;
    try {
      found = await provider.searchAssets(query, currency);
    } catch (error) {
      deps.log.error("The price provider failed in the asset search; continuing with the other matches.", {
        source: provider.source,
        query,
        currency,
        error,
      });
      continue;
    }
    for (const item of found) {
      const match: AssetMatch = { source: provider.source, symbol: item.symbol, name: item.name, assetClass: item.assetClass };
      const key = `${match.source}:${match.symbol}`;
      if (seen.has(key)) continue;
      seen.add(key);
      matches.push(match);
    }
  }
  return matches;
}

// The id of the global provider asset (KRAKEN or YAHOO) of the symbol (in uppercase). An asset of
// the catalogue with a stored price in the currency needs no call. Else the provider must know the
// pair in the currency (R35): null gives UNKNOWN_SYMBOL, also for an asset of the catalogue,
// because a position that can never have a price is a silent error; a price creates the global asset
// if it is absent. A failure of the provider throws PROVIDER_UNAVAILABLE, because the core cannot
// know if the pair is correct.
export async function resolveProviderAsset(
  deps: Deps,
  source: PriceSource,
  symbol: string,
  currency: string,
): Promise<{ id: string } | { code: "UNKNOWN_SYMBOL" }> {
  const code = symbol.toUpperCase();
  const stored = await findProviderAsset(deps.db, source, code);
  if (stored && (await hasPriceOfPair(deps.db, stored.id, currency))) return { id: stored.id };

  const provider = providerFor(deps, source);
  if (provider === null) {
    throw new CoreError(
      "PROVIDER_UNAVAILABLE",
      `The price provider ${source} is not configured, thus the symbol ${code} in ${currency} cannot be checked.`,
    );
  }

  let current: Awaited<ReturnType<PriceProvider["getCurrentPrice"]>>;
  try {
    current = await provider.getCurrentPrice(code, currency);
  } catch (error) {
    deps.log.error("The price provider failed to check a symbol.", { source, symbol: code, currency, error });
    throw new CoreError(
      "PROVIDER_UNAVAILABLE",
      `The price provider ${source} is not available, thus the symbol ${code} in ${currency} cannot be checked. Try again in a minute.`,
    );
  }
  if (current === null) return { code: "UNKNOWN_SYMBOL" };
  if (stored) return { id: stored.id };

  const name = current.name ?? (await providerName(deps, provider, code, currency));
  const assetClass = current.assetClass ?? (source === "KRAKEN" ? "CRYPTO" : "STOCK");
  await insertAssetIfAbsent(deps.db, {
    id: randomUUID(),
    source,
    symbol: code,
    name,
    assetClass,
    ownerUserId: null,
  });
  const created = await findProviderAsset(deps.db, source, code);
  if (!created) throw new CoreError("INTERNAL", `The asset ${code} could not be created. Try again.`);
  return { id: created.id };
}

// Backwards-compatible helper for KRAKEN symbols.
export function resolveKrakenAsset(
  deps: Deps,
  symbol: string,
  currency: string,
): Promise<{ id: string } | { code: "UNKNOWN_SYMBOL" }> {
  return resolveProviderAsset(deps, "KRAKEN", symbol, currency);
}

// The MANUAL asset of the user with the symbol (in uppercase), or null. It takes the handle of the
// caller, thus the write path can call it inside its transaction.
export async function findManualAsset(db: Db, userId: string, symbol: string): Promise<{ id: string } | null> {
  const row = await findManualAssetRow(db, userId, symbol.toUpperCase());
  return row ? { id: row.id } : null;
}

// The name that the provider search gives for the symbol, or the symbol. The name is optional,
// thus a failure of the search gives the symbol.
async function providerName(deps: Deps, provider: PriceProvider, symbol: string, currency: string): Promise<string> {
  try {
    const found = await provider.searchAssets(symbol, currency);
    return found.find((item) => item.symbol === symbol)?.name ?? symbol;
  } catch (error) {
    deps.log.error("The price provider failed to give the name of an asset; the name is the symbol.", {
      source: provider.source,
      symbol,
      error,
    });
    return symbol;
  }
}
