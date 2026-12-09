import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/mcp/route";
import { GET } from "@/app/api/jobs/prices/route";
import { GET as SYNC_GET } from "@/app/api/jobs/sync/route";
import { deleteUserAccount, removeAgent } from "@/core";
import { rawQuery } from "@/db/raw";
import { getDeps } from "@/lib/deps";
import { runTool } from "@/mcp/run-tool";
import { makeAgent, makeUser, seedOAuthClient, type TestDeps } from "../helpers";

// The routes get the dependencies of the core from getDeps. Here getDeps gives a temporary
// database and the fake price provider, so that no test calls Kraken.
vi.mock("@/lib/deps", async () => {
  const { makeTestDeps } = await import("../helpers");
  const deps = await makeTestDeps();
  return { getDeps: () => deps };
});

// The claims of a verified token. The tests below set them to skip the check of the JWT, which
// needs keys and a token of Better Auth; all the code of the route after the check runs. With no
// claims set, the real requireMcpAuth runs.
const verified = vi.hoisted(() => ({ claims: null as null | { sub: string; azp: string } }));
vi.mock("@better-auth/mcp", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@better-auth/mcp")>();
  const requireMcpAuth: typeof actual.requireMcpAuth = (auth, handler, opts) => {
    const real = actual.requireMcpAuth(auth, handler, opts);
    return async (request) => (verified.claims ? handler(request, verified.claims) : real(request));
  };
  return { ...actual, requireMcpAuth };
});

// The MCP route gives a 401 status without a valid token (spec 10), and the challenge
// tells the MCP client where the metadata of the protected resource is (RFC 9728).
describe("POST /api/mcp", () => {
  const deps = getDeps() as TestDeps;

  // A tools/call request of the MCP client, with the token of the agent's client.
  async function callTool(claims: { sub: string; azp: string }, name: string, args: unknown = {}) {
    return post(claims, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  }

  // A POST of the MCP client with the given JSON-RPC body. The mock reads the claims when the
  // request starts, thus parallel calls with the same claims are correct.
  async function post(claims: { sub: string; azp: string }, body: unknown) {
    verified.claims = claims;
    try {
      return await POST(
        new Request("http://localhost/api/mcp", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
          body: JSON.stringify(body),
        }),
      );
    } finally {
      verified.claims = null;
    }
  }

  // The JSON-RPC answer: a JSON body, or one SSE event "message" with the JSON in its data line.
  async function rpcBody(res: Response): Promise<unknown> {
    const text = await res.text();
    const data = text.split("\n").find((line) => line.startsWith("data: "));
    return JSON.parse(data === undefined ? text : data.slice("data: ".length));
  }

  async function clientIdOf(userId: string, agentId: string): Promise<string> {
    const [row] = await rawQuery(deps.db, "SELECT oauth_client_id FROM agent WHERE user_id = ? AND id = ?", [userId, agentId]);
    return String(row.oauth_client_id);
  }

  it("refuses a request with no token", async () => {
    const res = await POST(new Request("http://localhost/api/mcp", { method: "POST", body: "{}" }));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toMatch(/resource_metadata/);
  });

  it("runs a tool call of a new client, which creates its agent record and records the call", async () => {
    const { userId } = await makeUser(deps, { baseCurrency: "EUR" });
    await seedOAuthClient(deps, "client-new", "Claude Code");
    const res = await callTool({ sub: userId, azp: "client-new" }, "get_context");
    expect(res.status).toBe(200);
    expect(await rpcBody(res)).toMatchObject({ result: { structuredContent: { baseCurrency: "EUR", callsign: "CLA" } } });
    const calls = await rawQuery(deps.db, "SELECT tool_name, status FROM tool_call WHERE user_id = ?", [userId]);
    expect(calls).toEqual([{ tool_name: "get_context", status: "OK" }]);
  });

  // R29 turns off the input validation of the SDK, so that runTool parses and records each call.
  // A call with arguments of a wrong type must pass the real SDK, reach runTool, give INVALID_FIELD,
  // and be in the trace (spec 7.5). An SDK that validated the input itself would refuse it first.
  it("gives INVALID_FIELD for arguments of a wrong type through the real SDK, and records the call (F17)", async () => {
    const { userId } = await makeUser(deps, { baseCurrency: "EUR" });
    await seedOAuthClient(deps, "client-bad-args", "Claude Code");
    const res = await callTool({ sub: userId, azp: "client-bad-args" }, "add_operations", { requestId: 5 });
    expect(res.status).toBe(200);
    expect(await rpcBody(res)).toMatchObject({
      result: { isError: true, content: [{ type: "text", text: expect.stringMatching(/^INVALID_FIELD: /) }] },
    });
    const calls = await rawQuery(deps.db, "SELECT tool_name, arguments, status FROM tool_call WHERE user_id = ?", [userId]);
    expect(calls).toEqual([
      { tool_name: "add_operations", arguments: JSON.stringify({ invalidFields: ["requestId", "operations"] }), status: "ERROR" },
    ]);
  });

  // The sync tools need the exchange connectors and the key ring: without them, sync_now gives INTERNAL.
  it("gives the sync tools the dependencies of the sync (plan 3, Task 6)", async () => {
    const { userId } = await makeUser(deps, { baseCurrency: "EUR" });
    await seedOAuthClient(deps, "client-sync", "Claude Code");
    const res = await callTool({ sub: userId, azp: "client-sync" }, "sync_now", { connectionId: "absent" });
    expect(res.status).toBe(200);
    expect(await rpcBody(res)).toMatchObject({
      result: { isError: true, content: [{ type: "text", text: expect.stringMatching(/^NOT_FOUND: /) }] },
    });
  });

  it("refuses the token of a removed agent, which stays valid until it expires", async () => {
    const { userId, human } = await makeUser(deps);
    const agent = await makeAgent(deps, userId);
    await removeAgent(deps, human, agent.agentId);
    const res = await callTool({ sub: userId, azp: await clientIdOf(userId, agent.agentId) }, "get_context");
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toMatch(/invalid_token/);
  });

  // The deletion of a user account removes the agent records, thus the check of a removed agent
  // does not stop this token. Without the check of the user, the first call writes an agent record
  // for a user that does not exist.
  it("refuses the token of a deleted user, which stays valid until it expires", async () => {
    const { userId, human } = await makeUser(deps);
    const agent = await makeAgent(deps, userId);
    const clientId = await clientIdOf(userId, agent.agentId);
    await deleteUserAccount(deps, human);
    const res = await callTool({ sub: userId, azp: clientId }, "get_context");
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toMatch(/invalid_token/);
    expect(await rawQuery(deps.db, "SELECT id FROM agent WHERE user_id = ?", [userId])).toEqual([]);
  });

  it("refuses an agent above the rate limit, and not a different agent of the user", async () => {
    const { userId } = await makeUser(deps);
    const agent = await makeAgent(deps, userId, "TST");
    const other = await makeAgent(deps, userId, "OTH");
    for (let i = 0; i < 60; i++) await runTool(deps, agent, "get_context", {});
    const res = await callTool({ sub: userId, azp: await clientIdOf(userId, agent.agentId) }, "get_context");
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(await res.json()).toMatchObject({ error: { message: expect.stringMatching(/^RATE_LIMITED: /) } });
    expect((await callTool({ sub: userId, azp: await clientIdOf(userId, other.agentId) }, "get_context")).status).toBe(200);
  });

  // One POST with a JSON-RPC batch could run up to 100 tool calls after one check of the limit.
  // MCP has no batch: the route refuses an array body before the MCP handler (R32).
  it("refuses a JSON-RPC batch, and runs none of its calls (R32, F3)", async () => {
    const { userId } = await makeUser(deps);
    const agent = await makeAgent(deps, userId);
    const batch = [1, 2, 3].map((id) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "get_context", arguments: {} } }));
    const res = await post({ sub: userId, azp: await clientIdOf(userId, agent.agentId) }, batch);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ jsonrpc: "2.0", error: { code: -32600 }, id: null });
    expect(await rawQuery(deps.db, "SELECT COUNT(*) AS n FROM tool_call WHERE user_id = ?", [userId])).toEqual([{ n: 0 }]);
  });

  // Parallel requests all pass the check of the route before a call is recorded. runTool counts
  // the window and records the call in one transaction before the tool runs (R32): at most 60 run.
  it("runs at most 60 tool calls of parallel requests of one agent in 60 seconds (R32, F3)", async () => {
    const { userId } = await makeUser(deps);
    const agent = await makeAgent(deps, userId);
    const claims = { sub: userId, azp: await clientIdOf(userId, agent.agentId) };
    const responses = await Promise.all(Array.from({ length: 70 }, () => callTool(claims, "get_context")));
    const outcomes = await Promise.all(
      responses.map(async (res) => {
        if (res.status === 429) return "429";
        expect(res.status).toBe(200);
        const body = (await rpcBody(res)) as { result: { isError?: boolean; content: { text: string }[] } };
        if (!body.result.isError) return "OK";
        expect(body.result.content[0].text).toMatch(/^RATE_LIMITED: /);
        return "RATE_LIMITED";
      }),
    );
    expect(outcomes.filter((o) => o === "OK")).toHaveLength(60);
    expect(await rawQuery(deps.db, "SELECT COUNT(*) AS n FROM tool_call WHERE user_id = ?", [userId])).toEqual([{ n: 60 }]);
  });
});

// A job route gives a 401 status without its secret (spec 10). The scheduler sends exactly
// "Authorization: Bearer <CRON_SECRET>"; any other value is refused.
describe("GET /api/jobs/prices", () => {
  const url = "http://localhost/api/jobs/prices";
  const call = (authorization?: string) =>
    GET(new Request(url, authorization === undefined ? {} : { headers: { authorization } }));

  it("refuses a request without the secret", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    expect((await call(`Bearer ${process.env.CRON_SECRET}x`)).status).toBe(401); // a longer value
    expect((await call(`bearer ${process.env.CRON_SECRET}`)).status).toBe(401); // the scheme is exact
  });

  it("runs the price update with the secret", async () => {
    const ok = await call(`Bearer ${process.env.CRON_SECRET}`);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ updated: 0, failed: 0 });
  });
});

// The sync job (plan 3, Task 6): the same secret, and the scheduler of Vercel calls it once a day.
// No user of this file has a connection, thus the job calls no connector.
describe("GET /api/jobs/sync", () => {
  it("refuses a request without the secret, and runs the sync of all the connections with it", async () => {
    expect((await SYNC_GET(new Request("http://localhost/api/jobs/sync"))).status).toBe(401);
    expect(
      (await SYNC_GET(new Request("http://localhost/api/jobs/sync", { headers: { authorization: "Bearer wrong" } }))).status,
    ).toBe(401);
    const ok = await SYNC_GET(
      new Request("http://localhost/api/jobs/sync", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }),
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ runs: 0, failed: 0 });
  });

  it("is in the schedule of Vercel, with the price job", () => {
    const config = JSON.parse(readFileSync(join(process.cwd(), "vercel.json"), "utf8")) as { crons: unknown[] };
    expect(config.crons).toEqual(
      expect.arrayContaining([
        { path: "/api/jobs/prices", schedule: "0 3 * * *" },
        { path: "/api/jobs/sync", schedule: "0 4 * * *" },
      ]),
    );
  });
});
