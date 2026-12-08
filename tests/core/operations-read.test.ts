import { beforeEach, describe, expect, it } from "vitest";
import { addOperations, getActivityItem, listOperations, restoreOperation, voidOperation } from "@/core";
import type { Actor, AgentActor, OperationInput } from "@/core";
import { makeAccount, makeAgent, makeTestDeps, makeUser, op, type TestDeps } from "../helpers";

const eth = { source: "KRAKEN", symbol: "ETH" } as const;

// The void, the restore, and the read of the operations. The clock is at 2026-12-08T10:00:00Z.
describe("the void, the restore, and the list of the operations", () => {
  let deps: TestDeps;
  let userId: string;
  let human: Actor;
  let agent: AgentActor;
  let accountId: string;
  let requests = 0;

  beforeEach(async () => {
    deps = await makeTestDeps();
    ({ userId, human } = await makeUser(deps, { timeZone: "Europe/Madrid" }));
    agent = await makeAgent(deps, userId);
    accountId = (await makeAccount(deps, human)).id;
  });

  async function write(...operations: OperationInput[]) {
    const result = await addOperations(deps, agent, { requestId: `req-${++requests}`, operations });
    if (result.status !== "written") throw new Error(`The write gave ${JSON.stringify(result)}`);
    return result;
  }

  it("voids and restores one operation, each with its item", async () => {
    const w = await write(op({ accountId, quantity: "0.5", unitPrice: "40000", fee: "2" }));
    // void and restore
    const id = w.operations[0].id;
    const v = await voidOperation(deps, agent, id);
    expect((await listOperations(deps, human, {})).operations.map((o) => o.id)).not.toContain(id);
    expect((await listOperations(deps, human, { includeVoided: true })).operations.find((o) => o.id === id)!.voidedAt).not.toBeNull();
    expect(await getActivityItem(deps, human, v.activityId)).toMatchObject({
      actor: "AGENT",
      type: "OPERATION_VOIDED",
      data: { activated: [], voided: [id], operations: [{ id, symbol: "BTC", quantity: "0.5", amount: "20000" }] },
      operations: [{ id }],
    });
    await expect(voidOperation(deps, agent, id)).rejects.toMatchObject({ code: "ALREADY_VOIDED" });
    const r = await restoreOperation(deps, agent, id);
    await expect(restoreOperation(deps, agent, id)).rejects.toMatchObject({ code: "NOT_VOIDED" });
    expect(await getActivityItem(deps, human, r.activityId)).toMatchObject({
      type: "OPERATION_RESTORED",
      data: { activated: [id], voided: [] },
      operations: [{ id, voidedAt: null }],
    });
    expect((await listOperations(deps, human, {})).operations.map((o) => o.id)).toEqual([id]);

    // the human can void too; a different user and the sync cannot
    await voidOperation(deps, human, id);
    await restoreOperation(deps, human, id);
    const other = await makeUser(deps);
    const otherAgent = await makeAgent(deps, other.userId);
    await expect(voidOperation(deps, otherAgent, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(restoreOperation(deps, other.human, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(voidOperation(deps, { kind: "sync", userId, startedBy: "schedule" }, id)).rejects.toMatchObject({
      code: "NOT_ALLOWED",
    });
    expect((await listOperations(deps, other.human, { includeVoided: true })).operations).toEqual([]);
  });

  it("lists the most recent execution time first, with the filters, one page for each call", async () => {
    const a = await write(op({ accountId, quantity: "1", executedAt: "2026-12-01T10:00:00Z" }));
    const b = await write(op({ accountId, asset: eth, quantity: "2", executedAt: "2026-12-03T10:00:00Z" }));
    const c = await write(op({ accountId, quantity: "3", executedAt: "2026-12-02T10:00:00Z" }));
    const d = await write(op({ accountId, quantity: "4", executedAt: "2026-12-03T10:00:00Z" })); // the time of b: the later row first
    const [ida, idb, idc, idd] = [a, b, c, d].map((x) => x.operations[0].id);
    const ethId = b.operations[0].asset.id;

    // the read: the most recent execution time first, the filters, one page for each call
    const page1 = await listOperations(deps, human, { limit: 2 });
    expect(page1.operations).toHaveLength(2);
    expect(page1.nextCursor).not.toBeNull();
    expect(page1.operations.map((o) => o.id)).toEqual([idd, idb]);
    const page2 = await listOperations(deps, human, { limit: 2, cursor: page1.nextCursor! });
    expect(page2.operations.map((o) => o.id)).toEqual([idc, ida]);
    expect(page2.nextCursor).toBeNull();
    const byAsset = (await listOperations(deps, human, { assetId: ethId })).operations;
    expect(byAsset.every((o) => o.asset.symbol === "ETH")).toBe(true);
    expect(byAsset.map((o) => o.id)).toEqual([idb]);
    expect(
      (await listOperations(deps, human, { from: "2026-12-02T00:00:00Z", to: "2026-12-03T10:00:00+01:00" })).operations.map((o) => o.id),
    ).toEqual([idc]);

    const second = await addOperations(deps, human, {
      requestId: "h1",
      operations: [op({ accountId: (await makeAccount(deps, human, "Bitpanda")).id, quantity: "5", executedAt: "2026-11-30T10:00:00Z" })],
    });
    if (second.status !== "written") throw new Error("the write must succeed");
    expect((await listOperations(deps, human, { accountId: second.operations[0].accountId })).operations.map((o) => o.id)).toEqual([
      second.operations[0].id,
    ]);

    for (const filter of [{ limit: 0 }, { limit: 101 }, { from: "2026-12-02T00:00:00" }, { to: "yesterday" }, { cursor: "x" }])
      await expect(listOperations(deps, human, filter)).rejects.toMatchObject({ code: "INVALID_FIELD" });
    const other = await makeUser(deps);
    expect((await listOperations(deps, other.human, {})).operations).toEqual([]);
  });
});
