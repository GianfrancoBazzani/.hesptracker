import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/mcp/route";
import { GET } from "@/app/api/jobs/prices/route";

// The routes get the dependencies of the core from getDeps. Here getDeps gives a temporary
// database and the fake price provider, so that no test calls Kraken.
vi.mock("@/lib/deps", async () => {
  const { makeTestDeps } = await import("../helpers");
  const deps = await makeTestDeps();
  return { getDeps: () => deps };
});

// The MCP route gives a 401 status without a valid token (spec 10), and the challenge
// tells the MCP client where the metadata of the protected resource is (RFC 9728).
describe("POST /api/mcp", () => {
  it("refuses a request with no token", async () => {
    const res = await POST(new Request("http://localhost/api/mcp", { method: "POST", body: "{}" }));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toMatch(/resource_metadata/);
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
