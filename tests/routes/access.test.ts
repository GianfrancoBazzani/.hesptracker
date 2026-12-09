import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/mcp/route";

// The MCP route gives a 401 status without a valid token (spec 10), and the challenge
// tells the MCP client where the metadata of the protected resource is (RFC 9728).
describe("POST /api/mcp", () => {
  it("refuses a request with no token", async () => {
    const res = await POST(new Request("http://localhost/api/mcp", { method: "POST", body: "{}" }));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toMatch(/resource_metadata/);
  });
});
