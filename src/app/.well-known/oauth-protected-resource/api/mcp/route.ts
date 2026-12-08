import { auth } from "@/lib/auth";

// The metadata of the protected resource /api/mcp (RFC 9728). The MCP plugin of Better Auth
// serves it; the route only gives it the request, because it is outside /api/auth.
export function GET(request: Request): Promise<Response> {
  return auth.handler(request);
}
