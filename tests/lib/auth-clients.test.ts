import { randomUUID } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { migrate } from "@/db/migrate";
import { rawQuery } from "@/db/raw";
import { auth } from "@/lib/auth";
import { getDb } from "@/lib/db";

const BASE = "http://localhost:3000";

// The cookies of a response, as the header of the next request.
function cookiesOf(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

// A signed-in user, through the real path of a GitHub login (the allowlist is empty in the tests).
// Only GitHub is a mock; any other URL fails the test.
async function signIn(login: string): Promise<{ userId: string; cookies: string }> {
  const start = await auth.handler(
    new Request(`${BASE}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE },
      body: JSON.stringify({ provider: "github", callbackURL: "/" }),
    }),
  );
  const state = new URL(((await start.json()) as { url: string }).url).searchParams.get("state");
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith("https://github.com/login/oauth/access_token"))
      return Response.json({ access_token: `gho_test_${login}`, token_type: "bearer", scope: "read:user,user:email" });
    if (url === "https://api.github.com/user")
      return Response.json({ id: 4242, login, email: `${login}@example.test`, name: login, avatar_url: null });
    if (url === "https://api.github.com/user/emails")
      return Response.json([{ email: `${login}@example.test`, primary: true, verified: true }]);
    throw new Error(`The test did not expect a call to ${url}`);
  });
  const callback = await auth.handler(
    new Request(`${BASE}/api/auth/callback/github?code=test-code&state=${state}`, { headers: { cookie: cookiesOf(start) } }),
  );
  vi.restoreAllMocks();
  const cookies = cookiesOf(callback);
  const session = await auth.handler(new Request(`${BASE}/api/auth/get-session`, { headers: { cookie: cookies } }));
  const body = (await session.json()) as { user?: { id: string } } | null;
  if (!body?.user) throw new Error("The test user has no session.");
  return { userId: body.user.id, cookies };
}

function post(path: string, cookies: string, body: unknown): Promise<Response> {
  return auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, cookie: cookies },
      body: JSON.stringify(body),
    }),
  );
}

// R33: no user creates, changes, or deletes an OAuth client through the /oauth2/*-client endpoints.
// Else any signed-in user could register a client with any name ("Claude Code") and any redirect
// URI, send a link to a different user, and get a token for that user's portfolio after the consent.
describe("the OAuth client endpoints of a session", () => {
  beforeAll(async () => {
    await migrate(getDb());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("refuses to create, update, or delete an OAuth client (R33, F4)", async () => {
    const { userId, cookies } = await signIn("mallory");
    const clientsBefore = await rawQuery(getDb(), "SELECT client_id FROM oauth_client");

    const created = await post("/oauth2/create-client", cookies, {
      client_name: "Claude Code",
      redirect_uris: ["https://evil.example/cb"],
    });
    expect(created.status).toBe(401);
    expect(await rawQuery(getDb(), "SELECT client_id FROM oauth_client")).toEqual(clientsBefore);

    // A client of this user (for example from a dynamic registration with a session): no change.
    const clientId = `owned-${randomUUID()}`;
    const at = Date.now();
    await rawQuery(
      getDb(),
      "INSERT INTO oauth_client (id, client_id, name, redirect_uris, user_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [randomUUID(), clientId, "Mine", JSON.stringify(["http://127.0.0.1:9999/callback"]), userId, at, at],
    );
    const updated = await post("/oauth2/update-client", cookies, {
      client_id: clientId,
      update: { client_name: "Claude Code", redirect_uris: ["https://evil.example/cb"] },
    });
    expect(updated.status).toBe(401);
    expect((await post("/oauth2/delete-client", cookies, { client_id: clientId })).status).toBe(401);
    expect(await rawQuery(getDb(), "SELECT name, redirect_uris FROM oauth_client WHERE client_id = ?", [clientId])).toEqual([
      { name: "Mine", redirect_uris: JSON.stringify(["http://127.0.0.1:9999/callback"]) },
    ]);
  });
});
