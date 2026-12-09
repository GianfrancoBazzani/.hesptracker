"use client";

import { authClient } from "@/lib/auth-client";

// The auth client sends the signed authorization request of the page, then moves the browser
// back to the MCP client, with the code or with the refusal.
export function ConsentButtons() {
  return (
    <div>
      <button type="button" onClick={() => authClient.oauth2.consent({ accept: true })}>
        Allow
      </button>
      <button type="button" onClick={() => authClient.oauth2.consent({ accept: false })}>
        Deny
      </button>
    </div>
  );
}
