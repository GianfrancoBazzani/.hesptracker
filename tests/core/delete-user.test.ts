import { expect, test } from "vitest";
import { deleteUserAccount, type Actor, type Deps } from "@/core";
import { createLogger } from "@/lib/log";

const deps: Deps = { db: null, prices: null, now: () => new Date("2026-12-08T10:00:00.000Z"), log: createLogger("t", () => {}) };

test("only the human can delete the user account", async () => {
  const agent: Actor = { kind: "agent", userId: "u-b", agentId: "a-1", callsign: "TST" };
  const sync: Actor = { kind: "sync", userId: "u-b", startedBy: "schedule" };
  await expect(deleteUserAccount(deps, agent)).rejects.toMatchObject({ code: "NOT_ALLOWED" });
  await expect(deleteUserAccount(deps, sync)).rejects.toMatchObject({ code: "NOT_ALLOWED" });
});

// Plan 2, Task 9, Step 1. It needs makeTestDeps, makeTwoUsers, and rawQuery of plan 1.
test.todo("deleteUserAccount removes each record of user A, and keeps user B and the global catalogue");
