// The stored prices (spec 8.3): the update of the price job and of a read, and the prices that a
// write needs, from the price provider.
import { getAssetById } from "@/db/queries/asset";
import {
  listKrakenOperationsOfAllUsers,
  listKrakenOperationsOfUser,
  type KrakenOperationRow,
} from "@/db/queries/operation";
import { getLastCompletePriceDay, getPriceRow, hasPriceOnOrBefore, upsertPrices } from "@/db/queries/price";
import { D } from "./decimal";
import type { Deps, LogFields } from "./deps";
import { CoreError } from "./errors";
import { PRICE_MAX_AGE_MS } from "./limits";
import { computePositions } from "./positions";
import { dayAfter, dayBefore, utcDay } from "./time";

// One asset of the provider that a user holds, in the base currency of that user. firstDay is the
// UTC day of the first operation of the asset of its holders in that currency.
type PricePair = { assetId: string; symbol: string; currency: string; firstDay: string };

// The price update (spec 8.3): the job calls it for all the users, and a read for its user. For each
// KRAKEN asset with an open position (a quantity above 0), in the base currency of each holder:
// - It gets the daily prices from the day after the last complete stored day, or, with no complete
//   day, from the day before the first operation of the asset. It writes each past UTC day.
// - It writes the current price in the row of the current UTC day.
// A failure for one asset adds 1 to `failed`, goes to the log, and does not stop the others.
export async function refreshPrices(deps: Deps, scope: { userId?: string }): Promise<{ updated: number; failed: number }> {
  return refreshPricesUntil(deps, scope, null);
}

// refreshPrices with a stop signal (R36): after the signal aborts, no pair starts, and no price
// that a provider call gives later is written. The read uses it for its time budget. With a signal,
// a pair whose price of the current UTC day is not older than PRICE_MAX_AGE_MS is skipped: each
// read then uses its budget for the pairs that need a price, and not again for the first pairs.
export async function refreshPricesUntil(
  deps: Deps,
  scope: { userId?: string },
  signal: AbortSignal | null,
): Promise<{ updated: number; failed: number }> {
  const rows =
    scope.userId === undefined
      ? await listKrakenOperationsOfAllUsers(deps.db)
      : await listKrakenOperationsOfUser(deps.db, scope.userId);
  let updated = 0;
  let failed = 0;
  for (const pair of openPairs(rows)) {
    if (signal?.aborted) break;
    if (signal !== null && (await hasFreshPrice(deps, pair))) continue;
    try {
      await refreshPair(deps, pair, signal);
      updated += 1;
    } catch (error) {
      failed += 1;
      deps.log.error("The price update of an asset failed; its stored prices stay as they are.", {
        source: deps.prices.source,
        assetId: pair.assetId,
        symbol: pair.symbol,
        currency: pair.currency,
        error,
      });
    }
  }
  return { updated, failed };
}

// True if the row of the current UTC day of the pair is not older than PRICE_MAX_AGE_MS.
async function hasFreshPrice(deps: Deps, pair: PricePair): Promise<boolean> {
  const now = deps.now();
  const row = await getPriceRow(deps.db, pair.assetId, pair.currency, utcDay(now.toISOString()));
  return row !== null && now.getTime() - Date.parse(row.fetchedAt) <= PRICE_MAX_AGE_MS;
}

// The pairs of the open positions, by symbol, then currency, then asset id. A user with no base
// currency has no pair.
function openPairs(rows: KrakenOperationRow[]): PricePair[] {
  const byUser = new Map<string, KrakenOperationRow[]>();
  for (const row of rows) {
    const ofUser = byUser.get(row.userId);
    if (ofUser) ofUser.push(row);
    else byUser.set(row.userId, [row]);
  }

  const pairs = new Map<string, PricePair>();
  for (const operations of byUser.values()) {
    const currency = operations[0].baseCurrency;
    if (currency === null) continue;
    for (const position of computePositions(operations)) {
      if (!D(position.quantity).gt(0)) continue;
      const ofAsset = operations.filter((o) => o.assetId === position.assetId);
      const firstDay = ofAsset.map((o) => utcDay(o.executedAt)).reduce((a, b) => (b < a ? b : a));
      const key = `${position.assetId}|${currency}`;
      const known = pairs.get(key);
      if (known === undefined) pairs.set(key, { assetId: position.assetId, symbol: ofAsset[0].symbol, currency, firstDay });
      else if (firstDay < known.firstDay) known.firstDay = firstDay;
    }
  }
  return [...pairs.values()].sort(
    (a, b) => compareText(a.symbol, b.symbol) || compareText(a.currency, b.currency) || compareText(a.assetId, b.assetId),
  );
}

// Updates one pair. Each failure throws: the caller counts it. After the signal aborts, it writes nothing.
async function refreshPair(deps: Deps, pair: PricePair, signal: AbortSignal | null): Promise<void> {
  const { assetId, symbol, currency } = pair;
  const now = deps.now();
  const today = utcDay(now.toISOString());
  const lastComplete = await getLastCompletePriceDay(deps.db, assetId, currency, today);
  const fromDay = lastComplete === null ? dayBefore(pair.firstDay) : dayAfter(lastComplete);

  if (fromDay < today) {
    const closes = await deps.prices.getDailyPrices(symbol, currency, fromDay);
    if (signal?.aborted) return;
    const fetchedAt = now.toISOString();
    await upsertPrices(
      deps.db,
      closes
        .filter((c) => c.date >= fromDay && c.date < today)
        .map((c) => ({ assetId, currency, date: c.date, close: c.close, fetchedAt })),
    );
  }

  const current = await deps.prices.getCurrentPrice(symbol, currency);
  if (signal?.aborted) return;
  if (current === null)
    throw new CoreError("UNKNOWN_SYMBOL", `The price provider does not know ${symbol} in ${currency}; its price stays as it is.`);
  await upsertPrices(deps.db, [{ assetId, currency, date: today, close: current.price, fetchedAt: current.at }]);
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// Gets the prices that a write needs (spec 6.7) before its checks, for the operations of one day
// (contract): ensurePricesOfDays with that day only.
export async function ensureDailyPrices(deps: Deps, assetId: string, currency: string, fromDay: string): Promise<void> {
  await ensurePricesOfDays(deps, assetId, currency, [fromDay]);
}

// Gets the prices that the checks of a write need, for the UTC days of the operations of one asset
// in the call. fromDay is the earliest of the days.
// - If no price of the asset in the currency is stored on or before fromDay, or if a past UTC day
//   of an operation has no stored close (a gap: R34), it gets the daily prices from fromDay and
//   writes each past UTC day.
// - If a day is the current UTC day, and the row of that day is absent or older than
//   PRICE_MAX_AGE_MS, it writes the current price in that row.
// A failure of the provider goes to the log and does not throw: the write continues with the
// prices that are stored. A MANUAL asset has no provider, thus no price.
export async function ensurePricesOfDays(deps: Deps, assetId: string, currency: string, days: string[]): Promise<void> {
  if (days.length === 0) return;
  const asset = await getAssetById(deps.db, assetId);
  if (!asset) throw new CoreError("NOT_FOUND", `The asset ${assetId} does not exist. Call search_assets to find the symbol.`);
  if (asset.source !== deps.prices.source) return;

  const now = deps.now();
  const today = utcDay(now.toISOString());
  const fromDay = days.reduce((a, b) => (b < a ? b : a));
  const fields: LogFields = { source: deps.prices.source, assetId, symbol: asset.symbol, currency, fromDay };

  if (await needsDailyPrices(deps, assetId, currency, fromDay, days, today)) {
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

  if (days.includes(today)) {
    const row = await getPriceRow(deps.db, assetId, currency, today);
    if (row && now.getTime() - Date.parse(row.fetchedAt) <= PRICE_MAX_AGE_MS) return;
    const current = await fromProvider(deps, fields, () => deps.prices.getCurrentPrice(asset.symbol, currency));
    if (current) await upsertPrices(deps.db, [{ assetId, currency, date: today, close: current.price, fetchedAt: current.at }]);
  }
}

// True if no price is stored on or before fromDay, or if a past day of the list has no stored close.
async function needsDailyPrices(
  deps: Deps,
  assetId: string,
  currency: string,
  fromDay: string,
  days: string[],
  today: string,
): Promise<boolean> {
  if (!(await hasPriceOnOrBefore(deps.db, assetId, currency, fromDay))) return true;
  for (const day of new Set(days))
    if (day < today && (await getPriceRow(deps.db, assetId, currency, day)) === null) return true;
  return false;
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
