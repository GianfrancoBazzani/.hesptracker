import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/mcp/route";
import { GET } from "@/app/api/jobs/prices/route";
import { removeAgent } from "@/core";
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
    verified.claims = claims;
    try {
      return await POST(
        new Request("http://localhost/api/mcp", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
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

  it("refuses the token of a removed agent, which stays valid until it expires", async () => {
    const { userId, human } = await makeUser(deps);
    const agent = await makeAgent(deps, userId);
    await removeAgent(deps, human, agent.agentId);
    const res = await callTool({ sub: userId, azp: await clientIdOf(userId, agent.agentId) }, "get_context");
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toMatch(/invalid_token/);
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
