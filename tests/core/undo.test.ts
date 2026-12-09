import { beforeEach, describe, expect, it } from "vitest";
import { addOperations, getActivityItem, listActivity, listOperations, undoActivity, voidOperation } from "@/core";
import type { Actor, AgentActor, OperationInput } from "@/core";
import { makeAccount, makeAgent, makeTestDeps, makeUser, op, type TestDeps } from "../helpers";

const eth = { source: "KRAKEN", symbol: "ETH" } as const;

// The undo of an activity item (spec 7.3): it voids the operations that the item made active, and
// restores the operations that the item voided. Only the human undoes. The clock does not move,
// thus the items come in the reverse sequence of their creation.
describe("the undo of an activity item", () => {
  let deps: TestDeps;
  let userId: string;
  let human: Actor;
  let agent: AgentActor;
  let accountId: string;
  let accountCreatedItemId: string;
  let requests = 0;

  beforeEach(async () => {
    deps = await makeTestDeps();
    ({ userId, human } = await makeUser(deps, { timeZone: "Europe/Madrid" }));
    agent = await makeAgent(deps, userId);
    accountId = (await makeAccount(deps, human)).id;
    // makeAccount adds the only item of the user up to now: ACCOUNT_CREATED.
    const { items } = await listActivity(deps, human, {});
    expect(items.map((i) => i.type)).toEqual(["ACCOUNT_CREATED"]);
    accountCreatedItemId = items[0].id;
  });

  // A call of the agent with a new request id, that must write.
  async function write(...operations: OperationInput[]) {
    const result = await addOperations(deps, agent, { requestId: `req-${++requests}`, operations });
    if (result.status !== "written") throw new Error(`The write gave ${JSON.stringify(result)}`);
    return result;
  }

  it("undoes a write, undoes the undo, refuses the other types and the agent, and undoes a void", async () => {
    const w = await write(op({ accountId, quantity: "1" }), op({ accountId, quantity: "2", asset: eth }));
    expect(await getActivityItem(deps, human, w.activityId)).toMatchObject({ canUndo: true, operations: [{}, {}] });
    const u1 = await undoActivity(deps, human, w.activityId);
    expect((await listOperations(deps, human, {})).operations).toEqual([]); // the undo voids the operations
    expect(await getActivityItem(deps, human, u1.activityId)).toMatchObject({
      actor: "HUMAN",
      type: "UNDO",
      canUndo: true,
      data: { undoes: w.activityId, activated: [], voided: expect.arrayContaining(w.operations.map((o) => o.id)) },
    });
    expect((await getActivityItem(deps, human, u1.activityId)).operations).toHaveLength(2);
    expect((await getActivityItem(deps, human, w.activityId)).canUndo).toBe(false); // no operation changes now
    await expect(undoActivity(deps, human, w.activityId)).rejects.toMatchObject({ code: "NOTHING_TO_UNDO" });
    await undoActivity(deps, human, u1.activityId);
    expect((await listOperations(deps, human, {})).operations).toHaveLength(2); // the undo of the undo restores them
    expect((await listActivity(deps, human, { limit: 3 })).items.map((i) => i.type)).toEqual([
      "UNDO",
      "UNDO",
      "OPERATIONS_ADDED",
    ]);
    await expect(undoActivity(deps, human, accountCreatedItemId)).rejects.toMatchObject({ code: "NOT_UNDOABLE" });
    expect((await getActivityItem(deps, human, accountCreatedItemId)).canUndo).toBe(false);
    await expect(undoActivity(deps, agent, w.activityId)).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    const opId = w.operations[0].id;
    const v = await voidOperation(deps, agent, opId);
    await undoActivity(deps, human, v.activityId);
    expect((await listOperations(deps, human, {})).operations.map((o) => o.id)).toContain(opId); // the undo of a void restores
  });

  it("records the changed operations in the UNDO item and refuses an item of a different user", async () => {
    const w = await write(op({ accountId, quantity: "1" }), op({ accountId, quantity: "2", asset: eth }));
    const [first, second] = w.operations.map((o) => o.id);
    // The agent voids one operation of the write; the undo of the write then voids only the other one.
    await voidOperation(deps, agent, first);
    const u = await undoActivity(deps, human, w.activityId);
    expect((await getActivityItem(deps, human, u.activityId)).data).toEqual({
      undoes: w.activityId,
      activated: [],
      voided: [second],
      operations: [
        {
          id: second,
          type: "BUY",
          symbol: "ETH",
          assetClass: "CRYPTO",
          quantity: "2",
          unitPrice: "100",
          fee: "0",
          amount: "200",
          currency: "EUR",
          accountName: "Main",
          executedAt: "2026-12-01T10:00:00.000Z",
        },
      ],
    });

    // An item of a different user does not exist for this user, and its operations do not change.
    const other = await makeUser(deps);
    await expect(undoActivity(deps, other.human, u.activityId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(undoActivity(deps, other.human, w.activityId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await listOperations(deps, human, {})).operations).toEqual([]);
  });
});
