// The value series of the portfolio or of one asset (spec 6.6): the value of each UTC day of a
// period, from the operations and the stored closes. Nothing of it is stored. The read uses only
// the stored prices; it does not start a price update (R9).
import { listActiveOperationsOfAssets, listActiveOperationsWithAsset } from "@/db/queries/operation";
import { getLatestPriceRow, listPriceRowsInRange } from "@/db/queries/price";
import { getSettingsRow } from "@/db/queries/settings";
import type { Actor } from "./actor";
import { D, toAmount, type Amount, type Decimal } from "./decimal";
import type { Deps } from "./deps";
import { CoreError } from "./errors";
import { computePositions, type PositionInput } from "./positions";
import { addDays, dayAfter, dayBefore, utcDay } from "./time";

export type Period = "1W" | "1M" | "YTD" | "1Y" | "ALL";

export const PERIODS: readonly Period[] = ["1W", "1M", "YTD", "1Y", "ALL"];

export type ValueSeries = {
  currency: string | null;
  incomplete: boolean; // on a day of the period, an asset with a quantity above 0 had no close
  points: { date: string; value: Amount; change: Amount; changePct: Amount | null }[]; // the change from the first point
  summary: { start: Amount; end: Amount; change: Amount; changePct: Amount | null; high: Amount; low: Amount } | null; // null with no points
};

// The closes of each asset, by asset id, then by UTC day.
export type Closes = Map<string, Map<string, Amount>>;

// The value of each UTC day from fromDay to toDay, both included. The value of a day is the sum,
// for each asset, of the quantity at the end of that UTC day (the rules of computePositions) times
// the close of that day, or the most recent close before it. An asset with a quantity above 0 and
// no close on or before the day adds nothing and sets `incomplete`. Pure: no database, no clock.
export function computeValueSeries(
  operations: PositionInput[],
  closes: Closes,
  fromDay: string,
  toDay: string,
): { points: { date: string; value: Amount }[]; incomplete: boolean } {
  const sortedCloses = new Map(
    [...closes].map(([assetId, byDay]) => [assetId, [...byDay].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))]),
  );
  const points: { date: string; value: Amount }[] = [];
  let incomplete = false;
  for (let day = fromDay; day <= toDay; day = dayAfter(day)) {
    const endOfDay = Date.parse(`${dayAfter(day)}T00:00:00.000Z`);
    const held = operations.filter((o) => Date.parse(o.executedAt) < endOfDay);
    let value = D("0");
    for (const position of computePositions(held)) {
      const quantity = D(position.quantity);
      if (!quantity.gt(0)) continue;
      const close = closeOnOrBefore(sortedCloses.get(position.assetId) ?? [], day);
      if (close === null) {
        incomplete = true;
        continue;
      }
      value = value.plus(quantity.times(D(close)));
    }
    points.push({ date: day, value: toAmount(value) });
  }
  return { points, incomplete };
}

// The close of the most recent day on or before the day, or null. `closes` is sorted by day.
export function closeOnOrBefore(closes: [string, Amount][], day: string): Amount | null {
  let low = 0;
  let high = closes.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (closes[middle][0] <= day) low = middle + 1;
    else high = middle;
  }
  return low === 0 ? null : closes[low - 1][1];
}

// The value series of the period, of the whole portfolio or of one asset (assetId), in the base
// currency of the user. The last day is the current UTC day. The period does not start before the
// UTC day of the first operation that is not void. With no operation, the series has no point.
export async function getValueSeries(deps: Deps, actor: Actor, input: { period: Period; assetId?: string }): Promise<ValueSeries> {
  if (!PERIODS.includes(input?.period))
    throw new CoreError("INVALID_FIELD", `The period must be one of ${PERIODS.join(", ")}.`);
  if (input.assetId !== undefined && typeof input.assetId !== "string")
    throw new CoreError("INVALID_FIELD", "The assetId must be the id of an asset. Read the portfolio to get the asset ids.");

  const userId = actor.userId;
  const currency = (await getSettingsRow(deps.db, userId))?.baseCurrency ?? null;
  // Only the operations of the user: the asset of another user gives no operation.
  const operations: PositionInput[] =
    input.assetId === undefined
      ? await listActiveOperationsWithAsset(deps.db, userId)
      : await listActiveOperationsOfAssets(deps.db, userId, [input.assetId]);
  const empty: ValueSeries = { currency, incomplete: false, points: [], summary: null };
  if (operations.length === 0) return empty;

  const toDay = utcDay(deps.now().toISOString());
  const firstDay = operations.map((o) => utcDay(o.executedAt)).reduce((a, b) => (b < a ? b : a));
  const start = periodStart(input.period, toDay, firstDay);
  const fromDay = start < firstDay ? firstDay : start;
  if (fromDay > toDay) return empty;

  const assetIds = [...new Set(operations.map((o) => o.assetId))];
  const closes: Closes = currency === null ? new Map() : await loadCloses(deps, assetIds, currency, fromDay, toDay);
  // fromDay is on or before toDay, thus the series has a point or more.
  const series = computeValueSeries(operations, closes, fromDay, toDay);
  const values = series.points.map((p) => D(p.value));
  const first = values[0];
  const last = values[values.length - 1];
  const changePct = (change: Decimal) => (first.isZero() ? null : toAmount(change.div(first).times(100)));
  return {
    currency,
    incomplete: series.incomplete,
    points: series.points.map((p, i) => {
      const change = values[i].minus(first);
      return { date: p.date, value: p.value, change: toAmount(change), changePct: changePct(change) };
    }),
    summary: {
      start: toAmount(first),
      end: toAmount(last),
      change: toAmount(last.minus(first)),
      changePct: changePct(last.minus(first)),
      high: toAmount(values.reduce((a, b) => (b.gt(a) ? b : a))),
      low: toAmount(values.reduce((a, b) => (b.lt(a) ? b : a))),
    },
  };
}

// The first day of the period that ends on toDay: 1W is 7 days, 1M 30 days, 1Y 365 days, YTD
// starts on 1 January of the year of toDay, ALL on the day of the first operation.
export function periodStart(period: Period, toDay: string, firstDay: string): string {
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

// The stored closes that the days from fromDay to toDay need: the closes of those days (one query
// for all the assets), and for each asset the most recent close before fromDay.
export async function loadCloses(deps: Deps, assetIds: string[], currency: string, fromDay: string, toDay: string): Promise<Closes> {
  const closes: Closes = new Map(assetIds.map((id) => [id, new Map<string, Amount>()]));
  for (const assetId of assetIds) {
    const before = await getLatestPriceRow(deps.db, assetId, currency, dayBefore(fromDay));
    if (before !== null) closes.get(assetId)!.set(before.date, before.close);
  }
  for (const row of await listPriceRowsInRange(deps.db, assetIds, currency, fromDay, toDay))
    closes.get(row.assetId)!.set(row.date, row.close);
  return closes;
}
