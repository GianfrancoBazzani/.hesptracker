// The MCP server of one request. Task 15 replaces the temporary tool with the tools of the spec (7.4).
import { McpServer } from "@modelcontextprotocol/server";

// The user and the OAuth client of the access token of the request.
export type Claims = { userId: string; clientId: string };

// One server for each request, for the user and the client of its token.
export function buildServer(claims: Claims): McpServer {
  const server = new McpServer({ name: "hesptracker", version: "0.1.0" });

  // Temporary tool: it shows that the token identifies the user and the client. Task 15 replaces it.
  server.registerTool(
    "whoami",
    { description: "Gives the user id and the OAuth client id of the access token." },
    async () => ({
      content: [{ type: "text", text: JSON.stringify(claims) }],
      structuredContent: { ...claims },
    }),
  );

  return server;
}
