import { beforeEach, describe, expect, it } from "vitest";
import type { Actor, AgentActor } from "@/core";
import { addActivity, getActivityItem, listActivity, markActivityReviewed, recordToolCall } from "@/core";
import { inTransaction } from "@/db/client";
import { makeAgent, makeTestDeps, makeUser, type TestDeps } from "../helpers";

describe("activity record", () => {
  let deps: TestDeps;
  let userId: string;
  let human: Actor;
  let agent: AgentActor;
  let otherUser: { userId: string; human: Actor };

  // Adds one item of the actor in its own transaction, as each change of the core does.
  function add(actor: Actor, accountName: string): Promise<string> {
    return inTransaction(deps.db, (tx) =>
      addActivity(tx, deps, actor, { type: "ACCOUNT_CREATED", data: { accountName, platformName: "Kraken" } }),
    );
  }

  // Three items of the actor at the same time (the clock does not move), in this sequence.
  async function addThree(actor: Actor): Promise<string[]> {
    return [await add(actor, "First"), await add(actor, "Second"), await add(actor, "Third")];
  }

  beforeEach(async () => {
    deps = await makeTestDeps();
    ({ userId, human } = await makeUser(deps));
    agent = await makeAgent(deps, userId);
    otherUser = await makeUser(deps);
  });

  it("records the author, filters, pages, reviews, and traces an item", async () => {
    const id = await inTransaction(deps.db, (tx) =>
      addActivity(tx, deps, agent, { type: "ACCOUNT_CREATED", data: { accountName: "Main", platformName: "Kraken" } }),
    );
    const { items } = await listActivity(deps, human, { filter: "ALL" });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id,
      actor: "AGENT",
      agentCallsign: "TST",
      type: "ACCOUNT_CREATED",
      status: "DONE",
      reviewedAt: null,
      data: { accountName: "Main", platformName: "Kraken" },
      createdAt: "2026-12-08T10:00:00.000Z",
    });
    expect((await listActivity(deps, human, { filter: "YOU" })).items).toEqual([]);
    expect((await listActivity(deps, human, { filter: "AGENTS" })).items).toHaveLength(1); // AGENTS gives the AGENT and SYNC items

    // three items at the same time come in the sequence of their creation, the most recent first, and the cursor skips none
    const [a, b, c] = await addThree(human);
    expect((await listActivity(deps, human, { filter: "YOU" })).items.map((i) => i.id)).toEqual([c, b, a]);
    const p1 = await listActivity(deps, human, { filter: "YOU", limit: 2 });
    expect(p1.items.map((i) => i.id)).toEqual([c, b]);
    const p2 = await listActivity(deps, human, { filter: "YOU", limit: 2, cursor: p1.nextCursor! });
    expect(p2.items.map((i) => i.id)).toEqual([a]);
    expect(p2.nextCursor).toBeNull(); // the last page
    expect(p2.items[0]).toMatchObject({ actor: "HUMAN", agentCallsign: null });

    deps.clock.set("2026-12-08T12:00:00Z");
    await markActivityReviewed(deps, human, id);
    expect((await getActivityItem(deps, human, id)).reviewedAt).toBe("2026-12-08T12:00:00.000Z");
    deps.clock.set("2026-12-08T13:00:00Z");
    await markActivityReviewed(deps, human, id);
    expect((await getActivityItem(deps, human, id)).reviewedAt).toBe("2026-12-08T12:00:00.000Z"); // a second open keeps the first time
    await expect(markActivityReviewed(deps, agent, id)).rejects.toMatchObject({ code: "NOT_ALLOWED" }); // only the human reviews

    await recordToolCall(deps, agent, {
      toolName: "create_account",
      args: { name: "Main" },
      status: "OK",
      durationMs: 12,
      activityId: id,
    });
    expect((await getActivityItem(deps, human, id)).toolCalls).toMatchObject([
      { toolName: "create_account", args: { name: "Main" }, status: "OK", durationMs: 12, createdAt: "2026-12-08T13:00:00.000Z" },
    ]);

    // the other user does not see, review, or read the item
    await expect(getActivityItem(deps, otherUser.human, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(markActivityReviewed(deps, otherUser.human, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await listActivity(deps, otherUser.human, {})).items).toEqual([]);
  });

  it("puts the items of the sync in the filter AGENTS, with no callsign", async () => {
    const sync: Actor = { kind: "sync", userId, startedBy: "schedule" };
    const syncId = await add(sync, "Main");
    const humanId = await add(human, "Other");
    const agents = (await listActivity(deps, human, { filter: "AGENTS" })).items;
    expect(agents.map((i) => i.id)).toEqual([syncId]);
    expect(agents[0]).toMatchObject({ actor: "SYNC", agentCallsign: null });
    expect((await listActivity(deps, human, {})).items.map((i) => i.id)).toEqual([humanId, syncId]); // ALL by default
  });

  it("refuses a cursor or a page size that is not valid", async () => {
    await expect(listActivity(deps, human, { cursor: "not-a-cursor" })).rejects.toMatchObject({ code: "INVALID_FIELD" });
    await expect(listActivity(deps, human, { limit: 0 })).rejects.toMatchObject({ code: "INVALID_FIELD" });
    await expect(listActivity(deps, human, { limit: 101 })).rejects.toMatchObject({ code: "INVALID_FIELD" });
    await expect(listActivity(deps, human, { limit: 100 })).resolves.toEqual({ items: [], nextCursor: null });
  });
});
