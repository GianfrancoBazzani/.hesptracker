import { beforeEach, describe, expect, it, vi } from "vitest";
import { addOperations, getPortfolio, getValueSeries, refreshPrices, searchAssets } from "@/core";
import { rawQuery } from "@/db/raw";
import { runTool } from "@/mcp/run-tool";
import { makeAccount, makeAgent, makeTestDeps, makeUser, op, type TestDeps } from "../helpers";

// Multi-provider support (KRAKEN + YAHOO): stocks and ETFs are searchable, validated against the
// user's base currency, priced automatically, included in totals and series, and usable through MCP.
describe("Yahoo Finance assets alongside Kraken assets", () => {
  let deps: TestDeps;

  beforeEach(async () => {
    deps = await makeTestDeps();
    deps.yahoo.current("VOO", "USD", "600", { name: "Vanguard S&P 500 ETF", assetClass: "ETF" });
    deps.yahoo.current("GLD", "USD", "350", { name: "SPDR Gold Shares", assetClass: "ETF" });
  });

  it("searches across both Kraken and Yahoo, and still returns the other provider when one fails", async () => {
    const { human } = await makeUser(deps, { baseCurrency: "USD" });

    expect(await searchAssets(deps, human, { query: "VOO" })).toEqual([
      { source: "YAHOO", symbol: "VOO", name: "Vanguard S&P 500 ETF", assetClass: "ETF" },
    ]);
    expect(await searchAssets(deps, human, { query: "Vanguard" })).toEqual([
      { source: "YAHOO", symbol: "VOO", name: "Vanguard S&P 500 ETF", assetClass: "ETF" },
    ]);

    // Kraken outage does not block Yahoo search.
    deps.prices.failAll();
    expect(await searchAssets(deps, human, { query: "GLD" })).toEqual([
      { source: "YAHOO", symbol: "GLD", name: "SPDR Gold Shares", assetClass: "ETF" },
    ]);
    deps.prices.recover();

    // Yahoo outage does not block Kraken search.
    deps.yahoo.failAll();
    expect(await searchAssets(deps, human, { query: "BTC" })).toEqual([
      { source: "KRAKEN", symbol: "BTC", name: "BTC", assetClass: "CRYPTO" },
    ]);
  });

  it.each([
    ["2026-12-07T21:00:00.000Z", "2026-12-08T10:00:00.000Z"],
    ["2026-12-07T23:59:00.000Z", "2026-12-08T00:01:00.000Z"],
  ])("shows the prior-day quote at %s as stale at %s without refetching it", async (marketTime, now) => {
    const { human } = await makeUser(deps, { baseCurrency: "USD" });
    const accountId = (await makeAccount(deps, human, "Interactive Brokers")).id;
    deps.clock.set(now);
    deps.yahoo.daily("VOO", "USD", { "2026-12-07": "600" });
    const quote = vi.spyOn(deps.yahoo, "getCurrentPrice").mockResolvedValue({
      price: "600",
      at: marketTime,
      name: "Vanguard S&P 500 ETF",
      assetClass: "ETF",
    });
    expect(await addOperations(deps, human, {
      requestId: "stale-quote",
      operations: [op({
        accountId,
        asset: { source: "YAHOO", symbol: "VOO" },
        currency: "USD",
        unitPrice: "600",
        executedAt: "2026-12-08T00:00:00Z",
      })],
    })).toMatchObject({ status: "written" });

    quote.mockClear();
    expect((await getPortfolio(deps, human)).positions[0]).toMatchObject({
      price: "600",
      priceAt: marketTime,
      priceStale: true,
      dayChange: null,
    });
    expect(quote).not.toHaveBeenCalled();

    deps.clock.set("2026-12-08T15:00:00.000Z");
    quote.mockResolvedValue({ price: "605", at: "2026-12-08T14:59:00.000Z" });
    expect((await getPortfolio(deps, human)).positions[0]).toMatchObject({
      price: "605",
      priceAt: "2026-12-08T14:59:00.000Z",
      priceStale: false,
    });
    expect(quote).toHaveBeenCalledTimes(1);
  });

  it("writes YAHOO ETFs with provider name and assetClass, rejects wrong currency, and values mixed portfolios completely", async () => {
    const { userId, human } = await makeUser(deps, { baseCurrency: "USD", timeZone: "UTC" });
    const agent = await makeAgent(deps, userId, "CLA");
    const krakenAcc = (await makeAccount(deps, human, "Kraken")).id;
    const brokerAcc = (await makeAccount(deps, human, "Interactive Brokers")).id;

    // Set up prices: BTC = 90000 (prev day 89000), VOO = 600 (prev trading day Friday 2026-12-04 = 590), GLD = 350 (prev trading day Friday 2026-12-04 = 340).
    // Clock is Monday 2026-12-07T15:00:00Z to also verify weekend/Monday dayChange for ETFs!
    deps.clock.set("2026-12-07T15:00:00.000Z");
    deps.prices.current("BTC", "USD", "90000");
    deps.prices.daily("BTC", "USD", { "2026-12-04": "88000", "2026-12-05": "88500", "2026-12-06": "89000" });
    deps.yahoo.daily("VOO", "USD", { "2026-12-04": "590" });
    deps.yahoo.daily("GLD", "USD", { "2026-12-04": "340" });

    // Record operations via MCP add_operations:
    // - 1 BTC at 80000 (on Sunday 2026-12-06)
    // - 10 VOO at 500 (on Sunday 2026-12-06 — verifies weekend first operation fetches Friday 2026-12-04!)
    // - 20 GLD at 300 (on Friday 2026-12-04)
    const written = await runTool(deps, agent, "add_operations", {
      requestId: "mix-1",
      operations: [
        op({
          accountId: krakenAcc,
          asset: { source: "KRAKEN", symbol: "BTC" },
          quantity: "1",
          unitPrice: "80000",
          currency: "USD",
          executedAt: "2026-12-06T12:00:00Z",
        }),
        op({
          accountId: brokerAcc,
          asset: { source: "YAHOO", symbol: "VOO" },
          quantity: "10",
          unitPrice: "500",
          currency: "USD",
          executedAt: "2026-12-06T12:00:00Z",
        }),
        op({
          accountId: brokerAcc,
          asset: { source: "YAHOO", symbol: "GLD" },
          quantity: "20",
          unitPrice: "300",
          currency: "USD",
          executedAt: "2026-12-04T15:00:00Z",
        }),
      ],
    });
    expect(written.isError).toBeUndefined();

    // Global catalogue has VOO and GLD with their Yahoo names & ETF class and no owner.
    const assets = await rawQuery(deps.db, "SELECT source, symbol, name, asset_class, owner_user_id FROM asset ORDER BY symbol");
    expect(assets).toEqual([
      { source: "KRAKEN", symbol: "BTC", name: "BTC", asset_class: "CRYPTO", owner_user_id: null },
      { source: "YAHOO", symbol: "GLD", name: "SPDR Gold Shares", asset_class: "ETF", owner_user_id: null },
      { source: "YAHOO", symbol: "VOO", name: "Vanguard S&P 500 ETF", asset_class: "ETF", owner_user_id: null },
    ]);

    // Portfolio valuation on Monday 2026-12-07:
    // BTC: 1 * 90000 = 90000, invested 80000, unrealized 10000, dayChange 1*(90000-89000) = 1000
    // GLD: 20 * 350 = 7000, invested 6000, unrealized 1000, dayChange 20*(350-340) = 200 (vs Friday close 340)
    // VOO: 10 * 600 = 6000, invested 5000, unrealized 1000, dayChange 10*(600-590) = 100 (vs Friday close 590)
    // Total marketValue = 103000, invested = 91000, unrealized = 12000, dayChange = 1300, incomplete = false!
    const portfolio = await getPortfolio(deps, human);
    expect(portfolio.totals).toMatchObject({
      marketValue: "103000",
      invested: "91000",
      unrealized: "12000",
      dayChange: "1300",
      incomplete: false,
    });
    expect(portfolio.positions.map((p) => [p.asset.symbol, p.marketValue, p.dayChange])).toEqual([
      ["BTC", "90000", "1000"],
      ["GLD", "7000", "200"],
      ["VOO", "6000", "100"],
    ]);

    // Value series covers Dec 4..Dec 7 completely (even though VOO was bought on Sunday Dec 6).
    const series = await getValueSeries(deps, human, { period: "ALL" });
    expect(series.incomplete).toBe(false);
    // Dec 4: 20 GLD * 340 = 6800
    // Dec 5: 20 GLD * 340 = 6800
    // Dec 6: 20 GLD * 340 (6800) + 10 VOO * 590 (5900) + 1 BTC * 89000 (89000) = 101700
    // Dec 7: 20 GLD * 350 (7000) + 10 VOO * 600 (6000) + 1 BTC * 90000 (90000) = 103000
    expect(series.points.map((pt) => [pt.date, pt.value])).toEqual([
      ["2026-12-04", "6800"],
      ["2026-12-05", "6800"],
      ["2026-12-06", "101700"],
      ["2026-12-07", "103000"],
    ]);

    // Background refreshPrices updates BOTH Kraken and Yahoo open positions.
    deps.prices.current("BTC", "USD", "91000");
    deps.yahoo.current("VOO", "USD", "605", { name: "Vanguard S&P 500 ETF", assetClass: "ETF" });
    deps.yahoo.current("GLD", "USD", "355", { name: "SPDR Gold Shares", assetClass: "ETF" });
    expect(await refreshPrices(deps, {})).toEqual({ updated: 3, failed: 0 });
    expect((await getPortfolio(deps, human)).totals.marketValue).toBe("104150"); // 91000 + 6050 + 7100

    // A EUR user trying to add USD-only VOO as YAHOO gets UNKNOWN_SYMBOL.
    const eurUser = await makeUser(deps, { baseCurrency: "EUR" });
    const eurAcc = (await makeAccount(deps, eurUser.human, "Trade Republic")).id;
    const rejected = await addOperations(deps, eurUser.human, {
      requestId: "eur-1",
      operations: [
        op({
          accountId: eurAcc,
          asset: { source: "YAHOO", symbol: "VOO" },
          quantity: "1",
          unitPrice: "500",
          currency: "EUR",
          executedAt: "2026-12-04T15:00:00Z",
        }),
      ],
    });
    expect(rejected).toMatchObject({ status: "rejected", errors: [{ index: 0, code: "UNKNOWN_SYMBOL" }] });
  });
});
