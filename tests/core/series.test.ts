import { beforeEach, describe, expect, it } from "vitest";
import { addOperations, computeValueSeries, getValueSeries } from "@/core";
import type { Actor, Amount, OperationInput, Period } from "@/core";
import type { PositionInput } from "@/core/positions";
import { makeAccount, makeTestDeps, makeUser, op, seedPrice, type TestDeps } from "../helpers";

// The value series of the portfolio (spec 6.6). Each expected value is worked out by hand in its comment.
function operation(type: "BUY" | "SELL", quantity: string, executedAt: string, assetId = "btc"): PositionInput {
  return { assetId, accountId: "acc1", type, quantity, unitPrice: "100", fee: "0", executedAt };
}

// BUY 1 BTC on 2026-01-01 and BUY 1 BTC on 2026-01-03.
const ops = [operation("BUY", "1", "2026-01-01T10:00:00.000Z"), operation("BUY", "1", "2026-01-03T10:00:00.000Z")];
// Closes of BTC: 01-01 = 100, 01-02 = 110, 01-04 = 120; no close on 01-03.
const closes = new Map<string, Map<string, Amount>>([
  ["btc", new Map([["2026-01-01", "100"], ["2026-01-02", "110"], ["2026-01-04", "120"]])],
]);
// An asset with no close at all (a MANUAL asset has no price).
const manualBuy = operation("BUY", "10", "2026-01-02T10:00:00.000Z", "acme");
const sellOneOnJan4 = operation("SELL", "1", "2026-01-04T12:00:00.000Z");

describe("computeValueSeries", () => {
  it("values each UTC day with the quantity at the end of the day and the close of the day or of the day before", () => {
    expect(computeValueSeries(ops, closes, "2026-01-01", "2026-01-04")).toEqual({
      incomplete: false,
      points: [
        { date: "2026-01-01", value: "100" }, // 1 × 100
        { date: "2026-01-02", value: "110" }, // 1 × 110
        { date: "2026-01-03", value: "220" }, // 2 × the close of the day before (110)
        { date: "2026-01-04", value: "240" }, // 2 × 120
      ],
    });
  });

  it("adds nothing for an asset with no close and sets the flag", () => {
    expect(computeValueSeries([...ops, manualBuy], closes, "2026-01-04", "2026-01-04")).toEqual({
      incomplete: true,
      points: [{ date: "2026-01-04", value: "240" }],
    });
  });

  it("does not set the flag for an asset with no close whose quantity is 0", () => {
    const sold = [...ops, manualBuy, operation("SELL", "10", "2026-01-03T10:00:00.000Z", "acme")];
    expect(computeValueSeries(sold, closes, "2026-01-04", "2026-01-04")).toEqual({
      incomplete: false,
      points: [{ date: "2026-01-04", value: "240" }],
    });
  });

  it("uses the quantity at the end of the day: a sale at 12:00 decreases the value of that day", () => {
    // 2 − 1 = 1 BTC at the end of 2026-01-04: 1 × 120.
    expect(computeValueSeries([...ops, sellOneOnJan4], closes, "2026-01-04", "2026-01-04").points[0].value).toBe("120");
  });
});

describe("getValueSeries", () => {
  let deps: TestDeps;
  let requests = 0;

  beforeEach(async () => {
    deps = await makeTestDeps();
  });

  async function write(actor: Actor, ...operations: OperationInput[]) {
    const result = await addOperations(deps, actor, { requestId: `req-${++requests}`, operations });
    if (result.status !== "written") throw new Error(`The write gave ${JSON.stringify(result)}`);
    return result;
  }

  it("gives the points of the period with their change, and the summary, from the stored closes only", async () => {
    for (const [date, close] of [["2026-01-01", "100"], ["2026-01-02", "110"], ["2026-01-04", "120"]])
      await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date, close });
    deps.clock.set("2026-01-04T10:00:00Z");
    const { human } = await makeUser(deps, { baseCurrency: "EUR" });
    const accountId = (await makeAccount(deps, human)).id;
    await write(
      human,
      op({ accountId, quantity: "1", unitPrice: "100", executedAt: "2026-01-01T10:00:00Z" }),
      op({ accountId, quantity: "1", unitPrice: "100", executedAt: "2026-01-03T10:00:00Z" }),
    );
    // Another user holds ETH: its asset is not an asset of this user.
    const other = await makeUser(deps, { baseCurrency: "EUR" });
    const otherAccountId = (await makeAccount(deps, other.human)).id;
    const eth = await write(other.human, op({ accountId: otherAccountId, asset: { source: "KRAKEN", symbol: "ETH" }, executedAt: "2026-01-02T10:00:00Z" }));
    const ethId = eth.operations[0].asset.id;
    const callsBefore = deps.prices.calls.length;

    const all = await getValueSeries(deps, human, { period: "ALL" });
    expect(all.currency).toBe("EUR");
    expect(all.incomplete).toBe(false);
    expect(all.points).toHaveLength(4);
    expect(all.points[0]).toEqual({ date: "2026-01-01", value: "100", change: "0", changePct: "0" });
    // From 100 to 240: change 140, 140 ÷ 100 × 100 = 140 %.
    expect(all.points[3]).toEqual({ date: "2026-01-04", value: "240", change: "140", changePct: "140" });
    expect(all.summary).toEqual({ start: "100", end: "240", change: "140", changePct: "140", high: "240", low: "100" });
    // The period does not start before the first operation.
    expect((await getValueSeries(deps, human, { period: "1W" })).points).toHaveLength(4);

    deps.clock.set("2026-01-20T10:00:00Z");
    const week = await getValueSeries(deps, human, { period: "1W" });
    // 7 points, each 2 × the close of 2026-01-04 (120) = 240.
    expect(week.points.map((pt) => pt.date)).toEqual([
      "2026-01-14",
      "2026-01-15",
      "2026-01-16",
      "2026-01-17",
      "2026-01-18",
      "2026-01-19",
      "2026-01-20",
    ]);
    expect(week.points.every((pt) => pt.value === "240")).toBe(true);
    // No operation of that asset for this user: an empty series, never the data of the other user.
    expect(await getValueSeries(deps, human, { period: "ALL", assetId: ethId })).toMatchObject({ points: [], summary: null });
    // A period that is not in the list is an error, not an empty series.
    await expect(getValueSeries(deps, human, { period: "2W" as Period })).rejects.toMatchObject({ code: "INVALID_FIELD" });
    // The read uses the stored prices only (R9): no call of the provider.
    expect(deps.prices.calls.slice(callsBefore)).toEqual([]);
  });
});
