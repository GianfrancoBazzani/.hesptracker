import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { addOperations, checkRateLimit, getActivityItem, voidOperation } from "@/core";
import type { Actor, AgentActor } from "@/core";
import { rawQuery } from "@/db/raw";
import { INSTRUCTIONS } from "@/mcp/instructions";
import { runTool } from "@/mcp/run-tool";
import { tools } from "@/mcp/tools";
import { makeAccount, makeAgent, makeTestDeps, makeUser, op, type TestDeps } from "../helpers";

// The MCP tools, called as the route calls them: runTool with an agent actor (spec 7.4, 7.5).
// The clock is at 2026-12-08T10:00:00Z and moves only with clock.set.
describe("the MCP tools", () => {
  let deps: TestDeps;
  let userId: string;
  let human: Actor;
  let agent: AgentActor;
  let otherAgent: AgentActor;
  let accountId: string;

  beforeEach(async () => {
    deps = await makeTestDeps();
    ({ userId, human } = await makeUser(deps, { timeZone: "Europe/Madrid", baseCurrency: "EUR" }));
    agent = await makeAgent(deps, userId, "TST");
    otherAgent = await makeAgent(deps, userId, "OTH");
    accountId = (await makeAccount(deps, human)).id;
  });

  async function countActivity(type: string): Promise<number> {
    const [row] = await rawQuery(deps.db, "SELECT COUNT(*) AS n FROM activity WHERE user_id = ? AND type = ?", [userId, type]);
    return Number(row.n);
  }

  async function countToolCalls(filter: { status?: "OK" | "ERROR"; agentId?: string }): Promise<number> {
    const [row] = await rawQuery(
      deps.db,
      "SELECT COUNT(*) AS n FROM tool_call WHERE user_id = ? AND (? IS NULL OR status = ?) AND (? IS NULL OR agent_id = ?)",
      [userId, filter.status ?? null, filter.status ?? null, filter.agentId ?? null, filter.agentId ?? null],
    );
    return Number(row.n);
  }

  // The OAuth client id of the agent record, as the route reads it from the token.
  async function clientIdOf(actor: AgentActor): Promise<string> {
    const [row] = await rawQuery(deps.db, "SELECT oauth_client_id FROM agent WHERE user_id = ? AND id = ?", [userId, actor.agentId]);
    return String(row.oauth_client_id);
  }

  it("declares the eight tools, and no input has a user id or an agent id", () => {
    expect(tools.map((t) => t.name).sort()).toEqual([
      "add_operations",
      "create_account",
      "get_context",
      "get_portfolio",
      "list_operations",
      "restore_operation",
      "search_assets",
      "void_operation",
    ]);
    for (const t of tools) expect(JSON.stringify(z.toJSONSchema(t.inputSchema))).not.toMatch(/userId|agentId|user_id|agent_id/);
  });

  it("writes with one call, records the trace, and gives each error with its code", async () => {
    const res = await runTool(deps, agent, "add_operations", { requestId: "r1", operations: [op({ accountId })], extra: "x" });
    expect(res.isError).toBeUndefined();
    expect(res.structuredContent).toMatchObject({ status: "written", operations: [{ quantity: "1", unitPrice: "100" }] }); // raw decimal strings
    const item = await getActivityItem(deps, human, (res.structuredContent as { activityId: string }).activityId);
    expect(item.toolCalls).toMatchObject([{ toolName: "add_operations", status: "OK" }]); // the trace of the item
    expect(JSON.stringify(item.toolCalls[0].args)).not.toContain("extra"); // only the parsed input is stored

    const bad = await runTool(deps, agent, "add_operations", {
      requestId: "r2",
      operations: [op({ accountId, quantity: "2", currency: "USD" })],
    });
    expect(bad.isError).toBe(true);
    expect(bad.structuredContent).toMatchObject({ status: "rejected", errors: [{ code: "CURRENCY_MISMATCH" }] });
    expect(bad.content[0].text).toMatch(/^0 CURRENCY_MISMATCH: /m); // each issue: index code: message
    expect(await countActivity("OPERATIONS_ADDED")).toBe(1); // a call that fails adds no item
    expect(await countToolCalls({ status: "ERROR" })).toBe(1); // but it is in the trace table

    // A field of the wrong type: the record holds the paths of the issues, not the values.
    expect((await runTool(deps, agent, "add_operations", { requestId: 5 })).content[0].text).toMatch(/INVALID_FIELD/);
    const [invalid] = await rawQuery(deps.db, "SELECT arguments, status FROM tool_call WHERE user_id = ? ORDER BY rowid DESC LIMIT 1", [userId]);
    expect(invalid).toEqual({ arguments: JSON.stringify({ invalidFields: ["requestId", "operations"] }), status: "ERROR" });

    expect((await runTool(deps, agent, "nope", {})).isError).toBe(true);

    // An error of the core gives its code and its message.
    const missing = await runTool(deps, agent, "void_operation", { operationId: "absent" });
    expect(missing).toMatchObject({ isError: true, content: [{ type: "text", text: expect.stringMatching(/^NOT_FOUND: /) }] });
  });

  it("links the create_account call to its ACCOUNT_CREATED item, as the trace of the item (F2)", async () => {
    const res = await runTool(deps, agent, "create_account", { platformName: "Kraken", name: "Savings" });
    expect(res.isError).toBeUndefined();
    const [row] = await rawQuery(deps.db, "SELECT id FROM activity WHERE user_id = ? AND type = 'ACCOUNT_CREATED' AND agent_id = ?", [
      userId,
      agent.agentId,
    ]);
    const item = await getActivityItem(deps, human, String(row.id));
    expect(item.toolCalls).toMatchObject([{ toolName: "create_account", status: "OK", args: { platformName: "Kraken", name: "Savings" } }]);
  });

  // R38: Kraken gives no full names. The agent searches the ticker, and tries the ticker before it
  // writes a MANUAL asset, which has no price and which the sync would count a second time.
  it("tells the agent to search by the ticker, and to try the ticker before a MANUAL asset (R38, F15)", async () => {
    const search = tools.find((t) => t.name === "search_assets")!;
    expect(search.description).toMatch(/ticker/);
    expect(JSON.stringify(z.toJSONSchema(search.inputSchema))).toMatch(/ticker/); // the query is a ticker, not a name
    const none = (await runTool(deps, agent, "search_assets", { query: "bitcoin" })).content[0].text;
    expect(none).toMatch(/^No match\./);
    expect(none.indexOf("ticker")).toBeGreaterThan(-1);
    expect(none.indexOf("ticker")).toBeLessThan(none.indexOf("MANUAL"));
    expect(INSTRUCTIONS).toMatch(/ticker[\s\S]*BTC[\s\S]*MANUAL/);
  });

  it("names each position with an incomplete history in the text of get_portfolio", async () => {
    // Buy 1 DOT, sell 1 DOT, void the buy: the sale is larger than the held quantity.
    deps.prices.current("DOT", "EUR", "5");
    const dot = { source: "KRAKEN", symbol: "DOT" } as const;
    const written = await addOperations(deps, agent, {
      requestId: "dot",
      operations: [
        op({ accountId, asset: dot, quantity: "1", unitPrice: "5", executedAt: "2026-12-02T10:00:00Z" }),
        op({ accountId, asset: dot, type: "SELL", quantity: "1", unitPrice: "6", executedAt: "2026-12-03T10:00:00Z" }),
      ],
    });
    if (written.status !== "written") throw new Error(`The write gave ${JSON.stringify(written)}`);
    await voidOperation(deps, agent, written.operations[0].id);
    const agentWithIncompleteDot = agent;

    expect((await runTool(deps, agentWithIncompleteDot, "get_portfolio", {})).content[0].text).toMatch(
      new RegExp("DOT.*Record the missing purchase", "s"), // the flag s: "." also matches a line end
    );
  });

  it("limits the calls of each agent", async () => {
    const claims = { userId, clientId: await clientIdOf(agent) };
    await checkRateLimit(deps, claims); // below the limit: no error
    for (let i = await countToolCalls({ agentId: agent.agentId }); i < 60; i++) await runTool(deps, agent, "get_context", {});
    await expect(checkRateLimit(deps, claims)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await checkRateLimit(deps, { userId, clientId: await clientIdOf(otherAgent) }); // a different agent passes
    await checkRateLimit(deps, { userId, clientId: "a-client-with-no-record" }); // a client with no record passes
    deps.clock.set("2026-12-08T10:01:01Z");
    await checkRateLimit(deps, claims); // after 60 seconds: no error
  });

  it("counts and records each call before it runs, thus parallel calls cannot pass the limit (R32, F3)", async () => {
    const results = await Promise.all(Array.from({ length: 70 }, () => runTool(deps, agent, "get_context", {})));
    expect(results.filter((r) => !r.isError)).toHaveLength(60);
    const refused = results.filter((r) => r.isError);
    expect(refused).toHaveLength(10);
    for (const r of refused) expect(r.content[0].text).toMatch(/^RATE_LIMITED: /);
    expect(await countToolCalls({ agentId: agent.agentId })).toBe(60); // a refused call is not recorded
    expect(await countToolCalls({ agentId: agent.agentId, status: "OK" })).toBe(60); // each call that ran is completed
    // Also a call with bad input or of an unknown tool counts, and is refused above the limit.
    expect((await runTool(deps, agent, "add_operations", { requestId: 5 })).content[0].text).toMatch(/^RATE_LIMITED: /);
    expect((await runTool(deps, agent, "nope", {})).content[0].text).toMatch(/^RATE_LIMITED: /);
    expect((await runTool(deps, otherAgent, "get_context", {})).isError).toBeUndefined(); // the limit is for each agent
    deps.clock.set("2026-12-08T10:01:01Z");
    expect((await runTool(deps, agent, "get_context", {})).isError).toBeUndefined(); // after 60 seconds
  });
});
