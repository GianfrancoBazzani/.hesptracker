import { randomUUID } from "node:crypto";
import { requireMcpAuth } from "@better-auth/mcp";
import { createResourceServerChallenge } from "@better-auth/oauth-provider";
import { createMcpHandler, type AuthInfo } from "@modelcontextprotocol/server";
import { APIError } from "better-auth/api";
import { checkAgentAccess, checkRateLimit, CoreError, type Deps } from "@/core";
import { MCP_RATE_WINDOW_MS } from "@/core/limits";
import { auth, MCP_RESOURCE } from "@/lib/auth";
import { getSyncDeps } from "@/lib/sync-deps";
import { buildServer, type Claims } from "@/mcp/server";

// The MCP server. Each request gets a new server for the user and the client of its token.
// The response mode is the default ("auto"): a request of the 2026-07-28 protocol gets one JSON body,
// because a tool sends no notification; a legacy request can get one SSE event (the tests read both).
const mcpHandler = createMcpHandler(({ authInfo }) => {
  const userId = authInfo?.extra?.userId;
  const requestId = authInfo?.extra?.requestId;
  if (!authInfo || typeof userId !== "string" || typeof requestId !== "string")
    throw new Error("The MCP request has no verified token.");
  return buildServer(getSyncDeps(requestId), { userId, clientId: authInfo.clientId });
});

// requireMcpAuth verifies the access token: signature, issuer, audience (this resource), and expiry.
// Without a valid token it gives a 401 status with the RFC 9728 challenge.
const handle = requireMcpAuth(
  auth,
  async (request, claims) => {
    // A token of a user has the user id in `sub` and the OAuth client in `azp` (a required claim).
    if (typeof claims.sub !== "string" || typeof claims.azp !== "string") {
      return new Response(null, { status: 401 });
    }
    // MCP has no JSON-RPC batch. A batch would run many tool calls after one check of the route (R32).
    if (await isBatch(request))
      return jsonRpcError(400, "INVALID_REQUEST: A JSON-RPC batch is not accepted. Send one message in each request.", {}, -32600);
    // One request id for the log lines of this HTTP request.
    const requestId = randomUUID();
    const refused = await guard(request, getSyncDeps(requestId), { userId: claims.sub, clientId: claims.azp });
    if (refused) return refused;
    const authInfo: AuthInfo = {
      token: request.headers.get("authorization")?.replace(/^\S+\s+/, "") ?? "",
      clientId: claims.azp,
      scopes: typeof claims.scope === "string" ? claims.scope.split(" ") : [],
      expiresAt: claims.exp,
      extra: { userId: claims.sub, requestId },
    };
    return mcpHandler.fetch(request, { authInfo });
  },
  { resource: MCP_RESOURCE },
);

// The checks of each request with a valid token, before the MCP handler:
// - A JWT stays valid until it expires, also after the human removes the agent (spec 7.2). A
//   removed agent gets the same 401 challenge as an invalid token (RFC 6750 `invalid_token`), so
//   that its client asks the user for a new consent.
// - An agent above the rate limit gets a 429 status with Retry-After (spec 15). This is the fast
//   check of each request. The exact count is in runTool, which counts and records each call in one
//   transaction before the tool runs (R32): a call that passed this check while other calls ran
//   can still give the tool error RATE_LIMITED.
async function guard(request: Request, deps: Deps, claims: Claims): Promise<Response | null> {
  try {
    await checkAgentAccess(deps, claims);
    await checkRateLimit(deps, claims);
    return null;
  } catch (error) {
    if (!(error instanceof CoreError)) throw error;
    if (error.code === "AGENT_REMOVED") {
      const challenge = createResourceServerChallenge(
        new APIError("UNAUTHORIZED", { error: "invalid_token", error_description: error.message }),
        MCP_RESOURCE,
        { request },
      );
      return jsonRpcError(401, error.message, Object.fromEntries(new Headers(challenge?.headers)));
    }
    if (error.code === "RATE_LIMITED")
      return jsonRpcError(429, `${error.code}: ${error.message}`, { "Retry-After": String(MCP_RATE_WINDOW_MS / 1000) });
    throw error;
  }
}

// True if the body of a POST is a JSON array. The check reads a copy: the MCP handler reads the body.
// A body that is not JSON is not a batch; the MCP handler gives its parse error.
async function isBatch(request: Request): Promise<boolean> {
  if (request.method !== "POST") return false;
  try {
    return Array.isArray(await request.clone().json());
  } catch {
    return false;
  }
}

// A JSON-RPC error body with no request id, as the MCP transport gives for a refused request.
// -32000 is a server error; -32600 is an invalid request.
function jsonRpcError(status: number, message: string, headers: Record<string, string>, code = -32000): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code, message }, id: null }), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}

// A sync_now call can run for SYNC_BUDGET_MS (45 seconds), within this maximum of the function.
export const maxDuration = 60;

export const POST = handle;
export const GET = handle;
