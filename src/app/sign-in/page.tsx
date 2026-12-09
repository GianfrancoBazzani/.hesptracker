"use client";

import { authClient } from "@/lib/auth-client";

// Plan 2 gives this page its final look. If an MCP client started the sign-in, the auth client
// carries its authorization request through the GitHub login.
export default function SignInPage() {
  return (
    <main>
      <h1>.hespTracker</h1>
      <button type="button" onClick={() => authClient.signIn.social({ provider: "github", callbackURL: "/" })}>
        Log in with GitHub
      </button>
    </main>
  );
}
