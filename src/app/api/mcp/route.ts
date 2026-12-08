import { randomUUID } from "node:crypto";
import { requireMcpAuth } from "@better-auth/mcp";
import { createResourceServerChallenge } from "@better-auth/oauth-provider";
import { createMcpHandler, type AuthInfo } from "@modelcontextprotocol/server";
import { APIError } from "better-auth/api";
import { checkAgentAccess, checkRateLimit, CoreError, type Deps } from "@/core";
import { MCP_RATE_WINDOW_MS } from "@/core/limits";
import { auth, MCP_RESOURCE } from "@/lib/auth";
import { getDeps } from "@/lib/deps";
import { buildServer, type Claims } from "@/mcp/server";

// The MCP server. Each request gets a new server for the user and the client of its token.
// The response mode is the default ("auto"): a tool sends no notification, thus each answer is one JSON body.
const mcpHandler = createMcpHandler(({ authInfo }) => {
  const userId = authInfo?.extra?.userId;
  const requestId = authInfo?.extra?.requestId;
  if (!authInfo || typeof userId !== "string" || typeof requestId !== "string")
    throw new Error("The MCP request has no verified token.");
  return buildServer(getDeps(requestId), { userId, clientId: authInfo.clientId });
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
    // One request id for the log lines of this HTTP request.
    const requestId = randomUUID();
    const refused = await guard(request, getDeps(requestId), { userId: claims.sub, clientId: claims.azp });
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
// - An agent above the rate limit gets a 429 status with Retry-After (spec 15).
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

// A JSON-RPC error body with no request id, as the MCP transport gives for a refused request.
function jsonRpcError(status: number, message: string, headers: Record<string, string>): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}

export const POST = handle;
export const GET = handle;
