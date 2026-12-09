// The detail view of one asset for the allocation modal: daily market price and average unit
// price evolution, min/max price, performance %, total fees, first activity, and account breakdown.
// Pure calculations use exact Decimal arithmetic; nothing is stored.
import { listActiveOperationsOfAssets } from "@/db/queries/operation";
import { getLatestPriceRow, listPriceRowsInRange } from "@/db/queries/price";
import { getSettingsRow } from "@/db/queries/settings";
import { listAccounts } from "./accounts";
import type { Actor } from "./actor";
import { D, toAmount, type Amount, type Decimal } from "./decimal";
import type { Deps } from "./deps";
import { CoreError } from "./errors";
import { listOperations, type OperationView } from "./operations/read";
import { getPosition, type PositionView } from "./portfolio";
import { computePositions, type PositionInput } from "./positions";
import type { Period } from "./series";
import { addDays, dayAfter, dayBefore, utcDay } from "./time";

const PERIODS: readonly Period[] = ["1W", "1M", "YTD", "1Y", "ALL"];

export type AssetPricePoint = {
  date: string;
  price: Amount | null;
  averageUnitPrice: Amount | null;
};

export type AssetPriceSeries = {
  currency: string | null;
  incomplete: boolean;
  points: AssetPricePoint[];
  summary: {
    startPrice: Amount;
    endPrice: Amount;
    change: Amount;
    changePct: Amount | null;
    minPrice: Amount;
    maxPrice: Amount;
  } | null;
};

export type AssetAccountBreakdown = {
  accountId: string;
  accountName: string;
  platformName: string;
  quantity: Amount;
  invested: Amount;
  marketValue: Amount | null;
  weight: Amount | null;
};

export type AssetDetail = {
  position: PositionView;
  currency: string | null;
  period: Period;
  performancePct: Amount | null;
  totalFees: Amount;
  firstActivityAt: string | null;
  operationsCount: number;
  priceSeries: AssetPriceSeries;
  accounts: AssetAccountBreakdown[];
  recentOperations: OperationView[];
  hasMoreOperations: boolean;
};

// The daily market close and running average unit price of one asset from fromDay to toDay
// inclusive. Pure: no database, no clock. Reuses computePositions whenever the set of executed
// operations changes so the average cost matches positions.ts identically.
export function computeAssetPriceSeries(
  operations: PositionInput[],
  closes: Map<string, Amount>,
  fromDay: string,
  toDay: string,
): { points: AssetPricePoint[]; incomplete: boolean; summary: AssetPriceSeries["summary"] } {
  const sortedCloses = [...closes].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const sortedOps = [...operations].sort((a, b) => Date.parse(a.executedAt) - Date.parse(b.executedAt));

  const points: AssetPricePoint[] = [];
  let incomplete = false;
  let opCount = 0;
  let heldQty = D("0");
  let avgUnitPrice: Amount | null = null;

  for (let day = fromDay; day <= toDay; day = dayAfter(day)) {
    const endOfDay = Date.parse(`${dayAfter(day)}T00:00:00.000Z`);
    let advanced = false;
    while (opCount < sortedOps.length && Date.parse(sortedOps[opCount].executedAt) < endOfDay) {
      opCount += 1;
      advanced = true;
    }
    if (advanced) {
      const state = computePositions(sortedOps.slice(0, opCount))[0];
      if (state && D(state.quantity).gt(0)) {
        heldQty = D(state.quantity);
        avgUnitPrice = state.averageCost;
      } else {
        heldQty = D("0");
        avgUnitPrice = null;
      }
    }

    const price = closeOnOrBefore(sortedCloses, day);
    if (heldQty.gt(0) && price === null) incomplete = true;
    points.push({ date: day, price, averageUnitPrice: avgUnitPrice });
  }

  const priced = points.filter((p): p is AssetPricePoint & { price: Amount } => p.price !== null);
  if (priced.length === 0) return { points, incomplete, summary: null };

  const values = priced.map((p) => D(p.price));
  const first = values[0];
  const last = values[values.length - 1];
  const change = last.minus(first);
  const changePct = first.isZero() ? null : toAmount(change.div(first).times(100));
  return {
    points,
    incomplete,
    summary: {
      startPrice: toAmount(first),
      endPrice: toAmount(last),
      change: toAmount(change),
      changePct,
      minPrice: toAmount(values.reduce((a, b) => (b.lt(a) ? b : a))),
      maxPrice: toAmount(values.reduce((a, b) => (b.gt(a) ? b : a))),
    },
  };
}

function closeOnOrBefore(closes: [string, Amount][], day: string): Amount | null {
  let low = 0;
  let high = closes.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (closes[middle][0] <= day) low = middle + 1;
    else high = middle;
  }
  return low === 0 ? null : closes[low - 1][1];
}

function periodStart(period: Period, toDay: string, firstDay: string): string {
  switch (period) {
    case "1W":
      return addDays(toDay, -6);
    case "1M":
      return addDays(toDay, -29);
    case "1Y":
      return addDays(toDay, -364);
    case "YTD":
      return `${toDay.slice(0, 4)}-01-01`;
    case "ALL":
      return firstDay;
  }
}

async function loadAssetCloses(
  deps: Deps,
  assetId: string,
  currency: string,
  fromDay: string,
  toDay: string,
): Promise<Map<string, Amount>> {
  const closes = new Map<string, Amount>();
  const before = await getLatestPriceRow(deps.db, assetId, currency, dayBefore(fromDay));
  if (before !== null) closes.set(before.date, before.close);
  for (const row of await listPriceRowsInRange(deps.db, [assetId], currency, fromDay, toDay)) {
    closes.set(row.date, row.close);
  }
  return closes;
}

function computeAccountsBreakdown(
  position: PositionView,
  platformOfAccount: Map<string, string>,
): AssetAccountBreakdown[] {
  const totalQty = D(position.quantity);
  const allPositive = totalQty.gt(0) && position.byAccount.every((a) => D(a.quantity).gt(0));
  return position.byAccount.map((acc) => {
    const qty = D(acc.quantity);
    if (!allPositive) {
      return {
        accountId: acc.accountId,
        accountName: acc.accountName,
        platformName: platformOfAccount.get(acc.accountId) ?? "",
        quantity: acc.quantity,
        invested: "0",
        marketValue: null,
        weight: null,
      };
    }
    const invested = D(position.invested).times(qty).div(totalQty);
    const marketValue = position.price === null ? null : qty.times(D(position.price));
    const weight = qty.div(totalQty).times(100);
    return {
      accountId: acc.accountId,
      accountName: acc.accountName,
      platformName: platformOfAccount.get(acc.accountId) ?? "",
      quantity: acc.quantity,
      invested: toAmount(invested),
      marketValue: marketValue === null ? null : toAmount(marketValue),
      weight: toAmount(weight),
    };
  });
}

// The full detail of one asset of the user: current position, price + average unit price series,
// aggregate stats (performance %, total fees, first activity, count), account breakdown, and
// recent operations. Throws NOT_FOUND if the user has no operation of this asset.
export async function getAssetDetail(
  deps: Deps,
  actor: Actor,
  input: { assetId: string; period?: Period },
): Promise<AssetDetail> {
  const period: Period = input.period ?? "ALL";
  if (!PERIODS.includes(period))
    throw new CoreError("INVALID_FIELD", `The period must be one of ${PERIODS.join(", ")}.`);
  if (typeof input.assetId !== "string" || input.assetId.trim() === "")
    throw new CoreError("INVALID_FIELD", "The assetId must be the id of an asset.");

  const position = await getPosition(deps, actor, input.assetId);
  const [settings, activeOps, recent, userAccounts] = await Promise.all([
    getSettingsRow(deps.db, actor.userId),
    listActiveOperationsOfAssets(deps.db, actor.userId, [position.asset.id]),
    listOperations(deps, actor, { assetId: position.asset.id, limit: 8 }),
    listAccounts(deps, actor),
  ]);
  const currency = settings?.baseCurrency ?? null;

  const totalFees = activeOps.reduce<Decimal>((sum, op) => sum.plus(D(op.fee)), D("0"));
  const firstActivityAt =
    activeOps.length === 0
      ? null
      : activeOps.reduce((earliest, op) => (Date.parse(op.executedAt) < Date.parse(earliest) ? op.executedAt : earliest), activeOps[0].executedAt);

  const invested = D(position.invested);
  const performancePct =
    position.unrealized !== null && invested.gt(0)
      ? toAmount(D(position.unrealized).div(invested).times(100))
      : null;

  let priceSeries: AssetPriceSeries = { currency, incomplete: false, points: [], summary: null };
  if (activeOps.length > 0) {
    const toDay = utcDay(deps.now().toISOString());
    const firstDay = activeOps.map((o) => utcDay(o.executedAt)).reduce((a, b) => (b < a ? b : a));
    const start = periodStart(period, toDay, firstDay);
    const fromDay = start < firstDay ? firstDay : start;
    if (fromDay <= toDay) {
      const closes =
        currency === null || position.asset.source === "MANUAL"
          ? new Map<string, Amount>()
          : await loadAssetCloses(deps, position.asset.id, currency, fromDay, toDay);
      const computed = computeAssetPriceSeries(activeOps, closes, fromDay, toDay);
      priceSeries = { currency, ...computed };
    }
  }

  const platformOfAccount = new Map(userAccounts.map((a) => [a.id, a.platform.name]));

  return {
    position,
    currency,
    period,
    performancePct,
    totalFees: toAmount(totalFees),
    firstActivityAt,
    operationsCount: activeOps.length,
    priceSeries,
    accounts: computeAccountsBreakdown(position, platformOfAccount),
    recentOperations: recent.operations,
    hasMoreOperations: recent.nextCursor !== null,
  };
}
