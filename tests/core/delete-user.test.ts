import { expect, test } from "vitest";
import { deleteUserAccount, type Actor } from "@/core";
import { makeTestDeps } from "../helpers";

test("only the human can delete the user account", async () => {
  const deps = await makeTestDeps();
  const agent: Actor = { kind: "agent", userId: "u-b", agentId: "a-1", callsign: "TST" };
  const sync: Actor = { kind: "sync", userId: "u-b", startedBy: "schedule" };
  await expect(deleteUserAccount(deps, agent)).rejects.toMatchObject({ code: "NOT_ALLOWED" });
  await expect(deleteUserAccount(deps, sync)).rejects.toMatchObject({ code: "NOT_ALLOWED" });
});

// The deletion itself is tested in tests/core/isolation.test.ts, which owns makeTwoUsers.
