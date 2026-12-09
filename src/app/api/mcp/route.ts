import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler, type AuthInfo } from "@modelcontextprotocol/server";
import { auth, MCP_RESOURCE } from "@/lib/auth";
import { buildServer } from "@/mcp/server";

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
  (request, claims) => {
    // A token of a user has the user id in `sub` and the OAuth client in `azp` (a required claim).
    if (typeof claims.sub !== "string" || typeof claims.azp !== "string") {
      return new Response(null, { status: 401 });
    }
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

export const POST = handle;
export const GET = handle;
