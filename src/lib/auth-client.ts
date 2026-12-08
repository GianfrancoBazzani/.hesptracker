import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { createAuthClient } from "better-auth/react";

// The auth client of the pages. Its OAuth plugin carries the authorization request of an MCP
// client through the sign-in and the consent, and moves the browser to the next step.
export const authClient = createAuthClient({
  plugins: [oauthProviderClient()],
});
