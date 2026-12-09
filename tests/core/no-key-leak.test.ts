import { describe, expect, it } from "vitest";
import { z } from "zod";
import { addConnection, CoreError, getActivityItem, listActivity, listConnections, listOperations, syncNow } from "@/core";
import { rawQuery } from "@/db/raw";
import { runTool } from "@/mcp/run-tool";
import { tools } from "@/mcp/tools";
import { makeAgent, makeUser, op } from "../helpers";
import { k, makeSyncTestDeps } from "../sync-helpers";

// The anti-goal "an exchange key goes through the conversation, appears in a tool result, or appears
// in a log" (spec 2, 10, 12; plan 3, Task 8). A key and a secret go in through addConnection, the
// function of the Settings page. Then the runs of the sync, the errors of the exchange that hold
// the two values, and each tool: no result, no stored row, and no log line holds them.
const KEY = "PLAIN-KEY-123";
const SECRET = "PLAIN-SECRET-456";

// An error and its cause as text: JSON.stringify writes an Error as {}.
function errorText(error: unknown): unknown {
  if (!(error instanceof Error)) return String(error);
  return { name: error.name, message: error.message, stack: error.stack, cause: errorText(error.cause) };
}

describe("no exchange key leaks", () => {
  it("gives, stores, and logs no key and no secret, also after the errors of the exchange that hold them", async () => {
    const deps = await makeSyncTestDeps();
    const { userId, human } = await makeUser(deps, { timeZone: "Europe/Madrid" });
    const agent = await makeAgent(deps, userId, "TST");
    const outputs: unknown[] = [];

    // The user adds a connection with the key and the secret. The orders are in EUR: the base currency is EUR.
    deps.connector.setOrders([k("L1", "BTC", "EUR", "BUY", "2"), k("L2", "ETH", "EUR", "BUY", "1"), k("L3", "BTC", "EUR", "SELL", "1")]);
    const connection = await addConnection(deps, human, { apiKey: KEY, apiSecret: SECRET });
    const { id: connectionId, accountId } = connection;
    outputs.push(connection);

    // One sync is correct.
    const done = await syncNow(deps, human, { connectionId });
    expect(done).toMatchObject({ status: "DONE", written: 3 });
    outputs.push(done);

    // One sync fails with an error text that holds the two values, in its message and in its cause.
    const plain = new Error(`EAPI:Invalid nonce key=${KEY} sign=${SECRET}`);
    plain.cause = new Error(`ETIMEDOUT ${KEY} ${SECRET}`);
    deps.connector.failOnPage(2, plain); // page 1 was the call of the first sync
    const failed = await syncNow(deps, human, { connectionId });
    expect(failed).toMatchObject({ status: "FAILED", error: { code: "INTERNAL", message: "Something went wrong." } });
    outputs.push(failed);
    // A CoreError whose message holds the two values, in a run that an agent starts: the message is
    // stored and given without them.
    deps.connector.failOnPage(3, new CoreError("CONNECTOR_UNAVAILABLE", `Kraken did not answer: key=${KEY} sign=${SECRET}`));
    const failedByTool = await runTool(deps, agent, "sync_now", { connectionId });
    expect(failedByTool.isError).toBe(true);
    expect(failedByTool.content[0].text).toMatch(/^CONNECTOR_UNAVAILABLE: Kraken did not answer: /);
    outputs.push(failedByTool, await listConnections(deps, human)); // the last error of the run that failed

    // One more addConnection, of a second user, fails in the same way. Nothing is stored for it.
    const other = await makeUser(deps);
    const refusedKey = new Error(`EAPI:Invalid key key=${KEY} sign=${SECRET}`);
    refusedKey.cause = new Error(`ECONNRESET ${KEY} ${SECRET}`);
    deps.connector.failCheck(refusedKey);
    const refused = await addConnection(deps, other.human, { apiKey: KEY, apiSecret: SECRET }).catch((e: unknown) => e);
    expect(refused).toMatchObject({ code: "INTERNAL", message: "Something went wrong." });
    expect(await listConnections(deps, other.human)).toEqual([]);
    outputs.push(errorText(refused), (await listActivity(deps, other.human, {})).items);

    // The detail of each error is in the log, thus the checks below see it, without the two values.
    const log = deps.logLines.join("\n");
    for (const detail of ["EAPI:Invalid nonce", "ETIMEDOUT", "EAPI:Invalid key", "ECONNRESET", "[removed]"]) expect(log).toContain(detail);

    // Each of the eleven tools, with one valid input.
    const [operation] = (await listOperations(deps, human, { accountId })).operations;
    const validArgs: Record<string, unknown> = {
      get_context: {},
      search_assets: { query: "BTC" },
      create_account: { platformName: "Kraken", name: "Second" },
      add_operations: { requestId: "leak-1", operations: [op({ accountId })] },
      list_operations: { accountId, includeVoided: true },
      void_operation: { operationId: operation.id },
      restore_operation: { operationId: operation.id }, // void_operation runs before it, in the sequence of `tools`
      get_portfolio: {},
      get_allocation: { accountId },
      get_sync_status: {},
      sync_now: { connectionId },
    };
    expect(Object.keys(validArgs).sort()).toEqual(tools.map((t) => t.name).sort()); // a new tool needs its input
    for (const t of tools) {
      const result = await runTool(deps, agent, t.name, validArgs[t.name]);
      expect(result.isError, `${t.name}: ${result.content[0].text}`).toBeUndefined();
      outputs.push(result);
    }

    // An agent sends a key by mistake: the parse removes the fields, and the run uses the stored key.
    const withKey = await runTool(deps, agent, "sync_now", { connectionId, apiKey: KEY, apiSecret: SECRET });
    expect(withKey.isError).toBeUndefined();
    outputs.push(withKey);

    // The reads of the human: the connections, each activity item, and its detail with its trace.
    outputs.push(await listConnections(deps, human));
    const { items, nextCursor } = await listActivity(deps, human, { limit: 100 });
    expect(nextCursor).toBeNull();
    expect(items.filter((item) => item.type === "SYNC_RUN")).toHaveLength(5);
    outputs.push(items);
    for (const item of items) outputs.push(await getActivityItem(deps, human, item.id));

    // The stored rows of all the users, and each log line.
    const toolCalls = await rawQuery(deps.db, "SELECT * FROM tool_call");
    expect(toolCalls.filter((row) => row.tool_name === "sync_now")).toHaveLength(3);
    outputs.push(
      toolCalls,
      await rawQuery(deps.db, "SELECT * FROM activity"),
      await rawQuery(deps.db, "SELECT * FROM exchange_connection"),
      deps.logLines,
    );

    const text = JSON.stringify(outputs);
    expect(text).not.toContain(KEY);
    expect(text).not.toContain(SECRET);
  });

  it("gives no tool an input for a key", () => {
    for (const t of tools) {
      // The JSON Schema of the code, and the one that the MCP server gives in tools/list.
      expect(JSON.stringify(z.toJSONSchema(t.inputSchema)), t.name).not.toMatch(/apiKey|apiSecret|api_key|secret/i);
      expect(JSON.stringify(z.toJSONSchema(t.inputSchema, { io: "input" })), t.name).not.toMatch(/apiKey|apiSecret|api_key|secret/i);
    }
  });
});
