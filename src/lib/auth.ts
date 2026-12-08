// The Better Auth configuration: the GitHub sign-in with the allowlist, the OAuth server for the MCP
// clients (the MCP plugin and client metadata documents), and the rate limit of the auth routes.
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { jwt } from "better-auth/plugins";
import * as authSchema from "@/db/auth-schema";
import { isAllowed } from "@/lib/allowlist";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";

// The protected resource: the MCP route. Each access token is bound to it.
export const MCP_RESOURCE = new URL("/api/mcp", env.BETTER_AUTH_URL).href;

export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(getDb(), { provider: "sqlite", schema: authSchema }),
  // Our table "account" holds the accounts on a platform (spec 6.1). The linked logins are "auth_account".
  account: { modelName: "auth_account" },
  user: {
    additionalFields: {
      // The GitHub login, for the allowlist. Not `input: false`: Better Auth drops such a field from
      // the GitHub profile (mapProfileToUser), and the allowlist hook then sees no login. Only the
      // GitHub callback creates a user, and hooks.before refuses the field on /update-user.
      githubLogin: { type: "string", required: false },
    },
  },
  socialProviders: {
    github: {
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
      mapProfileToUser: (profile) => ({ githubLogin: profile.login }),
    },
  },
  databaseHooks: {
    user: {
      create: {
        // A user who is not in the allowlist cannot create a user account (spec 10).
        before: async (user) => {
          const login = typeof user.githubLogin === "string" ? user.githubLogin : null;
          return isAllowed(login, env.GITHUB_ALLOWLIST) ? undefined : false;
        },
      },
    },
  },
  hooks: {
    // The GitHub login comes from GitHub only. The user cannot change it.
    before: createAuthMiddleware(async (ctx) => {
      const body: unknown = ctx.body;
      if (ctx.path === "/update-user" && typeof body === "object" && body !== null && "githubLogin" in body) {
        throw new APIError("BAD_REQUEST", {
          code: "GITHUB_LOGIN_READ_ONLY",
          message: "The GitHub login comes from GitHub and cannot be changed.",
        });
      }
    }),
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    customRules: {
      "/sign-in/*": { window: 60, max: 10 },
    },
  },
  // The access tokens come from /oauth2/token. The JWT plugin must not give a session JWT
  // signed with the same key (Better Auth MCP documentation).
  disabledPaths: ["/token"],
  plugins: [
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      loginPage: "/sign-in",
      consentPage: "/consent",
      resource: MCP_RESOURCE,
      // Only a user grants access. A token of the grant client_credentials has no user.
      grantTypes: ["authorization_code", "refresh_token"],
      // No user creates, changes, or deletes an OAuth client through the /oauth2/*-client endpoints
      // (R33). Else a signed-in user could register a client named "Claude Code" with their own
      // redirect URI, and get the token of a different user who allows it on the Consent page.
      // An MCP client identifies itself with its metadata document (cimd below), which does not
      // pass this check. Reading a client of the user (read, list) stays allowed.
      clientPrivileges: ({ action }) => action === "read" || action === "list",
    }),
    // MCP clients identify themselves with a Client ID Metadata Document.
    cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
  ],
});
