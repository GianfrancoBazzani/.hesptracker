import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { addOperations, checkRateLimit, createAccount, getActivityItem, voidOperation } from "@/core";
import type { Actor, AgentActor } from "@/core";
import { rawQuery } from "@/db/raw";
import { INSTRUCTIONS } from "@/mcp/instructions";
import { runTool } from "@/mcp/run-tool";
import { tools } from "@/mcp/tools";
import { makeAccount, makeAgent, makeTestDeps, makeUser, op, seedPrice, type TestDeps } from "../helpers";
import { k, makeConnection, makeSyncTestDeps, type SyncTestDeps } from "../sync-helpers";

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

  it("declares the eleven tools, and no input has a user id or an agent id", () => {
    expect(tools.map((t) => t.name).sort()).toEqual([
      "add_operations",
      "create_account",
      "get_allocation",
      "get_context",
      "get_portfolio",
      "get_sync_status",
      "list_operations",
      "restore_operation",
      "search_assets",
      "sync_now",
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

  // The allocation by asset class shows the class that the agent gave, and no function corrects it
  // (allocation design 5.3): the hints give the words of the classes of search_assets.
  it("tells the agent the asset classes of a new MANUAL asset", async () => {
    const add = tools.find((t) => t.name === "add_operations")!;
    expect(JSON.stringify(z.toJSONSchema(add.inputSchema))).toMatch(/one of CRYPTO, STOCK, ETF, FUND, BOND, COMMODITY, REAL_ESTATE, CASH, OTHER/);
    const noDetails = await runTool(deps, agent, "add_operations", {
      requestId: "r-class",
      operations: [op({ accountId, asset: { source: "MANUAL", symbol: "GLD" } })],
    });
    expect(noDetails.content[0].text).toMatch(/ASSET_DETAILS_REQUIRED: .*one of CRYPTO, STOCK, ETF, FUND, BOND, COMMODITY, REAL_ESTATE, CASH, OTHER: the words of search_assets\. The class of an asset cannot change later\./);
  });

  it("gives the allocation with its basis, each row, and the positions with no price", async () => {
    // A user with an account and no operation: each list says so, and an account with no holding has the value 0.
    const none = (await runTool(deps, agent, "get_allocation", {})).content[0].text;
    expect(none).toContain("Total: 0. Positions with a value: 0.");
    expect(none).toMatch(/^By asset class:\n- none\nBy asset:\n- none$/m);
    expect(none).toContain(`- Main on Kraken: 0 (account id ${accountId})`);

    // 2 BTC at 30000 = 60000, and 10 GLD (MANUAL, no price) at 300 = 3000. The total invested is 63000.
    const gld = { source: "MANUAL", symbol: "GLD", name: "Gold fund", assetClass: "COMMODITY" } as const;
    const written = await addOperations(deps, agent, {
      requestId: "alloc",
      operations: [op({ accountId, quantity: "2", unitPrice: "30000" }), op({ accountId, asset: gld, quantity: "10", unitPrice: "300" })],
    });
    if (written.status !== "written") throw new Error(`The write gave ${JSON.stringify(written)}`);
    await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date: "2026-12-08", close: "40000", fetchedAt: deps.now().toISOString() });

    const tool = tools.find((t) => t.name === "get_allocation");
    expect(tool?.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: true });
    expect(tool?.description).toContain("the tracker records no cash balance and no transfer between accounts");
    expect(tool?.description).toContain("Tell the user the basis of the numbers");
    expect(INSTRUCTIONS).toMatch(/call get_allocation\. Do not add or divide the values of get_portfolio/);

    // The invested amount: all the positions, and the text says that it is the cost.
    const res = await runTool(deps, agent, "get_allocation", { basis: "INVESTED" });
    expect(res.isError).toBeUndefined();
    // The structured result is exact: 60000 ÷ 63000 × 100 and 3000 ÷ 63000 × 100, with 18 decimals.
    expect(res.structuredContent).toMatchObject({
      basis: "INVESTED", total: "63000", unpriced: { symbols: ["GLD"] },
      byClass: { rows: [{ weight: "95.238095238095238095" }, { weight: "4.761904761904761905" }] },
    });
    const text = res.content[0].text;
    expect(text).toMatch(/^Allocation in EUR at 2026-12-08T10:00:00\.000Z, by invested amount \(the cost of the positions, not their market value\), for all the accounts\.$/m);
    expect(text).toContain("Total: 63000. Positions with a value: 2.");
    expect(text).toContain("Positions with no price: GLD (invested 3000).");
    // The text gives each amount with two decimals, so that the agent does not round. A class names its assets.
    expect(text).toContain("- CRYPTO: 60000, 95.24 %, positions 1 (BTC)");
    expect(text).toContain("- COMMODITY: 3000, 4.76 %, positions 1 (GLD)");
    expect(text).toMatch(/- BTC \(BTC\): 60000, 95\.24 % \(asset id [^)]+\)/);
    expect(text).toContain(`- Main on Kraken: 63000, 100 % (account id ${accountId})`);
    expect(text).toMatch(/^By platform, always for all the accounts:\n- Kraken: 63000, 100 %$/m);
    expect(text).toContain("An account or a platform has its part, by quantity, of the invested amount of each asset. It is not the amount that the user paid in that account.");

    // No basis: GLD holds 3000 of the 63000 invested, thus the market value. The result names its basis.
    expect((await runTool(deps, agent, "get_allocation", {})).structuredContent).toMatchObject({ basis: "MARKET", total: "80000" });

    // The market value: 2 × 40000 = 80000. GLD is not in the values, and the text says so.
    const market = await runTool(deps, agent, "get_allocation", { basis: "MARKET", accountId });
    expect(market.structuredContent).toMatchObject({ basis: "MARKET", total: "80000", scope: { accountId } });
    expect(market.content[0].text).toContain("by market value, for the account Main on Kraken.");
    expect(market.content[0].text).toContain("Positions with no price: GLD (invested 3000). They are not in the values below. Call again with the basis INVESTED to get all the positions.");
    expect(market.content[0].text).not.toContain("It is not the amount that the user paid");

    // An incorrect input gives its code, and the agent the next step.
    expect((await runTool(deps, agent, "get_allocation", { basis: "COST" })).content[0].text).toMatch(/^INVALID_FIELD: /);
    expect((await runTool(deps, agent, "get_allocation", { accountId: "absent" })).content[0].text).toMatch(/^ACCOUNT_NOT_FOUND: .*Call get_context to get the accounts\.$/);
  });

  it("says in the text of get_allocation that a price is stale, and which positions have no account", async () => {
    // 2 BTC bought in Main and 1 BTC sold in Broker: Broker sold more than it bought, thus the position (1 BTC) has no account.
    const broker = await createAccount(deps, human, { platformName: "Trade Republic", name: "Broker" });
    const written = await addOperations(deps, agent, {
      requestId: "unassigned",
      operations: [
        op({ accountId, quantity: "2", unitPrice: "30000" }),
        op({ accountId: broker.id, type: "SELL", quantity: "1", unitPrice: "35000", executedAt: "2026-12-02T10:00:00Z" }),
      ],
    });
    if (written.status !== "written") throw new Error(`The write gave ${JSON.stringify(written)}`);
    // The price is 40 minutes old, and the provider is down: the read keeps it and marks it stale.
    await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date: "2026-12-08", close: "40000", fetchedAt: "2026-12-08T09:20:00.000Z" });
    deps.prices.failAll();

    const text = (await runTool(deps, agent, "get_allocation", { basis: "MARKET" })).content[0].text;
    expect(text).toContain("A price is stale.");
    expect(text).toContain(
      "Not assigned: BTC. An account sold more of the asset than it bought, thus the tracker cannot say which account holds it. Ask the user before you correct a sale: after a transfer between accounts the sale is correct, and the tracker cannot record a transfer.",
    );
    expect(text).toContain("- Not assigned: 40000, 100 %"); // 1 BTC at 40000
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

// The sync tools (plan 3, Task 6): an agent starts a sync and reads the state of the connections.
// The connector is the fake connector: no test calls Kraken.
describe("the sync tools", () => {
  let deps: SyncTestDeps;
  let human: Actor;
  let agent: AgentActor;
  let connectionId: string;

  beforeEach(async () => {
    deps = await makeSyncTestDeps();
    const user = await makeUser(deps, { timeZone: "Europe/Madrid", baseCurrency: "EUR" });
    human = user.human;
    agent = await makeAgent(deps, user.userId, "TST");
    connectionId = await makeConnection(deps, human, [k("S1", "BTC", "EUR", "BUY", "1")]);
  });

  it("declares the hints of the sync tools, and tells the agent never to ask for an exchange key", () => {
    expect(tools.find((t) => t.name === "sync_now")?.annotations).toMatchObject({ readOnlyHint: false, openWorldHint: true });
    expect(tools.find((t) => t.name === "get_sync_status")?.annotations).toMatchObject({ readOnlyHint: true });
    expect(INSTRUCTIONS).toMatch(/exchange key only in the Settings page[\s\S]*never ask for a key in the conversation/);
  });

  it("starts a sync, links the call to the SYNC_RUN item, and gives a failed run as an error with its counts", async () => {
    const status = await runTool(deps, agent, "get_sync_status", {});
    expect(status.isError).toBeUndefined();
    expect(status.structuredContent).toMatchObject({ connections: [{ id: connectionId, lastError: null }] });

    const run = await runTool(deps, agent, "sync_now", { connectionId });
    expect(run.isError).toBeUndefined();
    expect(run.structuredContent).toMatchObject({ status: "DONE", written: 1 });
    const runItem = await getActivityItem(deps, human, (run.structuredContent as { activityId: string }).activityId);
    expect(runItem.toolCalls).toMatchObject([{ toolName: "sync_now", status: "OK" }]); // the trace of the agent

    deps.connector.failOnPage(deps.connector.calls.length + 1, new Error("boom"));
    const failedRun = await runTool(deps, agent, "sync_now", { connectionId });
    expect(failedRun.isError).toBe(true);
    expect(failedRun.content[0].text).toBe("INTERNAL: Something went wrong.");
    expect(failedRun.structuredContent).toMatchObject({ status: "FAILED", written: 0, skippedCount: 0, error: { code: "INTERNAL" } });
    const failedItem = await getActivityItem(deps, human, (failedRun.structuredContent as { activityId: string }).activityId);
    expect(failedItem.toolCalls).toMatchObject([{ toolName: "sync_now", status: "ERROR" }]);
    expect((await runTool(deps, agent, "get_sync_status", {})).structuredContent).toMatchObject({
      connections: [{ id: connectionId, lastError: "INTERNAL: Something went wrong." }],
    });
  });

  it("tells the agent the next step when the connection is absent or a sync already runs", async () => {
    const other = await makeUser(deps, { timeZone: "Europe/Madrid", baseCurrency: "EUR" });
    const otherUserAgent = await makeAgent(deps, other.userId, "OTH");
    const notFound = await runTool(deps, otherUserAgent, "sync_now", { connectionId });
    expect(notFound.isError).toBe(true);
    expect(notFound.content[0].text).toMatch(/^NOT_FOUND: .*Call get_sync_status to get the connections\.$/);

    await rawQuery(deps.db, "UPDATE exchange_connection SET locked_at = ? WHERE id = ?", [deps.now().toISOString(), connectionId]);
    const running = await runTool(deps, agent, "sync_now", { connectionId });
    expect(running.isError).toBe(true);
    expect(running.content[0].text).toBe("SYNC_ALREADY_RUNNING: A sync already runs. Call get_sync_status later.");
  });
});
