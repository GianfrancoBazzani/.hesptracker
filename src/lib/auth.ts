import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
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
      // The GitHub login, for the allowlist. The user cannot change it.
      githubLogin: { type: "string", required: false, input: false },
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
    }),
    // MCP clients identify themselves with a Client ID Metadata Document.
    cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
  ],
});
