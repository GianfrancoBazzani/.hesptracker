import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// The allowlist of this file. It must be set before src/lib/env.ts reads the environment.
vi.hoisted(() => {
  process.env.GITHUB_ALLOWLIST = "Ana";
});

import { migrate } from "@/db/migrate";
import { auth } from "@/lib/auth";
import { getDb } from "@/lib/db";

const BASE = "http://localhost:3000";

type GitHubUser = { id: number; login: string; email: string };

// GitHub, as Better Auth calls it in the callback: the token endpoint, the user, and the emails.
// No test calls the real GitHub. Any other URL fails the test.
function mockGitHub(profile: GitHubUser): void {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith("https://github.com/login/oauth/access_token")) {
      return Response.json({ access_token: `gho_test_${profile.login}`, token_type: "bearer", scope: "read:user,user:email" });
    }
    if (url === "https://api.github.com/user") {
      return Response.json({ ...profile, name: profile.login, avatar_url: null });
    }
    if (url === "https://api.github.com/user/emails") {
      return Response.json([{ email: profile.email, primary: true, verified: true }]);
    }
    throw new Error(`The test did not expect a call to ${url}`);
  });
}

// The cookies of a response, as the header of the next request.
function cookiesOf(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

// The real path of a GitHub login: /sign-in/social, then GitHub, then /callback/github.
async function logInWithGitHub(profile: GitHubUser): Promise<{ location: string; cookies: string }> {
  const start = await auth.handler(
    new Request(`${BASE}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE },
      body: JSON.stringify({ provider: "github", callbackURL: "/" }),
    }),
  );
  expect(start.status).toBe(200);
  const { url } = (await start.json()) as { url: string };
  const state = new URL(url).searchParams.get("state");
  expect(state).toBeTruthy();

  mockGitHub(profile);
  const callback = await auth.handler(
    new Request(`${BASE}/api/auth/callback/github?code=test-code&state=${state}`, {
      headers: { cookie: cookiesOf(start) },
    }),
  );
  expect(callback.status).toBe(302);
  return { location: callback.headers.get("location") ?? "", cookies: cookiesOf(callback) };
}

async function findUser(email: string) {
  const context = await auth.$context;
  return (await context.internalAdapter.findUserByEmail(email))?.user ?? null;
}

// The allowlist works on the real creation path of a GitHub user (spec 10), not only in isAllowed.
// A field that Better Auth drops from the GitHub profile leaves the hook with no login: every user
// is refused, and nothing shows it before a deploy.
describe("log in with GitHub, with a non-empty allowlist", () => {
  beforeAll(async () => {
    await migrate(getDb());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates a user in the list, with the GitHub login", async () => {
    const { location } = await logInWithGitHub({ id: 101, login: "ana", email: "ana@example.test" });
    expect(location).not.toMatch(/error/);
    expect(await findUser("ana@example.test")).toMatchObject({ githubLogin: "ana" });
  });

  it("creates no user for a login that is not in the list", async () => {
    // Better Auth logs the refusal; the test checks the log and keeps it out of the output.
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { location } = await logInWithGitHub({ id: 102, login: "eve", email: "eve@example.test" });
    expect(location).toMatch(/error=unable_to_create_user/);
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/unable_to_create_user/));
    expect(await findUser("eve@example.test")).toBeNull();
  });

  it("does not let a user change the GitHub login", async () => {
    const { cookies } = await logInWithGitHub({ id: 101, login: "ana", email: "ana@example.test" });
    const update = await auth.handler(
      new Request(`${BASE}/api/auth/update-user`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE, cookie: cookies },
        body: JSON.stringify({ githubLogin: "eve" }),
      }),
    );
    expect(update.status).toBe(400);
    expect(await findUser("ana@example.test")).toMatchObject({ githubLogin: "ana" });
  });
});
