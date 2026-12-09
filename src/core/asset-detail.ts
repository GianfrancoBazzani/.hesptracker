// The detail of one asset for the asset dialog of the Allocation page: the position, the price and
// the average cost of each UTC day of a period, the fees, the first operation, and the part of each
// account. Each number comes from the operations and the stored prices; nothing of it is stored.
import { listActiveOperationsOfAssets } from "@/db/queries/operation";
import { getSettingsRow } from "@/db/queries/settings";
import { listAccounts } from "./accounts";
import type { Actor } from "./actor";
import { D, toAmount, type Amount, type Decimal } from "./decimal";
import type { Deps } from "./deps";
import { CoreError } from "./errors";
import { listOperations, type OperationView } from "./operations/read";
import { getPosition, type PositionView } from "./portfolio";
import { computePositions, sortForPositions, type PositionInput } from "./positions";
import { closeOnOrBefore, loadCloses, PERIODS, periodStart, type Period } from "./series";
import { dayAfter, utcDay } from "./time";

// The operations of the Activities tab: one block shows a maximum of eight rows (STYLE.md 2).
const RECENT_OPERATIONS = 8;

export type AssetPricePoint = {
  date: string;
  price: Amount | null; // the close of the day, or the most recent close before it; null with no close
  averageCost: Amount | null; // the average cost at the end of the day; null while the quantity is 0
};

export type AssetPriceSeries = {
  currency: string | null;
  incomplete: boolean; // on a day of the period, the quantity was above 0 and the asset had no close
  points: AssetPricePoint[];
  // The prices of the period; null if no day has a price. The change is from the first price to the last.
  summary: { startPrice: Amount; endPrice: Amount; change: Amount; changePct: Amount | null; minPrice: Amount; maxPrice: Amount } | null;
};

export type AssetAccountBreakdown = {
  accountId: string;
  accountName: string;
  platformName: string;
  quantity: Amount;
  // The three amounts are null if an account sold more than it bought: the tracker cannot say which
  // account holds the position (allocation design 5.1). An amount that is not known is not 0.
  invested: Amount | null;
  marketValue: Amount | null; // null also with no price
  weight: Amount | null; // percent of the quantity of the position
};

export type AssetDetail = {
  position: PositionView;
  currency: string | null;
  period: Period;
  performancePct: Amount | null; // the unrealized P&L as a percent of the invested amount; null with no price
  totalFees: Amount;
  firstOperationAt: string | null; // the execution time of the first operation that is not void
  operationsCount: number;
  priceSeries: AssetPriceSeries;
  accounts: AssetAccountBreakdown[];
  recentOperations: OperationView[];
  hasMoreOperations: boolean;
};

// The price and the average cost of one asset for each UTC day from fromDay to toDay, both
// included. The average cost of a day comes from computePositions on the operations to the end of
// that day, thus it is the same number as the average cost of the position. Pure: no database, no clock.
export function computeAssetPriceSeries(
  operations: PositionInput[],
  closes: Map<string, Amount>,
  fromDay: string,
  toDay: string,
): Pick<AssetPriceSeries, "points" | "incomplete" | "summary"> {
  const sortedCloses = [...closes].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const sortedOps = sortForPositions(operations);

  const points: AssetPricePoint[] = [];
  let incomplete = false;
  let done = 0; // the operations to the end of the day
  let averageCost: Amount | null = null;
  for (let day = fromDay; day <= toDay; day = dayAfter(day)) {
    const endOfDay = Date.parse(`${dayAfter(day)}T00:00:00.000Z`);
    const before = done;
    while (done < sortedOps.length && Date.parse(sortedOps[done].executedAt) < endOfDay) done += 1;
    if (done !== before) {
      const state = computePositions(sortedOps.slice(0, done))[0];
      averageCost = state && D(state.quantity).gt(0) ? state.averageCost : null;
    }
    const price = closeOnOrBefore(sortedCloses, day);
    if (averageCost !== null && price === null) incomplete = true;
    points.push({ date: day, price, averageCost });
  }

  const prices = points.flatMap((p) => (p.price === null ? [] : [D(p.price)]));
  if (prices.length === 0) return { points, incomplete, summary: null };
  const first = prices[0];
  const last = prices[prices.length - 1];
  const change = last.minus(first);
  return {
    points,
    incomplete,
    summary: {
      startPrice: toAmount(first),
      endPrice: toAmount(last),
      change: toAmount(change),
      changePct: first.isZero() ? null : toAmount(change.div(first).times(100)),
      minPrice: toAmount(prices.reduce((a, b) => (b.lt(a) ? b : a))),
      maxPrice: toAmount(prices.reduce((a, b) => (b.gt(a) ? b : a))),
    },
  };
}

// The part of each account in the position, by quantity: the same rule as the allocation by account
// (allocation design 5.1). The invested amount of an account is its part of the invested amount of
// the position; it is not the amount that the user paid in that account.
function accountsOf(position: PositionView, platformOfAccount: Map<string, string>): AssetAccountBreakdown[] {
  const total = D(position.quantity);
  const assigned = total.gt(0) && position.byAccount.every((a) => D(a.quantity).gt(0));
  return position.byAccount.map((account) => {
    const quantity = D(account.quantity);
    const part = assigned ? quantity.div(total) : null;
    return {
      accountId: account.accountId,
      accountName: account.accountName,
      platformName: platformOfAccount.get(account.accountId) ?? "",
      quantity: account.quantity,
      invested: part === null ? null : toAmount(D(position.invested).times(part)),
      marketValue: part === null || position.price === null ? null : toAmount(quantity.times(D(position.price))),
      weight: part === null ? null : toAmount(part.times(100)),
    };
  });
}

// The detail of one asset of the user. The period is applicable to the price series only; the
// default is ALL. An asset with no operation of the user gives NOT_FOUND (getPosition).
export async function getAssetDetail(deps: Deps, actor: Actor, input: { assetId: string; period?: Period }): Promise<AssetDetail> {
  const period = input.period ?? "ALL";
  if (!PERIODS.includes(period))
    throw new CoreError("INVALID_FIELD", `The period must be one of ${PERIODS.join(", ")}.`);

  const position = await getPosition(deps, actor, input.assetId);
  const assetId = position.asset.id;
  const [settings, operations, recent, accounts] = await Promise.all([
    getSettingsRow(deps.db, actor.userId),
    listActiveOperationsOfAssets(deps.db, actor.userId, [assetId]),
    listOperations(deps, actor, { assetId, limit: RECENT_OPERATIONS }),
    listAccounts(deps, actor),
  ]);
  const currency = settings?.baseCurrency ?? null;

  const totalFees = operations.reduce<Decimal>((sum, op) => sum.plus(D(op.fee)), D("0"));
  const firstOperationAt = operations.map((op) => op.executedAt).reduce<string | null>((a, b) => (a === null || b < a ? b : a), null);
  const invested = D(position.invested);
  const performancePct =
    position.unrealized !== null && invested.gt(0) ? toAmount(D(position.unrealized).div(invested).times(100)) : null;

  // The same days as the value series (series.ts): the period ends on the current UTC day and does
  // not start before the UTC day of the first operation. A MANUAL asset has no price.
  let priceSeries: AssetPriceSeries = { currency, incomplete: false, points: [], summary: null };
  if (firstOperationAt !== null) {
    const toDay = utcDay(deps.now().toISOString());
    const firstDay = utcDay(firstOperationAt);
    const start = periodStart(period, toDay, firstDay);
    const fromDay = start < firstDay ? firstDay : start;
    if (fromDay <= toDay) {
      const closes =
        currency === null || position.asset.source === "MANUAL"
          ? new Map<string, Amount>()
          : (await loadCloses(deps, [assetId], currency, fromDay, toDay)).get(assetId)!;
      priceSeries = { currency, ...computeAssetPriceSeries(operations, closes, fromDay, toDay) };
    }
  }

  return {
    position,
    currency,
    period,
    performancePct,
    totalFees: toAmount(totalFees),
    firstOperationAt,
    operationsCount: operations.length,
    priceSeries,
    accounts: accountsOf(position, new Map(accounts.map((a) => [a.id, a.platform.name]))),
    recentOperations: recent.operations,
    hasMoreOperations: recent.nextCursor !== null,
  };
}
