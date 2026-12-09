// The reads of the portfolio and of one position (spec 6.6, 8.3). Each number comes from the
// operations and the stored prices on each request; no position or total is stored.
import { listAccountRows } from "@/db/queries/account";
import { findOperatedAsset, listActiveOperationsWithAsset } from "@/db/queries/operation";
import { getLatestPriceRow, getPriceRow } from "@/db/queries/price";
import { getSettingsRow } from "@/db/queries/settings";
import { isPriceSource } from "@/providers/price-provider";
import { listUnreviewedAgentAssetIds } from "./activity";
import type { Actor } from "./actor";
import { D, toAmount, type Amount, type Decimal } from "./decimal";
import type { Deps } from "./deps";
import { CoreError } from "./errors";
import { PRICE_MAX_AGE_MS, READ_REFRESH_BUDGET_MS } from "./limits";
import { computePositions, type PositionState } from "./positions";
import { refreshPricesUntil } from "./prices";
import { dayBefore, utcDay } from "./time";

type AssetView = { id: string; source: string; symbol: string; name: string; assetClass: string };

export type PositionView = {
  asset: AssetView;
  quantity: Amount;
  averageCost: Amount;
  invested: Amount;
  price: Amount | null; // the close of the most recent stored day; null with no price
  priceAt: string | null;
  priceStale: boolean; // the price is the close of a past UTC day, or priceAt is older than PRICE_MAX_AGE_MS (R27)
  marketValue: Amount | null;
  weight: Amount | null; // percent of totals.marketValue
  dayChange: Amount | null;
  dayChangePct: Amount | null;
  unrealized: Amount | null;
  realized: Amount;
  historyIncomplete: boolean;
  unreviewed: boolean; // the provenance mark (spec 7.5)
  byAccount: { accountId: string; accountName: string; quantity: Amount }[];
};

export type Portfolio = {
  currency: string | null;
  asOf: string;
  positions: PositionView[]; // by market value, the largest first; then the positions with no price, by symbol
  totals: {
    marketValue: Amount;
    invested: Amount;
    unrealized: Amount;
    realized: Amount;
    dayChange: Amount;
    dayChangePct: Amount | null;
    incomplete: boolean; // a position has no price
  };
};

// A position and the decimals that the totals need. dayBase is quantity × the close of the day before.
type Valued = { view: PositionView; marketValue: Decimal | null; dayChange: Decimal | null; dayBase: Decimal | null };

// The positions with a quantity above 0 and the positions with an incomplete history, and the totals.
export async function getPortfolio(deps: Deps, actor: Actor): Promise<Portfolio> {
  return readPortfolio(deps, actor.userId, null);
}

// The position of one asset of the user, also if its quantity is 0. An asset with no operation of
// the user, void or not, gives NOT_FOUND.
export async function getPosition(deps: Deps, actor: Actor, assetId: string): Promise<PositionView> {
  const asset = typeof assetId === "string" ? await findOperatedAsset(deps.db, actor.userId, assetId) : null;
  if (!asset)
    throw new CoreError("NOT_FOUND", "The user has no operation of this asset. Read the portfolio to get the asset ids of the positions.");
  const { positions } = await readPortfolio(deps, actor.userId, asset);
  const position = positions.find((p) => p.asset.id === asset.id);
  if (!position) throw new CoreError("INTERNAL", "The position could not be calculated. Try again.");
  return position;
}

// The portfolio of the user. `extra` is an asset to show also if the portfolio does not hold it
// (getPosition); its weight is a part of the market value of the portfolio.
async function readPortfolio(deps: Deps, userId: string, extra: AssetView | null): Promise<Portfolio> {
  const currency = (await getSettingsRow(deps.db, userId))?.baseCurrency ?? null;
  const operations = await listActiveOperationsWithAsset(deps.db, userId);
  const assets = new Map<string, AssetView>(operations.map((o) => [o.assetId, o.asset]));
  const states = computePositions(operations);

  const shown = states.filter((s) => D(s.quantity).gt(0) || s.historyIncomplete || s.assetId === extra?.id);
  if (extra && !states.some((s) => s.assetId === extra.id)) {
    // Each operation of the asset is void: the position is empty.
    assets.set(extra.id, extra);
    shown.push({ assetId: extra.id, quantity: "0", averageCost: "0", invested: "0", realized: "0", historyIncomplete: false, byAccount: [] });
  }

  const open = shown.filter((s) => isPriceSource(assets.get(s.assetId)!.source) && D(s.quantity).gt(0));
  await updateIfStale(deps, userId, currency, open.map((s) => s.assetId));

  const now = deps.now();
  const accountNames = new Map((await listAccountRows(deps.db, userId)).map((a) => [a.id, a.name]));
  const unreviewed = new Set(await listUnreviewedAgentAssetIds(deps.db, userId));
  const valued: Valued[] = [];
  for (const state of shown)
    valued.push(await valuePosition(deps, state, assets.get(state.assetId)!, currency, now, accountNames, unreviewed.has(state.assetId)));

  const sum = (values: (Decimal | null)[]) => values.reduce<Decimal>((total, v) => (v === null ? total : total.plus(v)), D("0"));
  const marketValue = sum(valued.map((v) => v.marketValue));
  const dayChange = sum(valued.map((v) => v.dayChange));
  const dayBase = sum(valued.map((v) => v.dayBase));
  for (const v of valued)
    v.view.weight = v.marketValue === null || marketValue.isZero() ? null : toAmount(v.marketValue.div(marketValue).times(100));

  return {
    currency,
    asOf: now.toISOString(),
    positions: sortPositions(valued).map((v) => v.view),
    totals: {
      marketValue: toAmount(marketValue),
      invested: toAmount(sum(valued.map((v) => D(v.view.invested)))),
      unrealized: toAmount(sum(valued.map((v) => (v.view.unrealized === null ? null : D(v.view.unrealized))))),
      realized: toAmount(sum(states.map((s) => D(s.realized)))),
      dayChange: toAmount(dayChange),
      dayChangePct: dayBase.isZero() ? null : toAmount(dayChange.div(dayBase).times(100)),
      // A shown position with the quantity 0 (an incomplete history, or the asset of getPosition) has
      // no part in the market value, thus its absent price does not make the totals incomplete.
      incomplete: valued.some((v) => v.marketValue === null && D(v.view.quantity).gt(0)),
    },
  };
}

// Calls the price update of the user once if the row of the current UTC day of one of the assets
// is absent or older than PRICE_MAX_AGE_MS (spec 8.3), within READ_REFRESH_BUDGET_MS (R36).
async function updateIfStale(deps: Deps, userId: string, currency: string | null, assetIds: string[]): Promise<void> {
  if (currency === null) return;
  const now = deps.now();
  const today = utcDay(now.toISOString());
  for (const assetId of assetIds) {
    const row = await getPriceRow(deps.db, assetId, currency, today);
    if (row === null || now.getTime() - Date.parse(row.fetchedAt) > PRICE_MAX_AGE_MS) {
      await refreshWithinBudget(deps, userId);
      return;
    }
  }
}

// The price update of the user, stopped after READ_REFRESH_BUDGET_MS of real time (R36): a provider
// that accepts a call and does not answer must not break the read (Review Focus 4). The pairs that
// it did not update keep their stored prices, and the read shows them as stale. A late answer of the
// provider writes nothing.
async function refreshWithinBudget(deps: Deps, userId: string): Promise<void> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const budget = new Promise<"budget">((resolve) => {
    timer = setTimeout(() => resolve("budget"), READ_REFRESH_BUDGET_MS);
  });
  const update = refreshPricesUntil(deps, { userId }, stop.signal).then(
    () => "done" as const,
    (error: unknown) => {
      deps.log.error("The price update of a read failed; the read gives the stored prices.", { source: deps.prices.source, error });
      return "done" as const;
    },
  );
  const outcome = await Promise.race([update, budget]);
  clearTimeout(timer);
  if (outcome === "budget") {
    stop.abort();
    deps.log.error("The price update of a read passed its time budget; the read gives the stored prices.", {
      source: deps.prices.source,
      budgetMs: READ_REFRESH_BUDGET_MS,
    });
  }
}

// The view of one position, from its state and the stored prices. A MANUAL asset has no price.
async function valuePosition(
  deps: Deps,
  state: PositionState,
  asset: AssetView,
  currency: string | null,
  now: Date,
  accountNames: Map<string, string>,
  unreviewed: boolean,
): Promise<Valued> {
  const quantity = D(state.quantity);
  const view: PositionView = {
    asset,
    quantity: state.quantity,
    averageCost: state.averageCost,
    invested: state.invested,
    price: null,
    priceAt: null,
    priceStale: false,
    marketValue: null,
    weight: null,
    dayChange: null,
    dayChangePct: null,
    unrealized: null,
    realized: state.realized,
    historyIncomplete: state.historyIncomplete,
    unreviewed,
    byAccount: byAccount(state, accountNames),
  };
  const valued: Valued = { view, marketValue: null, dayChange: null, dayBase: null };
  if (asset.source === "MANUAL" || currency === null) return valued;

  const today = utcDay(now.toISOString());
  const latest = await getLatestPriceRow(deps.db, asset.id, currency, today);
  if (latest === null) return valued;
  const marketValue = quantity.times(D(latest.close));
  const quoteDay = latest.observedAt === null ? latest.date : utcDay(latest.observedAt);
  view.price = latest.close;
  view.priceAt = latest.observedAt ?? latest.fetchedAt;
  // The close of a past day is not the current price, also if it was fetched a minute ago (R27).
  view.priceStale = quoteDay !== today || now.getTime() - Date.parse(view.priceAt) > PRICE_MAX_AGE_MS;
  view.marketValue = toAmount(marketValue);
  view.unrealized = toAmount(marketValue.minus(D(state.invested)));
  valued.marketValue = marketValue;

  // The change of the day needs the close of the current UTC day and the most recent stored close
  // before today (yesterday for 24/7 crypto, or the last trading day for stocks/ETFs on weekends/Mondays).
  if (quoteDay !== today) return valued;
  const before = await getLatestPriceRow(deps.db, asset.id, currency, dayBefore(today));
  if (before === null) return valued;
  const dayChange = quantity.times(D(latest.close).minus(D(before.close)));
  const dayBase = quantity.times(D(before.close));
  view.dayChange = toAmount(dayChange);
  view.dayChangePct = dayBase.isZero() ? null : toAmount(dayChange.div(dayBase).times(100));
  valued.dayChange = dayChange;
  valued.dayBase = dayBase;
  return valued;
}

// The accounts whose quantity is not 0, by account name, then id (R25).
function byAccount(state: PositionState, accountNames: Map<string, string>): PositionView["byAccount"] {
  return state.byAccount
    .filter((a) => !D(a.quantity).isZero())
    .map((a) => {
      const accountName = accountNames.get(a.accountId);
      if (accountName === undefined) throw new CoreError("INTERNAL", "An operation is in an account that the user does not have.");
      return { accountId: a.accountId, accountName, quantity: a.quantity };
    })
    .sort((a, b) => compareText(a.accountName, b.accountName) || compareText(a.accountId, b.accountId));
}

// The positions with a price by market value, the largest first; then the positions with no price,
// by symbol. The asset id breaks each tie.
function sortPositions(valued: Valued[]): Valued[] {
  const bySymbol = (a: Valued, b: Valued) =>
    compareText(a.view.asset.symbol, b.view.asset.symbol) || compareText(a.view.asset.id, b.view.asset.id);
  const priced = valued.filter((v) => v.marketValue !== null);
  const unpriced = valued.filter((v) => v.marketValue === null);
  return [
    ...priced.sort((a, b) => b.marketValue!.comparedTo(a.marketValue!) || bySymbol(a, b)),
    ...unpriced.sort(bySymbol),
  ];
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
