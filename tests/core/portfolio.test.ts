import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addOperations,
  getContext,
  getPortfolio,
  getPosition,
  markActivityReviewed,
  refreshPrices,
  restoreOperation,
  undoActivity,
  voidOperation,
} from "@/core";
import type { Actor, OperationInput } from "@/core";
import { READ_REFRESH_BUDGET_MS } from "@/core/limits";
import { rawQuery } from "@/db/raw";
import { makeAccount, makeAgent, makeTestDeps, makeUser, op, seedPrice, type TestDeps } from "../helpers";

// The price update (spec 8.3) and the reads of the portfolio and of one position (spec 6.6). Each
// expected value is worked out by hand in its comment. The clock starts at 2026-12-08T10:00:00Z.
describe("the price update and the portfolio reads", () => {
  let deps: TestDeps;
  let requests = 0;

  beforeEach(async () => {
    deps = await makeTestDeps();
  });

  // A call with a new request id, that must write.
  async function write(actor: Actor, ...operations: OperationInput[]) {
    const result = await addOperations(deps, actor, { requestId: `req-${++requests}`, operations });
    if (result.status !== "written") throw new Error(`The write gave ${JSON.stringify(result)}`);
    return result;
  }

  // The stored closes of the asset in the currency, by day.
  async function storedCloses(assetId: string, currency: string): Promise<Record<string, string>> {
    const rows = await rawQuery(deps.db, "SELECT date, close FROM price WHERE asset_id = ? AND currency = ? ORDER BY date", [
      assetId,
      currency,
    ]);
    return Object.fromEntries(rows.map((row) => [String(row.date), String(row.close)]));
  }

  it("updates the prices, reads the portfolio and a position, and gives the context", async () => {
    // refreshPrices: the user holds 1 SOL since 2026-12-05; the fake knows SOL, but has no daily SOL prices at the write.
    const otherUser = await makeUser(deps, { timeZone: "Europe/Madrid" });
    const otherAccountId = (await makeAccount(deps, otherUser.human)).id;
    deps.prices.current("SOL", "EUR", "50");
    const sol = await write(
      otherUser.human,
      op({ accountId: otherAccountId, asset: { source: "KRAKEN", symbol: "SOL" }, quantity: "1", unitPrice: "45", executedAt: "2026-12-05T10:00:00Z" }),
    );
    const solId = sol.operations[0].asset.id;
    deps.prices.daily("SOL", "EUR", { "2026-12-05": "47", "2026-12-06": "48", "2026-12-07": "49" });
    // Fetched before the end of its day: not complete, thus the update gets that day again.
    await seedPrice(deps, { source: "KRAKEN", symbol: "SOL", currency: "EUR", date: "2026-12-06", close: "1", fetchedAt: "2026-12-06T09:00:00.000Z" });
    expect(await refreshPrices(deps, {})).toEqual({ updated: 1, failed: 0 });
    // With no complete day, the daily prices start on the day before the first operation.
    expect(deps.prices.calls).toContain("getDailyPrices:SOL/EUR:2026-12-04");
    expect(await storedCloses(solId, "EUR")).toEqual({ "2026-12-05": "47", "2026-12-06": "48", "2026-12-07": "49", "2026-12-08": "50" });
    // Now each past day is complete (fetched on 2026-12-08), thus the next update gets the current price only.
    const callsBefore = deps.prices.calls.length;
    deps.prices.failNext();
    expect(await refreshPrices(deps, {})).toEqual({ updated: 0, failed: 1 }); // a failure does not throw
    expect(deps.prices.calls.slice(callsBefore)).toEqual(["getCurrentPrice:SOL/EUR"]);
    expect(deps.logLines.some((line) => line.includes('"level":"error"') && line.includes('"symbol":"SOL"'))).toBe(true);

    // The portfolio of a second user: 2 BTC at 30000 (fee 0) from the agent; 10 ACME (MANUAL) at 5 and 1 ETH at 2000 from the human.
    const { userId, human } = await makeUser(deps, { timeZone: "Europe/Madrid" });
    const agent = await makeAgent(deps, userId);
    const accountId = (await makeAccount(deps, human)).id;
    const btcWrite = await write(agent, op({ accountId, quantity: "2", unitPrice: "30000", fee: "0" }));
    await write(
      human,
      op({ accountId, asset: { source: "MANUAL", symbol: "ACME", name: "Acme Corp", assetClass: "STOCK" }, quantity: "10", unitPrice: "5", executedAt: "2026-12-03T10:00:00Z" }),
      op({ accountId, asset: { source: "KRAKEN", symbol: "ETH" }, quantity: "1", unitPrice: "2000", executedAt: "2026-12-02T10:00:00Z" }),
    );
    // Stored closes: BTC 2026-12-07 = 39000 (complete) and 2026-12-08 = 40000; ETH 2026-12-08 = 2500 only.
    // The rows of 2026-12-08 are fetched now, thus they are fresh and the read starts no update.
    const now = deps.now().toISOString();
    await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date: "2026-12-07", close: "39000" });
    await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date: "2026-12-08", close: "40000", fetchedAt: now });
    await seedPrice(deps, { source: "KRAKEN", symbol: "ETH", currency: "EUR", date: "2026-12-08", close: "2500", fetchedAt: now });

    const p = await getPortfolio(deps, human);
    expect(p.currency).toBe("EUR");
    expect(p.positions.map((x) => x.asset.symbol)).toEqual(["BTC", "ETH", "ACME"]); // by market value; no price last
    expect(p.positions[0]).toMatchObject({
      quantity: "2",
      averageCost: "30000",
      invested: "60000", // 2 × 30000
      price: "40000",
      priceAt: now,
      priceStale: false,
      marketValue: "80000", // 2 × 40000
      unrealized: "20000", // 80000 − 60000
      dayChange: "2000", // 2 × (40000 − 39000)
      dayChangePct: "2.564102564102564103", // 2000 ÷ (2 × 39000) × 100
      weight: "96.969696969696969697", // 80000 ÷ 82500 × 100
      realized: "0",
      historyIncomplete: false,
      unreviewed: true, // the write of the agent has no review
      byAccount: [{ accountId, accountName: "Main", quantity: "2" }],
    });
    expect(p.positions[1]).toMatchObject({
      marketValue: "2500", // 1 × 2500
      unrealized: "500", // 2500 − 2000
      dayChange: null, // no close of the day before
      dayChangePct: null,
      unreviewed: false, // the write of the human has no mark
    });
    expect(p.positions[2]).toMatchObject({
      quantity: "10",
      invested: "50", // 10 × 5
      price: null, // a MANUAL asset has no price
      priceAt: null,
      marketValue: null,
      weight: null,
      dayChange: null,
      dayChangePct: null,
      unrealized: null,
    });
    expect(p.totals).toEqual({
      marketValue: "82500", // 80000 + 2500; ACME has no price
      invested: "62050", // 60000 + 2000 + 50
      unrealized: "20500", // 20000 + 500
      realized: "0",
      dayChange: "2000", // only BTC has a day change
      dayChangePct: "2.564102564102564103", // 2000 ÷ 78000 × 100
      incomplete: true, // ACME has no price
    });

    // The provenance mark goes away after the review.
    await markActivityReviewed(deps, human, btcWrite.activityId);
    expect((await getPortfolio(deps, human)).positions[0].unreviewed).toBe(false);

    // An old price starts an update.
    deps.clock.set("2026-12-08T11:00:00Z");
    deps.prices.current("BTC", "EUR", "41000");
    const callsBeforeRead = deps.prices.calls.length;
    expect((await getPortfolio(deps, human)).positions[0]).toMatchObject({ price: "41000", priceStale: false });
    // The update of a read is for the reader only: SOL is held only by the other user.
    expect(deps.prices.calls.slice(callsBeforeRead).filter((call) => call.includes("SOL"))).toEqual([]);

    // The provider is down (Review Focus 4): the read gives the stored price, marked stale, and does not throw.
    deps.clock.set("2026-12-08T12:00:00Z");
    deps.prices.failAll();
    expect((await getPortfolio(deps, human)).positions[0]).toMatchObject({
      price: "41000",
      priceStale: true,
      priceAt: "2026-12-08T11:00:00.000Z",
    });

    // An incomplete history: buy 1 DOT, sell 1 DOT, void the buy.
    deps.prices.recover();
    deps.prices.current("DOT", "EUR", "5");
    const dot = await write(
      human,
      op({ accountId, asset: { source: "KRAKEN", symbol: "DOT" }, quantity: "1", unitPrice: "5", executedAt: "2026-12-02T10:00:00Z" }),
      op({ accountId, asset: { source: "KRAKEN", symbol: "DOT" }, type: "SELL", quantity: "1", unitPrice: "6", executedAt: "2026-12-03T10:00:00Z" }),
    );
    const dotId = dot.operations[0].asset.id;
    await voidOperation(deps, human, dot.operations[0].id);
    expect(await getPosition(deps, human, dotId)).toMatchObject({ quantity: "0", historyIncomplete: true, byAccount: [] });
    expect((await getPortfolio(deps, human)).positions.map((x) => x.asset.symbol)).toContain("DOT");
    // An asset with no operation of the user: NOT_FOUND, also if a different user holds it.
    await expect(getPosition(deps, otherUser.human, dotId)).rejects.toMatchObject({ code: "NOT_FOUND" });

    expect(await getContext(deps, agent)).toEqual({
      now: "2026-12-08T12:00:00.000Z",
      timeZone: "Europe/Madrid",
      baseCurrency: "EUR",
      callsign: "TST",
      accounts: [{ id: accountId, name: "Main", platform: { id: expect.any(String), name: "Kraken", slug: "kraken" } }],
    });
    expect((await getContext(deps, human)).callsign).toBeNull();
  });

  it("shows the provenance mark for an unreviewed void or restore of an agent (F1)", async () => {
    const { userId, human } = await makeUser(deps);
    const agent = await makeAgent(deps, userId);
    const accountId = (await makeAccount(deps, human)).id;
    const added = await write(
      agent,
      op({ accountId, quantity: "1", executedAt: "2026-12-01T10:00:00Z" }),
      op({ accountId, quantity: "2", executedAt: "2026-12-02T10:00:00Z" }),
    );
    const btcId = added.operations[0].asset.id;
    const first = added.operations[0].id;
    const mark = async () => (await getPosition(deps, human, btcId)).unreviewed;
    expect(await mark()).toBe(true); // the write of the agent
    await markActivityReviewed(deps, human, added.activityId);
    expect(await mark()).toBe(false);

    // The agent voids the first operation: the holding changed (3 → 2), and the human did not review it.
    const voided = await voidOperation(deps, agent, first);
    expect(await getPosition(deps, human, btcId)).toMatchObject({ quantity: "2", unreviewed: true });
    await markActivityReviewed(deps, human, voided.activityId);
    expect(await mark()).toBe(false);

    // The agent restores it: the restored operation is active, and its item has no review.
    const restored = await restoreOperation(deps, agent, first);
    expect(await getPosition(deps, human, btcId)).toMatchObject({ quantity: "3", unreviewed: true });
    await markActivityReviewed(deps, human, restored.activityId);
    expect(await mark()).toBe(false);

    // The human undoes an unreviewed void of the agent: the change of the agent is no longer in effect.
    const again = await voidOperation(deps, agent, first);
    expect(await mark()).toBe(true);
    await undoActivity(deps, human, again.activityId);
    expect(await getPosition(deps, human, btcId)).toMatchObject({ quantity: "3", unreviewed: false });

    // A void of the human, and an item of the agent whose operations the human voided, give no mark.
    const late = await write(agent, op({ accountId, quantity: "4", executedAt: "2026-12-03T10:00:00Z" }));
    expect(await mark()).toBe(true);
    await voidOperation(deps, human, late.operations[0].id);
    expect(await mark()).toBe(false);
  });

  // The update of a read has a time budget. If each read started again at the first pair, the budget
  // would end before the later pairs, and they would never get a price of the current day. Here the
  // price of BTC is 5 minutes old (fresh) and ETH has no price of the current day: the read asks the
  // provider only for ETH.
  it("skips a pair with a fresh price in the update of a read, so that each read makes progress", async () => {
    const { human } = await makeUser(deps);
    const accountId = (await makeAccount(deps, human)).id;
    await write(
      human,
      op({ accountId, quantity: "1", executedAt: "2026-12-02T10:00:00Z" }),
      op({ accountId, asset: { source: "KRAKEN", symbol: "ETH" }, quantity: "1", executedAt: "2026-12-02T10:00:00Z" }),
    );
    await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date: "2026-12-08", close: "101", fetchedAt: "2026-12-08T09:55:00.000Z" });
    deps.prices.calls.length = 0;

    const { positions } = await getPortfolio(deps, human);
    expect(deps.prices.calls.filter((call) => call.includes("BTC/EUR"))).toEqual([]);
    expect(deps.prices.calls).toContain("getCurrentPrice:ETH/EUR");
    expect(positions.map((p) => [p.asset.symbol, p.price, p.priceStale]).sort()).toEqual([
      ["BTC", "101", false], // the stored price
      ["ETH", "100", false], // the current price of the fake
    ]);

    // The job has no budget: it updates each pair, also a fresh one.
    deps.prices.calls.length = 0;
    await refreshPrices(deps, {});
    expect(deps.prices.calls).toContain("getCurrentPrice:BTC/EUR");
  });

  it("gives the stored prices when the update of a read passes its time budget (R36, F11)", async () => {
    // The user holds 1 ETH; the close of 2026-12-07 (2400) is stored and complete, thus the update
    // of the read asks only the current price. The provider accepts that call and does not answer.
    const { human } = await makeUser(deps);
    const accountId = (await makeAccount(deps, human)).id;
    const write1 = await write(human, op({ accountId, asset: { source: "KRAKEN", symbol: "ETH" }, quantity: "1", unitPrice: "2000", executedAt: "2026-12-02T10:00:00Z" }));
    const ethId = write1.operations[0].asset.id;
    await seedPrice(deps, { source: "KRAKEN", symbol: "ETH", currency: "EUR", date: "2026-12-07", close: "2400" });
    let reached!: () => void;
    const started = new Promise<void>((resolve) => (reached = resolve));
    let answer!: (value: { price: string; at: string }) => void;
    deps.prices.getCurrentPrice = () => {
      reached();
      return new Promise((resolve) => (answer = resolve));
    };

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const read = getPortfolio(deps, human);
      await started;
      await vi.advanceTimersByTimeAsync(READ_REFRESH_BUDGET_MS);
      expect((await read).positions[0]).toMatchObject({ price: "2400", priceStale: true, priceAt: "2026-12-08T01:00:00.000Z" });
    } finally {
      vi.useRealTimers();
    }
    expect(deps.logLines.some((line) => line.includes('"level":"error"') && line.includes("budget"))).toBe(true);

    // A late answer writes nothing: the update stopped at the end of the budget.
    answer({ price: "9999", at: deps.now().toISOString() });
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
    expect(await storedCloses(ethId, "EUR")).toEqual({ "2026-12-07": "2400" });
  });

  // The totals are incomplete only if a HELD position has no price. ACME (MANUAL, no price) has the
  // quantity 0: its buy is void, thus its history is incomplete and the portfolio still shows it.
  // Nothing that the user holds has no price. By hand: 2 BTC x 100 = 200.
  it("does not mark the totals as incomplete for a shown position with the quantity 0 and no price", async () => {
    const { userId, human } = await makeUser(deps, { timeZone: "UTC" });
    const accountId = (await makeAccount(deps, human)).id;
    const agent = await makeAgent(deps, userId);
    const acme = { source: "MANUAL" as const, symbol: "ACME", name: "Acme", assetClass: "STOCK" as const };
    const written = await write(
      agent,
      op({ accountId, quantity: "2" }),
      op({ accountId, asset: acme, executedAt: "2026-12-02T10:00:00Z" }),
      op({ accountId, asset: acme, type: "SELL", executedAt: "2026-12-03T10:00:00Z" }),
    );
    await voidOperation(deps, agent, written.operations[1].id);
    const { positions, totals } = await getPortfolio(deps, human);
    expect(positions.map((p) => [p.asset.symbol, p.quantity, p.historyIncomplete])).toEqual([
      ["BTC", "2", false],
      ["ACME", "0", true],
    ]);
    expect(totals.marketValue).toBe("200");
    expect(totals.incomplete).toBe(false);
  });

  it("marks a past day's close as stale, also if it was fetched a minute ago (R27)", async () => {
    // The user holds 1 ETH. The only stored row is the close of 2026-12-07, fetched at 09:59 of
    // 2026-12-08 (one minute before now). The provider is down, thus the read cannot get today's price.
    const { human } = await makeUser(deps);
    const accountId = (await makeAccount(deps, human)).id;
    await write(human, op({ accountId, asset: { source: "KRAKEN", symbol: "ETH" }, quantity: "1", unitPrice: "2000", executedAt: "2026-12-02T10:00:00Z" }));
    await seedPrice(deps, { source: "KRAKEN", symbol: "ETH", currency: "EUR", date: "2026-12-07", close: "2400", fetchedAt: "2026-12-08T09:59:00.000Z" });
    deps.prices.failAll();
    expect((await getPortfolio(deps, human)).positions[0]).toMatchObject({
      price: "2400",
      priceAt: "2026-12-08T09:59:00.000Z",
      priceStale: true, // the close of a past day is not the current price
    });
  });
});
