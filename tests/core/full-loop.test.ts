import { describe, expect, it } from "vitest";
import { getActivityItem, getPortfolio, undoActivity } from "@/core";
import { runTool } from "@/mcp/run-tool";
import { makeAccount, makeAgent, makeTestDeps, makeUser, op } from "../helpers";

// The full loop (spec 12): an agent writes with one tool call; the reads of the pages give the
// position, the provenance mark, the author, and the trace of the call; the undo of the human
// removes the operation from the position.
describe("the full loop", () => {
  it("writes through the tool, shows the position, the mark, the author, and the trace, and undoes", async () => {
    const deps = await makeTestDeps();
    const { userId, human } = await makeUser(deps, { timeZone: "Europe/Madrid", baseCurrency: "EUR" });
    const agent = await makeAgent(deps, userId);
    const accountId = (await makeAccount(deps, human)).id;

    const res = await runTool(deps, agent, "add_operations", {
      requestId: "loop",
      operations: [op({ accountId, quantity: "0.5", unitPrice: "40000" })],
    });
    expect(res.isError).toBeUndefined();
    const activityId = (res.structuredContent as { activityId: string }).activityId;

    const pos = (await getPortfolio(deps, human)).positions[0];
    expect(pos).toMatchObject({ quantity: "0.5", invested: "20000", unreviewed: true }); // the position and the mark (0.5 × 40000)
    const item = await getActivityItem(deps, human, activityId);
    expect(item).toMatchObject({ actor: "AGENT", agentCallsign: agent.callsign, canUndo: true }); // the author
    expect(item.toolCalls[0].toolName).toBe("add_operations"); // the trace
    await undoActivity(deps, human, activityId);
    expect((await getPortfolio(deps, human)).positions).toEqual([]); // the undo removes it
  });
});
