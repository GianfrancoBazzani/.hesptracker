import { describe, expect, it, vi } from "vitest";
import type { ClosedOrder, Credentials } from "@/connectors/exchange-connector";
import {
  addOperations,
  CoreError,
  getActivityItem,
  getPortfolio,
  getSettings,
  listConnections,
  listOperations,
  syncAllConnections,
  syncNow,
  voidOperation,
} from "@/core";
import type { Actor, ActivityType } from "@/core";
import { writeOperations } from "@/core/operations/write";
import { findOperationByExternalId } from "@/db/queries/operation";
import { rawQuery } from "@/db/raw";
import { makeAgent, makeUser, op } from "../helpers";
import { k, makeConnection, makeSyncTestDeps, resetCursor, type SyncTestDeps } from "../sync-helpers";

// The run of the sync (plan 3, Task 5; spec, section 8). The clock is at 2026-12-08T10:00:00Z. The
// user has the base currency EUR and the time zone Europe/Madrid, unless a test says otherwise.

type SyncUser = { deps: SyncTestDeps; human: Actor; userId: string; connectionId: string; accountId: string };

// A user of `deps` with the time zone Europe/Madrid, the base currency (if given), and a connection
// with the orders of the connector.
async function addSyncUser(
  deps: SyncTestDeps,
  orders: ClosedOrder[],
  baseCurrency: string | undefined,
  keys?: Credentials,
): Promise<SyncUser> {
  const { userId, human } = await makeUser(deps, { timeZone: "Europe/Madrid", baseCurrency });
  const connectionId = await makeConnection(deps, human, orders, keys);
  const connection = (await listConnections(deps, human)).find((c) => c.id === connectionId)!;
  return { deps, human, userId, connectionId, accountId: connection.accountId };
}

// New test deps, and a user with a connection. With an empty list of orders, the user has no base
// currency.
async function userWithConnection(orders: ClosedOrder[], keys?: Credentials): Promise<SyncUser> {
  return addSyncUser(await makeSyncTestDeps(), orders, orders.length > 0 ? "EUR" : undefined, keys);
}

// A user with the base currency EUR and a connection, and an agent that wrote ETH BUY 2 at 100 EUR
// on the local day of the clock (2026-12-08T08:00 local is 07:00Z). The connector then has one order
// of ETH BUY 2 on the same local day (09:30Z is 10:30 local), with the price 101 and the fee 0.5,
// in the quote currency `quote`.
async function userWithAgentOperationAndSameOrder(externalId: string, quote = "EUR") {
  const user = await addSyncUser(await makeSyncTestDeps(), [], "EUR");
  const agent = await makeAgent(user.deps, user.userId);
  const w = await addOperations(user.deps, agent, {
    requestId: "w1",
    operations: [
      op({ accountId: user.accountId, asset: { source: "KRAKEN", symbol: "ETH" }, quantity: "2", executedAt: "2026-12-08T08:00:00+01:00" }),
    ],
  });
  if (w.status !== "written") throw new Error(`The agent write gave ${JSON.stringify(w)}`);
  user.deps.connector.setOrders([
    { ...k(externalId, "ETH", quote, "BUY", "2", "2026-12-08T09:30:00Z"), averagePrice: "101", fee: "0.5" },
  ]);
  return { ...user, agent, operationId: w.operations[0].id, agentActivityId: w.activityId };
}

async function storedCursor(deps: SyncTestDeps, connectionId: string): Promise<unknown> {
  return (await rawQuery(deps.db, "SELECT cursor FROM exchange_connection WHERE id = ?", [connectionId]))[0].cursor;
}

async function countOperations(deps: SyncTestDeps, userId: string): Promise<number> {
  return Number((await rawQuery(deps.db, "SELECT COUNT(*) AS n FROM operation WHERE user_id = ?", [userId]))[0].n);
}

// The ids of the items of the user with this type. A raw read: listActivity gives pages.
async function itemsOfType(deps: SyncTestDeps, userId: string, type: ActivityType): Promise<string[]> {
  const rows = await rawQuery(deps.db, "SELECT id FROM activity WHERE user_id = ? AND type = ?", [userId, type]);
  return rows.map((row) => String(row.id));
}

describe("the sync run", () => {
  it("writes the orders, skips and counts the others, adds one SYNC_RUN item, and writes an order only once", async () => {
    const k1 = { ...k("K1", "BTC", "EUR", "BUY", "1"), averagePrice: "101.5", fee: "0.25" };
    const { deps, human, userId, connectionId, accountId } = await userWithConnection([
      k1,
      k("K2", "ETH", "USD", "BUY", "1"),
      k("K3", "ETH", "BTC", "SELL", "1"),
      k("K4", "NOPE", "EUR", "BUY", "1"),
      k("K5", "BTC", "EUR", "SELL", "5"),
      { ...k("K6", "BTC", "EUR", "BUY", "1"), unsupported: "fcib" },
    ]);
    const agent = await makeAgent(deps, userId);

    const r = await syncNow(deps, human, { connectionId });
    // K5 is a sale of more than the held quantity: written
    expect(r).toEqual({
      activityId: expect.any(String),
      status: "DONE",
      written: 2,
      adopted: 0,
      skipped: [
        { externalId: "K6", pair: "BTC/EUR", reason: "fcib" },
        { externalId: "K4", pair: "NOPE/EUR", reason: "UNKNOWN_SYMBOL" },
      ],
      skippedOtherCurrency: { count: 2, pairs: ["ETH/USD", "ETH/BTC"] },
      skippedCount: 4,
      hasMore: false,
      error: null,
    });
    const item = await getActivityItem(deps, human, r.activityId);
    expect(item).toMatchObject({
      actor: "SYNC",
      agentCallsign: null,
      type: "SYNC_RUN",
      status: "DONE",
      canUndo: false,
      data: {
        startedBy: "human",
        connectionId,
        platformName: "Kraken",
        written: 2,
        adopted: 0,
        adoptedIds: [],
        skipped: r.skipped,
        skippedOtherCurrency: r.skippedOtherCurrency,
        skippedCount: 4,
      },
    });
    expect(item.data).not.toHaveProperty("error");
    // the order becomes the operation: the side, the average price, the fee, the quote, and the close time
    expect(item.operations).toMatchObject([
      { origin: "SYNC", activityId: r.activityId, agentCallsign: null, accountId, asset: { symbol: "BTC", source: "KRAKEN" },
        type: "BUY", quantity: "1", unitPrice: "101.5", fee: "0.25", currency: "EUR", executedAt: k1.closedAt },
      { origin: "SYNC", activityId: r.activityId, type: "SELL", quantity: "5", unitPrice: "100", fee: "0", currency: "EUR" },
    ]);
    expect(await itemsOfType(deps, userId, "SYNC_RUN")).toHaveLength(1);
    expect(await itemsOfType(deps, userId, "OPERATIONS_ADDED")).toHaveLength(0);
    expect((await getPortfolio(deps, human)).positions.every((p) => p.unreviewed === false)).toBe(true); // the sync items get no mark
    expect((await listConnections(deps, human))[0]).toMatchObject({ lastSyncAt: "2026-12-08T10:00:00.000Z", lastError: null, syncing: false });

    // a run with no new order keeps the cursor
    expect(await syncNow(deps, human, { connectionId })).toMatchObject({ status: "DONE", written: 0, skippedCount: 0 });
    expect(await storedCursor(deps, connectionId)).toBe("K6");
    expect(deps.connector.calls.at(-1)).toEqual({ cursor: "K6", nextCursor: "K6" });
    // a null cursor of the connector does not replace a stored cursor
    const page = vi.spyOn(deps.connector, "getClosedOrdersAfter").mockResolvedValueOnce({ orders: [], nextCursor: null, hasMore: false });
    expect(await syncNow(deps, human, { connectionId })).toMatchObject({ status: "DONE", written: 0 });
    page.mockRestore();
    expect(await storedCursor(deps, connectionId)).toBe("K6");

    // the same orders come a second time (Review Focus 5)
    const before = await countOperations(deps, userId);
    await resetCursor(deps, connectionId);
    expect(await syncNow(deps, human, { connectionId })).toMatchObject({ status: "DONE", written: 0, adopted: 0, skippedCount: 4 });
    expect(await countOperations(deps, userId)).toBe(before);
    // a voided operation is not written again
    const voided = (await findOperationByExternalId(deps.db, userId, accountId, "K1"))!.id;
    await voidOperation(deps, agent, voided);
    await resetCursor(deps, connectionId);
    expect(await syncNow(deps, human, { connectionId })).toMatchObject({ status: "DONE", written: 0 });
    expect(await countOperations(deps, userId)).toBe(before);
    expect((await listOperations(deps, human, { includeVoided: true })).operations.find((o) => o.id === voided)!.voidedAt).not.toBeNull();

    // an agent starts a run: the item names it, and its author is the sync
    const byAgent = await syncNow(deps, agent, { connectionId });
    expect(await getActivityItem(deps, human, byAgent.activityId)).toMatchObject({
      actor: "SYNC",
      agentCallsign: null,
      data: { startedBy: agent.callsign },
    });

    // a run stops while a lock is active, and starts after the lock expires (Review Focus 3)
    await rawQuery(deps.db, "UPDATE exchange_connection SET locked_at = ? WHERE id = ?", ["2026-12-08T10:00:00.000Z", connectionId]);
    const orphan = await writeOperations(deps, { kind: "sync", userId, startedBy: "schedule" }, {
      operations: [op({ accountId, quantity: "7", externalId: "ORPHAN" })],
    });
    const runs = (await itemsOfType(deps, userId, "SYNC_RUN")).length;
    deps.clock.set("2026-12-08T10:04:00Z");
    await expect(syncNow(deps, human, { connectionId })).rejects.toMatchObject({ code: "SYNC_ALREADY_RUNNING" });
    expect(await itemsOfType(deps, userId, "SYNC_RUN")).toHaveLength(runs); // such a run adds no item
    deps.clock.set("2026-12-08T10:06:00Z");
    const after = await syncNow(deps, human, { connectionId });
    expect(after.status).toBe("DONE");
    expect((await listConnections(deps, human))[0]).toMatchObject({ syncing: false, lastSyncAt: "2026-12-08T10:06:00.000Z" }); // the run removed the lock
    expect((await rawQuery(deps.db, "SELECT locked_at FROM exchange_connection WHERE id = ?", [connectionId]))[0].locked_at).toBeNull();
    expect((await getActivityItem(deps, human, after.activityId)).operations.map((o) => o.id)).toContain(orphan.operations[0].id);

    // the job: one connection, one run
    expect(await syncAllConnections(deps)).toEqual({ runs: 1, failed: 0 });
  });

  it("gives NOT_FOUND for a connection of a different user, and changes nothing", async () => {
    const a = await userWithConnection([k("I1", "BTC", "EUR", "BUY", "1")]);
    const b = await makeUser(a.deps, { baseCurrency: "EUR" });
    const bAgent = await makeAgent(a.deps, b.userId);
    await expect(syncNow(a.deps, b.human, { connectionId: a.connectionId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(syncNow(a.deps, bAgent, { connectionId: a.connectionId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(a.deps.connector.calls).toEqual([]);
    expect((await rawQuery(a.deps.db, "SELECT locked_at, cursor FROM exchange_connection WHERE id = ?", [a.connectionId]))[0]).toEqual({
      locked_at: null,
      cursor: null,
    });
    expect(await itemsOfType(a.deps, a.userId, "SYNC_RUN")).toEqual([]);
    expect(await itemsOfType(a.deps, b.userId, "SYNC_RUN")).toEqual([]);
    expect(await countOperations(a.deps, a.userId)).toBe(0);
  });

  it("continues from the cursor: it stops before the deadline, with the longest page as the measure", async () => {
    // 220 orders, and each page takes 10 s; the budget is 45 s
    const big = await userWithConnection(Array.from({ length: 220 }, (_, i) => k(`B${i}`, "BTC", "EUR", "BUY", "1")));
    let t = Date.parse("2026-12-08T10:00:00Z");
    big.deps.connector.onPage(() => big.deps.clock.set(new Date((t += 10_000)).toISOString()));
    // four pages; 5 s are not sufficient for a fifth
    expect(await syncNow(big.deps, big.human, { connectionId: big.connectionId })).toMatchObject({ status: "DONE", written: 200, hasMore: true });
    expect(big.deps.connector.calls).toHaveLength(4);
    expect(await storedCursor(big.deps, big.connectionId)).toBe("B199");
    expect(await syncNow(big.deps, big.human, { connectionId: big.connectionId })).toMatchObject({ status: "DONE", written: 20, hasMore: false });
    expect(big.deps.connector.calls[4].cursor).toBe(big.deps.connector.calls[3].nextCursor);
    expect(await countOperations(big.deps, big.userId)).toBe(220);
  });

  it("adopts the operation of an agent on the same local day, in the base currency only", async () => {
    const ad = await userWithAgentOperationAndSameOrder("A1");
    const ar = await syncNow(ad.deps, ad.human, { connectionId: ad.connectionId });
    expect(ar).toMatchObject({ status: "DONE", written: 0, adopted: 1, skippedCount: 0 });
    expect(await getActivityItem(ad.deps, ad.human, ar.activityId)).toMatchObject({
      data: { adopted: 1, adoptedIds: [ad.operationId] },
      operations: [{ id: ad.operationId, origin: "AGENT" }],
    });
    // the operation of the agent takes the values of the exchange, and keeps its author and its item
    expect((await listOperations(ad.deps, ad.human, {})).operations).toMatchObject([
      { id: ad.operationId, quantity: "2", unitPrice: "101", fee: "0.5", currency: "EUR", executedAt: "2026-12-08T09:30:00.000Z",
        origin: "AGENT", agentCallsign: ad.agent.callsign, activityId: ad.agentActivityId },
    ]);
    expect(await findOperationByExternalId(ad.deps.db, ad.userId, ad.accountId, "A1")).toMatchObject({ id: ad.operationId });
    // the order comes a second time: no new adoption, no write
    await resetCursor(ad.deps, ad.connectionId);
    expect(await syncNow(ad.deps, ad.human, { connectionId: ad.connectionId })).toMatchObject({ written: 0, adopted: 0 });
    expect(await countOperations(ad.deps, ad.userId)).toBe(1);

    // an order in a different currency does not take the operation of the agent: it is skipped
    const usd = await userWithAgentOperationAndSameOrder("A2", "USD");
    expect(await syncNow(usd.deps, usd.human, { connectionId: usd.connectionId })).toMatchObject({
      status: "DONE",
      written: 0,
      adopted: 0,
      skippedOtherCurrency: { count: 1, pairs: ["ETH/USD"] },
      skippedCount: 1,
    });
    expect((await listOperations(usd.deps, usd.human, {})).operations).toMatchObject([
      { id: usd.operationId, unitPrice: "100", fee: "0", currency: "EUR", executedAt: "2026-12-08T07:00:00.000Z" },
    ]);
    expect(await findOperationByExternalId(usd.deps.db, usd.userId, usd.accountId, "A2")).toBeNull();
  });

  it("sets the base currency from the first order of a connection with none; the others follow it", async () => {
    const nb = await userWithConnection([]);
    nb.deps.connector.setOrders([k("N1", "BTC", "EUR", "BUY", "1"), k("N2", "ETH", "USD", "BUY", "1")]);
    expect(await syncNow(nb.deps, nb.human, { connectionId: nb.connectionId })).toMatchObject({
      status: "DONE",
      written: 1,
      skippedOtherCurrency: { count: 1, pairs: ["ETH/USD"] },
      skippedCount: 1,
    });
    expect((await getSettings(nb.deps, nb.human)).baseCurrency).toBe("EUR");
  });

  // The first order has the quote BTC. It must not become the base currency: the first order with a
  // fiat quote (EUR) does, and the orders with a different quote are skipped and counted.
  it("does not take a crypto quote as the base currency of a connection with none", async () => {
    const nb = await userWithConnection([]);
    nb.deps.connector.setOrders([k("C1", "ETH", "BTC", "BUY", "1"), k("C2", "BTC", "EUR", "BUY", "1"), k("C3", "BTC", "USDT", "BUY", "1")]);
    expect(await syncNow(nb.deps, nb.human, { connectionId: nb.connectionId })).toMatchObject({
      status: "DONE",
      written: 1,
      skippedOtherCurrency: { count: 2, pairs: ["ETH/BTC", "BTC/USDT"] },
      skippedCount: 2,
    });
    expect((await getSettings(nb.deps, nb.human)).baseCurrency).toBe("EUR");

    // Only crypto quotes: nothing is written, and the base currency stays empty for the settings.
    const none = await userWithConnection([]);
    none.deps.connector.setOrders([k("D1", "ETH", "BTC", "BUY", "1")]);
    expect(await syncNow(none.deps, none.human, { connectionId: none.connectionId })).toMatchObject({
      status: "DONE",
      written: 0,
      skippedOtherCurrency: { count: 1, pairs: ["ETH/BTC"] },
    });
    expect((await getSettings(none.deps, none.human)).baseCurrency).toBeNull();
  });

  it("gives each order once: a repeated external id in a page, and an order with many issues", async () => {
    const future = "2026-12-09T00:00:00Z"; // after the clock: DATE_IN_FUTURE, also for the sync
    const d = await userWithConnection([
      k("D1", "BTC", "EUR", "BUY", "1"),
      k("D1", "BTC", "EUR", "BUY", "1"),
      k("X1", "NOPE", "EUR", "BUY", "1", future), // UNKNOWN_SYMBOL, then DATE_IN_FUTURE
      k("X2", "ETH", "USD", "BUY", "1", future), // CURRENCY_MISMATCH, then DATE_IN_FUTURE
      k("D2", "BTC", "EUR", "BUY", "1"),
    ]);
    expect(await syncNow(d.deps, d.human, { connectionId: d.connectionId })).toEqual({
      activityId: expect.any(String),
      status: "DONE",
      written: 2,
      adopted: 0,
      skipped: [{ externalId: "X1", pair: "NOPE/EUR", reason: "UNKNOWN_SYMBOL" }],
      skippedOtherCurrency: { count: 1, pairs: ["ETH/USD"] },
      skippedCount: 2,
      hasMore: false,
      error: null,
    });
    expect(await countOperations(d.deps, d.userId)).toBe(2);
  });

  it("keeps the cursor of the last complete page after an error, and gives, stores, and logs no key (Review Focus 2)", async () => {
    const keys = { apiKey: "PLAIN-KEY-123", apiSecret: "PLAIN-SECRET-456" };
    const f = await userWithConnection(Array.from({ length: 120 }, (_, i) => k(`F${i}`, "BTC", "EUR", "BUY", "1")), keys);
    f.deps.connector.failOnPage(2, new Error("EAPI timeout key=PLAIN-KEY-123 sign=PLAIN-SECRET-456"));
    const failed = await syncNow(f.deps, f.human, { connectionId: f.connectionId });
    expect(failed).toMatchObject({ status: "FAILED", written: 50, hasMore: true, error: { code: "INTERNAL", message: "Something went wrong." } });
    const fItem = await getActivityItem(f.deps, f.human, failed.activityId);
    expect(fItem).toMatchObject({ status: "FAILED", data: { written: 50, error: { code: "INTERNAL", message: "Something went wrong." } } });
    expect(fItem.operations).toHaveLength(50); // the written operations have the id of the item
    expect(await storedCursor(f.deps, f.connectionId)).toBe("F49");
    const conn = (await listConnections(f.deps, f.human))[0];
    expect(conn).toMatchObject({ lastSyncAt: null, lastError: "INTERNAL: Something went wrong.", syncing: false });
    expect(f.deps.logLines.join("\n")).toContain("EAPI timeout");
    expect(JSON.stringify([failed, conn, fItem, f.deps.logLines])).not.toMatch(/PLAIN-KEY-123|PLAIN-SECRET-456/);

    // the next run continues from the old cursor
    expect(await syncNow(f.deps, f.human, { connectionId: f.connectionId })).toMatchObject({ status: "DONE", written: 70 });
    expect((await listConnections(f.deps, f.human))[0].lastError).toBeNull();
    expect(await countOperations(f.deps, f.userId)).toBe(120);

    // a CoreError of the connector whose cause holds the key: the code and the message of the CoreError
    const wrapped = new CoreError("CONNECTOR_UNAVAILABLE", "Kraken did not answer. Try again later.");
    wrapped.cause = new Error("InvalidNonce key=PLAIN-KEY-123 sign=PLAIN-SECRET-456");
    f.deps.connector.failOnPage(5, wrapped); // pages 1 to 4 were the calls of the two runs
    const unavailable = await syncNow(f.deps, f.human, { connectionId: f.connectionId });
    expect(unavailable).toMatchObject({ status: "FAILED", written: 0, error: { code: "CONNECTOR_UNAVAILABLE", message: "Kraken did not answer. Try again later." } });
    const after = (await listConnections(f.deps, f.human))[0];
    expect(after).toMatchObject({ lastError: "CONNECTOR_UNAVAILABLE: Kraken did not answer. Try again later.", syncing: false });
    expect(f.deps.logLines.join("\n")).toContain("InvalidNonce");
    const uItem = await getActivityItem(f.deps, f.human, unavailable.activityId);
    expect(JSON.stringify([unavailable, after, uItem, f.deps.logLines])).not.toMatch(/PLAIN-KEY-123|PLAIN-SECRET-456/);
    expect(await storedCursor(f.deps, f.connectionId)).toBe("F119");
  });

  // The exchange says that more orders remain, but it gives the same page and the same cursor again
  // (for example, more closed orders in one second than a page holds). The run cannot get the later
  // orders. It must say so: a DONE run with the later trades absent is an error with no sign.
  it("fails, and does not say DONE, if more orders remain and the cursor does not move", async () => {
    const s = await userWithConnection([]);
    s.deps.connector.getClosedOrdersAfter = async () => ({ orders: [k("S1", "BTC", "EUR", "BUY", "1")], nextCursor: "S1", hasMore: true });
    const stuck = await syncNow(s.deps, s.human, { connectionId: s.connectionId });
    expect(stuck).toMatchObject({ status: "FAILED", written: 1, hasMore: true, error: { code: "CONNECTOR_UNAVAILABLE" } });
    expect(await getActivityItem(s.deps, s.human, stuck.activityId)).toMatchObject({ status: "FAILED", data: { written: 1 } });
    expect((await listConnections(s.deps, s.human))[0]).toMatchObject({ lastSyncAt: null, syncing: false });
    expect((await listConnections(s.deps, s.human))[0].lastError).toMatch(/^CONNECTOR_UNAVAILABLE: /);
  });

  it("fails if the price provider is down for a new asset, and the order is not lost", async () => {
    const pv = await userWithConnection([k("P1", "ETH", "EUR", "BUY", "1")]);
    pv.deps.prices.failAll();
    expect(await syncNow(pv.deps, pv.human, { connectionId: pv.connectionId })).toMatchObject({
      status: "FAILED",
      written: 0,
      error: { code: "PROVIDER_UNAVAILABLE" },
    });
    expect(await storedCursor(pv.deps, pv.connectionId)).toBeNull();
    pv.deps.prices.recover();
    expect(await syncNow(pv.deps, pv.human, { connectionId: pv.connectionId })).toMatchObject({ status: "DONE", written: 1 });
  });

  it("syncs all the connections, the oldest last sync first, and counts a locked connection as no run", async () => {
    const deps = await makeSyncTestDeps();
    const orders = [k("S1", "BTC", "EUR", "BUY", "1")];
    const old = await addSyncUser(deps, orders, "EUR"); // created first, last synced on 2026-12-01
    await rawQuery(deps.db, "UPDATE exchange_connection SET last_sync_at = ? WHERE id = ?", ["2026-12-01T00:00:00.000Z", old.connectionId]);
    const never = await addSyncUser(deps, orders, "EUR"); // never synced: first
    const locked = await addSyncUser(deps, orders, "EUR");
    await rawQuery(deps.db, "UPDATE exchange_connection SET locked_at = ? WHERE id = ?", ["2026-12-08T09:59:00.000Z", locked.connectionId]);
    deps.connector.failOnPage(2, new Error("boom")); // the second run fails

    expect(await syncAllConnections(deps)).toEqual({ runs: 2, failed: 1 });
    expect((await listConnections(deps, never.human))[0]).toMatchObject({ lastSyncAt: "2026-12-08T10:00:00.000Z", lastError: null });
    expect((await listConnections(deps, old.human))[0]).toMatchObject({ lastSyncAt: "2026-12-01T00:00:00.000Z", lastError: "INTERNAL: Something went wrong." });
    expect((await listConnections(deps, locked.human))[0]).toMatchObject({ lastSyncAt: null, syncing: true });
    expect(await itemsOfType(deps, locked.userId, "SYNC_RUN")).toEqual([]);
    const [neverItem] = await itemsOfType(deps, never.userId, "SYNC_RUN");
    expect((await getActivityItem(deps, never.human, neverItem)).data).toMatchObject({ startedBy: "schedule", written: 1 });
  });

  it("syncs all the connections within one deadline", async () => {
    const deps = await makeSyncTestDeps();
    const orders = [k("T1", "BTC", "EUR", "BUY", "1")];
    const first = await addSyncUser(deps, orders, "EUR");
    const second = await addSyncUser(deps, orders, "EUR");
    let t = Date.parse("2026-12-08T10:00:00Z");
    deps.connector.onPage(() => deps.clock.set(new Date((t += 46_000)).toISOString())); // one page uses all the budget
    expect(await syncAllConnections(deps)).toEqual({ runs: 1, failed: 0 });
    expect(await itemsOfType(deps, first.userId, "SYNC_RUN")).toHaveLength(1);
    expect(await itemsOfType(deps, second.userId, "SYNC_RUN")).toEqual([]);
  });
});
