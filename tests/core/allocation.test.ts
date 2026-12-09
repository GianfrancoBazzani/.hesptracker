import { beforeEach, describe, expect, it } from "vitest";
import { addOperations, computeAllocation, createAccount, getAllocation, getPortfolio } from "@/core";
import type { AccountView, Actor, AllocationGroup, OperationInput, Portfolio, PositionView } from "@/core";
import { positionOf } from "../fixtures/views";
import { makeTestDeps, makeUser, op, seedPrice, type TestDeps } from "../helpers";

// The label, the value, the weight, and the count of the positions of each row of a list.
const rows = (group: AllocationGroup) => group.rows.map((r) => [r.label, r.value, r.weight, r.positions]);

// The allocation of the portfolio (allocation design, section 5). Each expected value is worked out
// by hand in its comment. The clock is at 2026-12-08T10:00:00Z.
describe("the allocation of a stored portfolio", () => {
  let deps: TestDeps;
  let human: Actor;
  let requests = 0;

  beforeEach(async () => {
    deps = await makeTestDeps();
    ({ human } = await makeUser(deps, { timeZone: "Europe/Madrid", baseCurrency: "EUR" }));
  });

  async function write(...operations: OperationInput[]) {
    const result = await addOperations(deps, human, { requestId: `req-${++requests}`, operations });
    if (result.status !== "written") throw new Error(`The write gave ${JSON.stringify(result)}`);
  }
  const account = (name: string, platformName: string) => createAccount(deps, human, { name, platformName });
  // A close of the current day, fetched now: the read starts no price update.
  const price = (symbol: string, close: string) =>
    seedPrice(deps, { source: "KRAKEN", symbol, currency: "EUR", date: "2026-12-08", close, fetchedAt: deps.now().toISOString() });

  it("gives each class, asset, and account, for the two bases and for one account", async () => {
    const main = await account("Main", "Kraken");
    const broker = await account("Broker", "Trade Republic");
    const vault = await account("Vault", "Swissquote");
    await account("Empty", "Swissquote");
    const eth = { source: "KRAKEN", symbol: "ETH" } as const;
    const acme = { source: "MANUAL", symbol: "ACME", name: "Acme Corp", assetClass: "STOCK" } as const;
    const beta = { source: "MANUAL", symbol: "BETA", name: "Beta Fund", assetClass: "stock" } as const;
    // BTC: 2 at 18000 in Main and 1 at 24000 in Broker: the cost is 60000 for 3, thus the average cost is 20000.
    // ETH: 10 at 3000 in Main = 30000. ACME: 100 at 50 in Broker = 5000. BETA: 10 at 500 in Vault = 5000.
    await write(
      op({ accountId: main.id, quantity: "2", unitPrice: "18000" }),
      op({ accountId: broker.id, quantity: "1", unitPrice: "24000", executedAt: "2026-12-02T10:00:00Z" }),
      op({ accountId: main.id, asset: eth, quantity: "10", unitPrice: "3000" }),
      op({ accountId: broker.id, asset: acme, quantity: "100", unitPrice: "50" }),
      op({ accountId: vault.id, asset: beta, quantity: "10", unitPrice: "500" }),
    );
    await price("BTC", "25000");
    await price("ETH", "2500");
    const portfolio = await getPortfolio(deps, human);

    // Market value: BTC 3 × 25000 = 75000 (Main 50000, Broker 25000), ETH 10 × 2500 = 25000. The total is 100000.
    const market = await getAllocation(deps, human, { basis: "MARKET" });
    expect(market).toMatchObject({ currency: "EUR", basis: "MARKET", scope: null, total: "100000", positions: 2, unassigned: [], stale: false });
    expect(market.total).toBe(portfolio.totals.marketValue);
    expect(rows(market.byAsset)).toEqual([["BTC", "75000", "75", 1], ["ETH", "25000", "25", 1]]);
    expect(rows(market.byClass)).toEqual([["CRYPTO", "100000", "100", 2]]);
    expect(market.byClass.rows[0].detail).toBe("BTC, ETH"); // the symbols of the class, the largest first
    // Empty holds nothing: 0. Vault holds only BETA, which has no price: its value is unknown, not 0.
    expect(rows(market.byAccount)).toEqual([["Main", "75000", "75", 2], ["Broker", "25000", "25", 1], ["Empty", "0", "0", 0], ["Vault", null, null, 0]]);
    expect(market.byAccount.rows.map((r) => r.detail)).toEqual(["Kraken", "Trade Republic", "Swissquote", "Swissquote"]);
    expect(market.byAccount.rows[0].key).toBe(main.id);
    // By platform: Swissquote has the accounts Vault and Empty, and only BETA, which has no price.
    expect(rows(market.byPlatform)).toEqual([["Kraken", "75000", "75", 2], ["Trade Republic", "25000", "25", 1], ["Swissquote", null, null, 0]]);
    // No silent gap: the positions with no price are named, with their invested amount (5000 + 5000).
    expect(market.unpriced).toEqual({ count: 2, symbols: ["ACME", "BETA"], invested: "10000" });

    // Invested: BTC 60000 (Main 60000 × 2 ÷ 3 = 40000, Broker 20000), ETH 30000, ACME 5000, BETA 5000. The total is 100000.
    const invested = await getAllocation(deps, human, { basis: "INVESTED" });
    expect(invested).toMatchObject({ basis: "INVESTED", total: "100000", positions: 4, stale: false });
    expect(invested.total).toBe(portfolio.totals.invested);
    expect(rows(invested.byAsset)).toEqual([["BTC", "60000", "60", 1], ["ETH", "30000", "30", 1], ["ACME", "5000", "5", 1], ["BETA", "5000", "5", 1]]);
    expect(rows(invested.byClass)).toEqual([["CRYPTO", "90000", "90", 2], ["STOCK", "10000", "10", 2]]); // STOCK and stock are one class
    expect(invested.byClass.rows.map((r) => r.detail)).toEqual(["BTC, ETH", "ACME, BETA"]); // ACME and BETA have the same value: the symbol gives the sequence
    // Main 40000 + 30000, Broker 20000 + 5000, Vault 5000.
    expect(rows(invested.byAccount)).toEqual([["Main", "70000", "70", 2], ["Broker", "25000", "25", 2], ["Vault", "5000", "5", 1], ["Empty", "0", "0", 0]]);
    expect(rows(invested.byPlatform)).toEqual([["Kraken", "70000", "70", 2], ["Trade Republic", "25000", "25", 2], ["Swissquote", "5000", "5", 1]]);
    expect(invested.unpriced).toEqual(market.unpriced);

    // With no basis: ACME and BETA hold 10000 of the 100000 invested, thus the basis is the market value.
    expect(await getAllocation(deps, human, {})).toEqual(market);

    // One account: its classes and its assets, and always all the accounts.
    const ofBroker = await getAllocation(deps, human, { basis: "MARKET", accountId: broker.id });
    expect(ofBroker).toMatchObject({ scope: { accountId: broker.id, accountName: "Broker", platformName: "Trade Republic" }, total: "25000", positions: 1 });
    expect(rows(ofBroker.byAsset)).toEqual([["BTC", "25000", "100", 1]]);
    expect(rows(ofBroker.byClass)).toEqual([["CRYPTO", "25000", "100", 1]]);
    expect(ofBroker.byAccount).toEqual(market.byAccount);
    expect(ofBroker.byPlatform).toEqual(market.byPlatform);
    expect(ofBroker.unpriced).toEqual({ count: 1, symbols: ["ACME"], invested: "5000" });
    // Broker by invested amount: BTC 20000 and ACME 5000 of 25000.
    expect(rows((await getAllocation(deps, human, { basis: "INVESTED", accountId: broker.id })).byAsset)).toEqual([["BTC", "20000", "80", 1], ["ACME", "5000", "20", 1]]);
    expect(await getAllocation(deps, human, { basis: "MARKET", accountId: vault.id })).toMatchObject({
      total: "0", positions: 0, byAsset: { rows: [] }, byClass: { rows: [] }, unpriced: { count: 1, symbols: ["BETA"], invested: "5000" },
    });

    await expect(getAllocation(deps, human, { basis: "COST" as never })).rejects.toMatchObject({ code: "INVALID_FIELD" });
    await expect(getAllocation(deps, human, { accountId: "absent" })).rejects.toMatchObject({ code: "ACCOUNT_NOT_FOUND" });
  });

  it("puts a position in no account if an account sold more of it than it bought", async () => {
    const main = await account("Main", "Kraken");
    const broker = await account("Broker", "Trade Republic");
    await account("Empty", "Swissquote");
    // Main buys 2 BTC at 20000. Broker sells 0.5 BTC that it did not buy: its quantity is -0.5.
    await write(
      op({ accountId: main.id, quantity: "2", unitPrice: "20000" }),
      op({ accountId: broker.id, type: "SELL", quantity: "0.5", unitPrice: "22000", executedAt: "2026-12-03T10:00:00Z" }),
    );
    await price("BTC", "25000");

    // 1.5 BTC × 25000 = 37500. Each position has a price, thus the basis is the market value.
    const a = await getAllocation(deps, human, {});
    expect(a).toMatchObject({ basis: "MARKET", total: "37500", positions: 1, unassigned: ["BTC"] });
    expect(a.total).toBe((await getPortfolio(deps, human)).totals.marketValue);
    // Main or Broker holds the BTC, and the tracker cannot say which: the value of each is unknown, not 0.
    // Empty has no operation: its value is 0.
    expect(rows(a.byAccount)).toEqual([["Not assigned", "37500", "100", 1], ["Empty", "0", "0", 0], ["Broker", null, null, 0], ["Main", null, null, 0]]);
    expect(a.byAccount.rows[0]).toMatchObject({ key: "UNASSIGNED", detail: null });
    expect(rows(a.byPlatform)).toEqual([["Not assigned", "37500", "100", 1], ["Swissquote", "0", "0", 0], ["Kraken", null, null, 0], ["Trade Republic", null, null, 0]]);
    expect(rows(a.byAsset)).toEqual([["BTC", "37500", "100", 1]]);
    // The position is in no list of an account.
    expect(await getAllocation(deps, human, { accountId: main.id })).toMatchObject({ total: "0", positions: 0, byAsset: { rows: [] }, unassigned: ["BTC"] });
    // Invested: 1.5 × the average cost 20000 = 30000.
    expect(await getAllocation(deps, human, { basis: "INVESTED" })).toMatchObject({ total: "30000", byAccount: { rows: [{ key: "UNASSIGNED", value: "30000" }, {}, {}, {}] } });
  });
});

// The pure function, with positions made by hand. positionOf gives a position of 2 units in the
// account acc-1, with the invested amount 200 and the market value 300.
describe("computeAllocation", () => {
  const main: AccountView = { id: "acc-1", name: "Main", platform: { id: "plat-1", name: "Kraken", slug: "kraken" } };
  const broker: AccountView = { id: "acc-2", name: "Broker", platform: { id: "plat-2", name: "Trade Republic", slug: "trade-republic" } };
  // computeAllocation does not read the totals of the portfolio.
  const portfolioOf = (positions: PositionView[]): Portfolio => ({
    currency: "EUR", asOf: "2026-12-08T10:00:00.000Z", positions,
    totals: { marketValue: "0", invested: "0", unrealized: "0", realized: "0", dayChange: "0", dayChangePct: null, incomplete: false },
  });

  it("splits the invested amount of a position by the quantity of each account, with no rounding loss", () => {
    // A BUY of 1 at 1 with a fee of 1 in Main, and a BUY of 2 at 1 in Broker: the cost is 4 for 3 units.
    // The average cost of the position is rounded: 3 × 1.333333333333333333 = 3.999999999999999999, not 4.
    const position = positionOf("FEE", {
      quantity: "3", averageCost: "1.333333333333333333", invested: "4",
      byAccount: [{ accountId: "acc-2", accountName: "Broker", quantity: "2" }, { accountId: "acc-1", accountName: "Main", quantity: "1" }],
    });
    const a = computeAllocation(portfolioOf([position]), [main, broker], { basis: "INVESTED" });
    expect(a.total).toBe("4");
    expect(a.byAsset.rows[0].value).toBe("4");
    expect(a.byAccount.rows.map((r) => [r.label, r.value, r.weight])).toEqual([
      ["Broker", "2.666666666666666667", "66.666666666666666667"], // 4 × 2 ÷ 3
      ["Main", "1.333333333333333333", "33.333333333333333333"], // 4 × 1 ÷ 3
    ]);
  });

  it("gives the row Other for the rows after row seven, only with more than eight rows", () => {
    const values = ["30", "20", "15", "10", "8", "7", "5", "3", "2"]; // the sum is 100
    const positions = values.map((invested, i) => positionOf(`S${i + 1}`, { invested }));
    const nine = computeAllocation(portfolioOf(positions), [main], { basis: "INVESTED" });
    expect(nine.byAsset.rows).toHaveLength(9);
    expect(nine.byAsset.rows[6]).toMatchObject({ label: "S7", value: "5", weight: "5" });
    expect(nine.byAsset.other).toEqual({ count: 2, value: "5", weight: "5" }); // 3 + 2
    const eight = computeAllocation(portfolioOf(positions.slice(0, 8)), [main], { basis: "INVESTED" });
    expect(eight.byAsset.rows).toHaveLength(8);
    expect(eight.byAsset.other).toBeNull();
  });

  it("makes one group of two classes that differ only in case and spaces", () => {
    const manual = (symbol: string, assetClass: string) =>
      positionOf(symbol, { asset: { id: `asset-${symbol}`, source: "MANUAL", symbol, name: symbol, assetClass } });
    const a = computeAllocation(portfolioOf([manual("ACME", "STOCK"), manual("BETA", " stock ")]), [main], { basis: "INVESTED" });
    expect(a.byClass.rows).toEqual([{ key: "STOCK", label: "STOCK", detail: "ACME, BETA", value: "400", weight: "100", positions: 2 }]);
    // A space and an underscore are the same separator: "Real Estate" and "REAL_ESTATE" are one class.
    const b = computeAllocation(portfolioOf([manual("ACME", "Real Estate"), manual("BETA", "REAL_ESTATE")]), [main], { basis: "INVESTED" });
    expect(b.byClass.rows).toEqual([{ key: "REAL_ESTATE", label: "REAL_ESTATE", detail: "ACME, BETA", value: "400", weight: "100", positions: 2 }]);
  });

  it("adds the accounts of one platform, and counts an asset in two of its accounts one time", () => {
    const second: AccountView = { id: "acc-3", name: "Second", platform: main.platform };
    const inBoth = positionOf("ETH", { byAccount: [{ accountId: "acc-1", accountName: "Main", quantity: "1" }, { accountId: "acc-3", accountName: "Second", quantity: "1" }] });
    const inBroker = positionOf("SOL", { byAccount: [{ accountId: "acc-2", accountName: "Broker", quantity: "2" }] });
    // Each position has the invested amount 200. Main: BTC 200 and half of ETH 100. Second: half of ETH 100. Broker: SOL 200.
    const a = computeAllocation(portfolioOf([positionOf("BTC"), inBoth, inBroker]), [main, broker, second], { basis: "INVESTED" });
    expect(rows(a.byAccount)).toEqual([["Main", "300", "50", 2], ["Broker", "200", "33.333333333333333333", 1], ["Second", "100", "16.666666666666666667", 1]]);
    // Kraken has Main and Second: 300 + 100 = 400 of 600, and the two assets BTC and ETH.
    expect(rows(a.byPlatform)).toEqual([["Kraken", "400", "66.666666666666666667", 2], ["Trade Republic", "200", "33.333333333333333333", 1]]);
    expect(a.byPlatform.rows.map((r) => [r.key, r.detail])).toEqual([["plat-1", null], ["plat-2", null]]);
  });

  it("keeps the known value of an account that is also an account of a position with no account", () => {
    // BTC: Main has 2.5 and Broker has -0.5, thus the position (2 units, market value 300) has no account.
    // ETH (market value 300) is in Main. Main shows its ETH, and the value of Broker is unknown.
    const oversold = positionOf("BTC", { byAccount: [{ accountId: "acc-1", accountName: "Main", quantity: "2.5" }, { accountId: "acc-2", accountName: "Broker", quantity: "-0.5" }] });
    const a = computeAllocation(portfolioOf([oversold, positionOf("ETH")]), [main, broker], { basis: "MARKET" });
    expect(a).toMatchObject({ total: "600", unassigned: ["BTC"] });
    expect(rows(a.byAccount)).toEqual([["Main", "300", "50", 1], ["Not assigned", "300", "50", 1], ["Broker", null, null, 0]]);
    expect(rows(a.byPlatform)).toEqual([["Kraken", "300", "50", 1], ["Not assigned", "300", "50", 1], ["Trade Republic", null, null, 0]]);
  });

  it("selects the basis of a request with no basis by the larger part of the invested amount", () => {
    // A position with no price, with the given invested amount. BTC has a price and the invested amount 200.
    const manual = (invested: string, accountId = "acc-1") => positionOf("ACME", {
      asset: { id: "asset-ACME", source: "MANUAL", symbol: "ACME", name: "Acme Corp", assetClass: "EQUITY" },
      invested, price: null, marketValue: null, byAccount: [{ accountId, accountName: "An account", quantity: "2" }],
    });
    const basisOf = (...positions: PositionView[]) => computeAllocation(portfolioOf(positions), [main, broker]).basis;
    expect(basisOf(positionOf("BTC"))).toBe("MARKET"); // each position has a price
    expect(basisOf(positionOf("BTC"), manual("200"))).toBe("MARKET"); // 200 of 400 have no price: not more than half
    expect(basisOf(positionOf("BTC"), manual("201"))).toBe("INVESTED"); // 201 of 401 have no price
    expect(basisOf(manual("50"))).toBe("INVESTED"); // no position has a price
    // The rule uses all the accounts: Main holds only BTC, but the basis is the basis of all the accounts.
    const portfolio = portfolioOf([positionOf("BTC"), manual("201", "acc-2")]);
    expect(computeAllocation(portfolio, [main, broker], { accountId: "acc-1" })).toMatchObject({ basis: "INVESTED", total: "200", unpriced: null });
    // A basis of the input is not changed.
    expect(computeAllocation(portfolio, [main, broker], { basis: "MARKET" })).toMatchObject({
      basis: "MARKET", total: "300", unpriced: { count: 1, symbols: ["ACME"], invested: "201" },
    });
  });

  it("says that a price is stale, only for the market value", () => {
    const stale = portfolioOf([positionOf("BTC", { priceStale: true })]);
    expect(computeAllocation(stale, [main], { basis: "MARKET" })).toMatchObject({ total: "300", stale: true, unpriced: null });
    expect(computeAllocation(stale, [main], { basis: "INVESTED" })).toMatchObject({ total: "200", stale: false });
  });

  it("gives an empty allocation for no position, and leaves out a position with the quantity 0", () => {
    const group = { rows: [], other: null };
    expect(computeAllocation(portfolioOf([]), [])).toMatchObject({
      basis: "MARKET", total: "0", positions: 0, byClass: group, byAsset: group, byAccount: group, byPlatform: group, unpriced: null, unassigned: [], stale: false,
    });
    // A sale of more than the held quantity leaves a position with the quantity 0 and no account (core design 6.6).
    const sold = positionOf("DOT", { quantity: "0", invested: "0", price: null, marketValue: null, historyIncomplete: true, byAccount: [] });
    const a = computeAllocation(portfolioOf([sold]), [main], { basis: "INVESTED" });
    expect(a).toMatchObject({ total: "0", positions: 0, byAsset: group, unpriced: null, unassigned: [] });
    expect(rows(a.byAccount)).toEqual([["Main", "0", null, 0]]); // the total of the list is 0, thus no weight
  });
});
