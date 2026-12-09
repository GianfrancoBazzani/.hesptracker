import { requireMcpAuth } from "@better-auth/mcp";
import { createResourceServerChallenge } from "@better-auth/oauth-provider";
import { createMcpHandler, type AuthInfo } from "@modelcontextprotocol/server";
import { APIError } from "better-auth/api";
import { checkAgentAccess, CoreError } from "@/core";
import { auth, MCP_RESOURCE } from "@/lib/auth";
import { getDeps } from "@/lib/deps";
import { buildServer, type Claims } from "@/mcp/server";

// The MCP server. Each request gets a new server for the user and the client of its token.
// The response mode is the default ("auto"): a tool sends no notification, thus each answer is one JSON body.
const mcpHandler = createMcpHandler(({ authInfo }) => {
  const userId = authInfo?.extra?.userId;
  if (!authInfo || typeof userId !== "string") throw new Error("The MCP request has no verified token.");
  return buildServer({ userId, clientId: authInfo.clientId });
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
    const refused = await refuseRemovedAgent(request, { userId: claims.sub, clientId: claims.azp });
    if (refused) return refused;
    const authInfo: AuthInfo = {
      token: request.headers.get("authorization")?.replace(/^\S+\s+/, "") ?? "",
      clientId: claims.azp,
      scopes: typeof claims.scope === "string" ? claims.scope.split(" ") : [],
      expiresAt: claims.exp,
      extra: { userId: claims.sub },
    };
    return mcpHandler.fetch(request, { authInfo });
  },
  { resource: MCP_RESOURCE },
);

// A JWT stays valid until it expires, also after the human removes the agent (spec 7.2). Thus each
// request checks the agent record. A removed agent gets the same 401 challenge as an invalid token
// (RFC 6750 `invalid_token`), so that its client asks the user for a new consent.
async function refuseRemovedAgent(request: Request, claims: Claims): Promise<Response | null> {
  try {
    await checkAgentAccess(getDeps(), claims);
    return null;
  } catch (error) {
    if (!(error instanceof CoreError) || error.code !== "AGENT_REMOVED") throw error;
    const challenge = createResourceServerChallenge(
      new APIError("UNAUTHORIZED", { error: "invalid_token", error_description: error.message }),
      MCP_RESOURCE,
      { request },
    );
    return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: error.message }, id: null }), {
      status: 401,
      headers: { ...Object.fromEntries(new Headers(challenge?.headers)), "Content-Type": "application/json" },
    });
  }
}

export const POST = handle;
export const GET = handle;
