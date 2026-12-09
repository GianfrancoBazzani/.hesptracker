import { beforeEach, describe, expect, it } from "vitest";
import { addActivity, addOperations, getPosition, listOperations } from "@/core";
import type { Actor, AgentActor, OperationInput } from "@/core";
import { adoptOperation } from "@/core/operations/adopt";
import { writeOperations } from "@/core/operations/write";
import { inTransaction } from "@/db/client";
import { findAsset } from "@/db/queries/asset";
import { findOperationByExternalId, setActivityOfSyncOperations } from "@/db/queries/operation";
import { rawQuery } from "@/db/raw";
import { makeAccount, makeAgent, makeTestDeps, makeUser, op, seedPrice, type TestDeps } from "../helpers";

const eth = { source: "KRAKEN", symbol: "ETH" } as const;

// The five exceptions of the sync in the write path (spec 8.2), and the adoption of an operation
// from an agent. The time zone of the user is Europe/Madrid; the clock is at 2026-12-09T12:00:00Z.
describe("the sync in the write path", () => {
  let deps: TestDeps;
  let userId: string;
  let human: Actor;
  let agent: AgentActor;
  let sync: Extract<Actor, { kind: "sync" }>;
  let accountId: string;
  let requests = 0;

  beforeEach(async () => {
    deps = await makeTestDeps();
    deps.clock.set("2026-12-09T12:00:00Z");
    ({ userId, human } = await makeUser(deps, { timeZone: "Europe/Madrid" }));
    agent = await makeAgent(deps, userId);
    sync = { kind: "sync", userId, startedBy: "schedule" };
    accountId = (await makeAccount(deps, human)).id;
  });

  // The code of the first issue of a call of the agent with one operation, or WRITTEN.
  async function codeOf(operation: OperationInput): Promise<string> {
    const result = await addOperations(deps, agent, { requestId: `req-${++requests}`, operations: [operation] });
    if (result.status === "rejected") return result.errors[0].code;
    if (result.status === "warnings") return result.warnings[0].code;
    return "WRITTEN";
  }

  async function countActivity(type: string): Promise<number> {
    const rows = await rawQuery(deps.db, "SELECT COUNT(*) AS n FROM activity WHERE user_id = ? AND type = ?", [userId, type]);
    return Number(rows[0].n);
  }

  it("writes a sale of more than the held quantity, ignores a warning, skips each operation with an error, and adds no item", async () => {
    // one call: a sale of more than the held quantity, a price far from the market, a different currency, an unknown symbol
    await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date: "2026-12-01", close: "50000" });
    const r = await writeOperations(deps, sync, {
      operations: [
        op({ accountId, type: "SELL", quantity: "3", externalId: "K1", executedAt: "2026-11-20T10:00:00Z" }), // nothing held: written
        op({ accountId, quantity: "2", unitPrice: "500", executedAt: "2026-12-01T10:00:00Z", externalId: "K2" }), // a warning does not stop it
        op({ accountId, quantity: "4", currency: "USD", externalId: "K3" }),
        op({ accountId, quantity: "5", asset: { source: "KRAKEN", symbol: "NOPE" }, externalId: "K4" }),
      ],
    });
    expect(r).toMatchObject({
      status: "synced",
      skipped: [
        { index: 2, code: "CURRENCY_MISMATCH" },
        { index: 3, code: "UNKNOWN_SYMBOL" },
      ],
    });
    if (r.status !== "synced") throw new Error(`The sync write gave ${JSON.stringify(r)}`);
    expect(r.operations).toMatchObject([
      { origin: "SYNC", agentCallsign: null, activityId: null, type: "SELL", quantity: "3" },
      { origin: "SYNC", agentCallsign: null, activityId: null, type: "BUY", quantity: "2", unitPrice: "500" },
    ]);
    expect(await findOperationByExternalId(deps.db, userId, accountId, "K1")).toMatchObject({ id: r.operations[0].id, voidedAt: null });
    expect(await findOperationByExternalId(deps.db, userId, accountId, "K2")).toMatchObject({ id: r.operations[1].id });
    expect(await findOperationByExternalId(deps.db, userId, accountId, "K3")).toBeNull();
    const btcId = (await findAsset(deps.db, "KRAKEN", "BTC"))!.id;
    expect(r.operations[0].asset.id).toBe(btcId);
    expect((await getPosition(deps, human, btcId)).historyIncomplete).toBe(true);
    expect(await countActivity("OPERATIONS_ADDED")).toBe(0); // no item for each write

    // after the sale of the sync, the check for an agent still works (2 BTC are held)
    expect(await codeOf(op({ accountId, type: "SELL", quantity: "9", executedAt: "2026-12-05T10:00:00Z" }))).toBe("SELL_EXCEEDS_HOLDING");

    // an agent cannot set an external id (the price is the market close of the day, thus no warning)
    const a = await addOperations(deps, agent, {
      requestId: "r1",
      operations: [{ ...op({ accountId, quantity: "6", unitPrice: "50000" }), externalId: "HACK" }],
    });
    expect(a.status).toBe("written");
    expect(await findOperationByExternalId(deps.db, userId, accountId, "HACK")).toBeNull();
    if (a.status !== "written") throw new Error(`The agent write gave ${JSON.stringify(a)}`);

    // the run gives its item to each SYNC operation of the account with no item, and to no other operation
    const runItem = await inTransaction(deps.db, async (tx) => {
      const id = await addActivity(tx, deps, sync, {
        type: "SYNC_RUN",
        data: {
          startedBy: "schedule",
          connectionId: "c1",
          platformName: "Kraken",
          written: 2,
          adopted: 0,
          adoptedIds: [],
          skipped: [],
          skippedOtherCurrency: { count: 0, pairs: [] },
          skippedCount: 0,
        },
      });
      await setActivityOfSyncOperations(tx, userId, accountId, id);
      return id;
    });
    const all = (await listOperations(deps, human, {})).operations;
    expect(Object.fromEntries(all.map((o) => [o.id, o.activityId]))).toEqual({
      [r.operations[0].id]: runItem,
      [r.operations[1].id]: runItem,
      [a.operations[0].id]: a.activityId,
    });
  });

  it("writes nothing for an empty list, and skips an operation with no external id", async () => {
    expect(await writeOperations(deps, sync, { operations: [] })).toEqual({ status: "synced", operations: [], skipped: [] });
    const r = await writeOperations(deps, sync, { operations: [op({ accountId }), op({ accountId, quantity: "2", externalId: "" })] });
    expect(r).toMatchObject({
      status: "synced",
      operations: [],
      skipped: [
        { index: 0, code: "INVALID_FIELD" },
        { index: 1, code: "INVALID_FIELD" },
      ],
    });
    expect((await listOperations(deps, human, {})).operations).toEqual([]);
  });

  it("adopts an operation of an agent with the same account, asset, type, quantity, and local day", async () => {
    // the agent wrote 00:30 local on 2026-12-09, which is 23:30Z on 2026-12-08
    const w = await addOperations(deps, agent, {
      requestId: "r2",
      operations: [op({ accountId, asset: eth, quantity: "2", unitPrice: "3000", executedAt: "2026-12-09T00:30:00+01:00" })],
    });
    if (w.status !== "written") throw new Error(`The agent write gave ${JSON.stringify(w)}`);
    const ethId = w.operations[0].asset.id;
    const order = { accountId, assetId: ethId, type: "BUY" as const, quantity: "2.0", unitPrice: "3001.5", fee: "4.2" };

    // a different type, or a different quantity: not adopted
    expect(
      await inTransaction(deps.db, (tx) =>
        adoptOperation(tx, deps, userId, { ...order, type: "SELL", executedAt: "2026-12-09T10:00:00.000Z", externalId: "K6" }),
      ),
    ).toBeNull();
    expect(
      await inTransaction(deps.db, (tx) =>
        adoptOperation(tx, deps, userId, { ...order, quantity: "2.01", executedAt: "2026-12-09T10:00:00.000Z", externalId: "K7" }),
      ),
    ).toBeNull();
    // an order at 22:45Z on 2026-12-08 is the same UTC day, but the local day is 2026-12-08: not adopted
    expect(
      await inTransaction(deps.db, (tx) =>
        adoptOperation(tx, deps, userId, { ...order, executedAt: "2026-12-08T22:45:00.000Z", externalId: "K8" }),
      ),
    ).toBeNull();
    // an order at 10:00Z on 2026-12-09 is a different UTC day, but the same local day: adopted
    const adopted = await inTransaction(deps.db, (tx) =>
      adoptOperation(tx, deps, userId, { ...order, executedAt: "2026-12-09T10:00:00.000Z", externalId: "K9" }),
    );
    expect(adopted).toBe(w.operations[0].id);
    expect((await listOperations(deps, human, { assetId: ethId })).operations).toMatchObject([
      {
        id: adopted,
        quantity: "2",
        unitPrice: "3001.5",
        fee: "4.2",
        executedAt: "2026-12-09T10:00:00.000Z",
        origin: "AGENT",
        agentCallsign: agent.callsign,
        activityId: w.activityId,
      },
    ]);
    expect(await findOperationByExternalId(deps.db, userId, accountId, "K9")).toMatchObject({ id: adopted });
    // an operation with an external id is not a candidate
    expect(
      await inTransaction(deps.db, (tx) =>
        adoptOperation(tx, deps, userId, { ...order, executedAt: "2026-12-09T11:00:00.000Z", externalId: "K10" }),
      ),
    ).toBeNull();
  });
});
