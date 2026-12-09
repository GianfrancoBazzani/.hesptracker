// The stored prices: it fills the prices that a write needs from the price provider (spec 8.3).
import { getAssetById } from "@/db/queries/asset";
import { getPriceRow, hasPriceOnOrBefore, upsertPrices } from "@/db/queries/price";
import type { Deps, LogFields } from "./deps";
import { CoreError } from "./errors";
import { PRICE_MAX_AGE_MS } from "./limits";
import { utcDay } from "./time";

// Gets the prices that a write needs (spec 6.7) before its checks:
// - If no price of the asset in the currency is stored on or before fromDay, it gets the daily
//   prices from fromDay and writes each past UTC day.
// - If fromDay is the current UTC day, and the row of that day is absent or older than
//   PRICE_MAX_AGE_MS, it writes the current price in that row.
// A failure of the provider goes to the log and does not throw: the write continues with the
// prices that are stored. A MANUAL asset has no provider, thus no price.
export async function ensureDailyPrices(deps: Deps, assetId: string, currency: string, fromDay: string): Promise<void> {
  const asset = await getAssetById(deps.db, assetId);
  if (!asset) throw new CoreError("NOT_FOUND", `The asset ${assetId} does not exist. Call search_assets to find the symbol.`);
  if (asset.source !== deps.prices.source) return;

  const now = deps.now();
  const today = utcDay(now.toISOString());
  const fields: LogFields = { source: deps.prices.source, assetId, symbol: asset.symbol, currency, fromDay };

  if (!(await hasPriceOnOrBefore(deps.db, assetId, currency, fromDay))) {
    const closes = await fromProvider(deps, fields, () => deps.prices.getDailyPrices(asset.symbol, currency, fromDay));
    if (closes) {
      const fetchedAt = now.toISOString();
      await upsertPrices(
        deps.db,
        closes
          .filter((c) => c.date < today)
          .map((c) => ({ assetId, currency, date: c.date, close: c.close, fetchedAt })),
      );
    }
  }

  if (fromDay === today) {
    const row = await getPriceRow(deps.db, assetId, currency, today);
    if (row && now.getTime() - Date.parse(row.fetchedAt) <= PRICE_MAX_AGE_MS) return;
    const current = await fromProvider(deps, fields, () => deps.prices.getCurrentPrice(asset.symbol, currency));
    if (current) await upsertPrices(deps.db, [{ assetId, currency, date: today, close: current.price, fetchedAt: current.at }]);
  }
}

// The result of a call of the provider, or undefined if the call fails. The failure goes to the log.
async function fromProvider<T>(deps: Deps, fields: LogFields, call: () => Promise<T>): Promise<T | undefined> {
  try {
    return await call();
  } catch (error) {
    deps.log.error("The price provider failed; the stored prices stay as they are.", { ...fields, error });
    return undefined;
  }
}
