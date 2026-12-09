import { beforeEach, describe, expect, it } from "vitest";
import { addOperations, computeAssetPriceSeries, createAccount, getAssetDetail } from "@/core";
import type { Actor, Amount, OperationInput } from "@/core";
import type { PositionInput } from "@/core/positions";
import { makeTestDeps, makeUser, op, seedPrice, type TestDeps } from "../helpers";

// Each expected value is worked out by hand in its comment.
function operation(type: "BUY" | "SELL", quantity: string, unitPrice: string, executedAt: string, fee = "0"): PositionInput {
  return { assetId: "btc", accountId: "acc1", type, quantity, unitPrice, fee, executedAt };
}

describe("computeAssetPriceSeries", () => {
  it("gives the price and the average cost of each day, and the low and the high of the period", () => {
    // Day 1: BUY 1 @ 100 (fee 10) -> qty 1, cost 110, avg 110.
    // Day 3: BUY 1 @ 150 (fee 0) -> qty 2, cost 260, avg 130.
    // Day 4: SELL 1 @ 180 -> qty 1, avg stays 130.
    const ops = [
      operation("BUY", "1", "100", "2026-01-01T10:00:00.000Z", "10"),
      operation("BUY", "1", "150", "2026-01-03T10:00:00.000Z", "0"),
      operation("SELL", "1", "180", "2026-01-04T12:00:00.000Z", "0"),
    ];
    // Closes: 01-01 = 105, 01-02 = 95, 01-04 = 160 (01-03 falls back to 95).
    const closes = new Map<string, Amount>([
      ["2026-01-01", "105"],
      ["2026-01-02", "95"],
      ["2026-01-04", "160"],
    ]);

    const result = computeAssetPriceSeries(ops, closes, "2026-01-01", "2026-01-04");
    expect(result.incomplete).toBe(false);
    expect(result.points).toEqual([
      { date: "2026-01-01", price: "105", averageCost: "110" },
      { date: "2026-01-02", price: "95", averageCost: "110" },
      { date: "2026-01-03", price: "95", averageCost: "130" },
      { date: "2026-01-04", price: "160", averageCost: "130" },
    ]);
    // start 105, end 160 -> change +55, changePct 55 / 105 * 100 = 52.38095238...
    // min 95, max 160.
    expect(result.summary?.startPrice).toBe("105");
    expect(result.summary?.endPrice).toBe("160");
    expect(result.summary?.change).toBe("55");
    expect(Number(result.summary?.changePct)).toBeCloseTo(52.38095238, 6);
    expect(result.summary?.minPrice).toBe("95");
    expect(result.summary?.maxPrice).toBe("160");
  });

  it("gives no average cost while the quantity is 0, and a new one after the next purchase", () => {
    const ops = [
      operation("BUY", "1", "100", "2026-01-01T10:00:00.000Z"),
      operation("SELL", "1", "120", "2026-01-02T10:00:00.000Z"),
      operation("BUY", "2", "140", "2026-01-04T10:00:00.000Z"),
    ];
    const closes = new Map<string, Amount>([["2026-01-01", "100"], ["2026-01-04", "140"]]);
    const result = computeAssetPriceSeries(ops, closes, "2026-01-01", "2026-01-04");
    expect(result.points.map((p) => p.averageCost)).toEqual(["100", null, null, "140"]);
  });

  it("returns null summary and sets incomplete when held with no closes", () => {
    const ops = [operation("BUY", "1", "100", "2026-01-01T10:00:00.000Z")];
    const result = computeAssetPriceSeries(ops, new Map(), "2026-01-01", "2026-01-02");
    expect(result.incomplete).toBe(true);
    expect(result.summary).toBeNull();
    expect(result.points).toEqual([
      { date: "2026-01-01", price: null, averageCost: "100" },
      { date: "2026-01-02", price: null, averageCost: "100" },
    ]);
  });
});

describe("getAssetDetail", () => {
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

  it("computes performance %, total fees, first activity, price series, and per-account breakdown", async () => {
    for (const [date, close] of [
      ["2026-01-01", "100"],
      ["2026-01-02", "90"],
      ["2026-01-03", "150"],
      ["2026-01-04", "130"],
    ]) {
      await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date, close });
    }
    deps.clock.set("2026-01-04T10:00:00Z");
    const { human } = await makeUser(deps, { baseCurrency: "EUR" });
    const acc1 = await createAccount(deps, human, { platformName: "Kraken", name: "Main" });
    const acc2 = await createAccount(deps, human, { platformName: "Kraken", name: "Vault" });

    // BUY 1 @ 100 (fee 5) in Main on Jan 1; BUY 3 @ 100 (fee 15) in Vault on Jan 3.
    // Total qty = 4, total cost = 105 + 315 = 420 -> avgCost = 105, invested = 420.
    // Price on Jan 4 = 130 -> marketValue = 520, unrealized = +100.
    // Performance % = 100 / 420 * 100 = 23.8095238...
    // Total fees = 20, firstOperationAt = 2026-01-01T10:00:00.000Z, operationsCount = 2.
    // Accounts: Main (1/4 = 25%, invested 105, value 130), Vault (3/4 = 75%, invested 315, value 390).
    const written = await write(
      human,
      op({ accountId: acc1.id, quantity: "1", unitPrice: "100", fee: "5", executedAt: "2026-01-01T10:00:00Z" }),
      op({ accountId: acc2.id, quantity: "3", unitPrice: "100", fee: "15", executedAt: "2026-01-03T10:00:00Z" }),
    );
    const assetId = written.operations[0].asset.id;

    const detail = await getAssetDetail(deps, human, { assetId, period: "ALL" });
    expect(detail.currency).toBe("EUR");
    expect(detail.period).toBe("ALL");
    expect(detail.totalFees).toBe("20");
    expect(detail.firstOperationAt).toBe("2026-01-01T10:00:00.000Z");
    expect(detail.operationsCount).toBe(2);
    expect(detail.position.averageCost).toBe("105");
    expect(detail.position.marketValue).toBe("520");
    expect(detail.position.unrealized).toBe("100");
    expect(Number(detail.performancePct)).toBeCloseTo(23.8095238, 5);
    expect(detail.priceSeries.summary?.minPrice).toBe("90");
    expect(detail.priceSeries.summary?.maxPrice).toBe("150");
    expect(detail.accounts).toEqual([
      { accountId: acc1.id, accountName: "Main", platformName: "Kraken", quantity: "1", invested: "105", marketValue: "130", weight: "25" },
      { accountId: acc2.id, accountName: "Vault", platformName: "Kraken", quantity: "3", invested: "315", marketValue: "390", weight: "75" },
    ]);
    expect(detail.recentOperations).toHaveLength(2);
    expect(detail.hasMoreOperations).toBe(false);
  });

  it("handles a MANUAL asset with no market prices while keeping average cost and metadata", async () => {
    deps.clock.set("2026-01-04T10:00:00Z");
    const { human } = await makeUser(deps, { baseCurrency: "EUR" });
    const acc = await createAccount(deps, human, { platformName: "Kraken", name: "Vault" });
    const written = await write(
      human,
      op({
        accountId: acc.id,
        asset: { source: "MANUAL", symbol: "GOLD", name: "Gold Bar", assetClass: "ETF" },
        quantity: "2",
        unitPrice: "500",
        fee: "10",
        executedAt: "2026-01-02T10:00:00Z",
      }),
    );
    const detail = await getAssetDetail(deps, human, { assetId: written.operations[0].asset.id });
    expect(detail.position.price).toBeNull();
    expect(detail.performancePct).toBeNull();
    expect(detail.priceSeries.summary).toBeNull();
    expect(detail.priceSeries.points.every((p) => p.price === null && p.averageCost === "505")).toBe(true);
    expect(detail.accounts[0]).toMatchObject({ quantity: "2", invested: "1010", marketValue: null, weight: "100" });
  });

  it("gives no amount of an account if an account sold more than it bought", async () => {
    await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date: "2026-01-04", close: "130" });
    deps.clock.set("2026-01-04T10:00:00Z");
    const { human } = await makeUser(deps, { baseCurrency: "EUR" });
    const main = await createAccount(deps, human, { platformName: "Kraken", name: "Main" });
    const vault = await createAccount(deps, human, { platformName: "Kraken", name: "Vault" });
    // Main buys 2 at 100. Vault sells 0.5 that it did not buy: its quantity is -0.5, and the position is 1.5.
    const written = await write(
      human,
      op({ accountId: main.id, quantity: "2", unitPrice: "100", executedAt: "2026-01-01T10:00:00Z" }),
      op({ accountId: vault.id, type: "SELL", quantity: "0.5", unitPrice: "120", executedAt: "2026-01-03T10:00:00Z" }),
    );
    const detail = await getAssetDetail(deps, human, { assetId: written.operations[0].asset.id });
    // 1.5 × 130 = 195. The position has its value, but the tracker cannot say which account holds it:
    // the amounts of each account are not known. They are not 0.
    expect(detail.position).toMatchObject({ quantity: "1.5", marketValue: "195" });
    expect(detail.accounts).toEqual([
      { accountId: main.id, accountName: "Main", platformName: "Kraken", quantity: "2", invested: null, marketValue: null, weight: null },
      { accountId: vault.id, accountName: "Vault", platformName: "Kraken", quantity: "-0.5", invested: null, marketValue: null, weight: null },
    ]);
  });

  it("rejects an invalid period", async () => {
    const { human } = await makeUser(deps, { baseCurrency: "EUR" });
    await expect(getAssetDetail(deps, human, { assetId: "x", period: "2Y" as never })).rejects.toMatchObject({
      code: "INVALID_FIELD",
    });
  });
});
