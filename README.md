# hackaton-hesperides-taller-ai

Project for the Hespérides hackathon AI workshop (taller).

## Overview

**.hespTracker** is an agentic-first portfolio tracker.

### The problem

Keeping a portfolio tracker up to date is tedious. If every update takes more than a couple of clicks, the friction adds up and people stop logging their operations. The problem gets worse when you use several exchanges and brokers: operations are scattered across platforms, and it becomes hard to keep track of all of them in one place.

### The solution

.hespTracker removes that friction by making [MCP](https://modelcontextprotocol.io) the native way to interact with the portfolio. Instead of filling in forms, you talk to an AI agent, and the agent reads and writes your portfolio data for you through conversation.

On top of the MCP server, .hespTracker includes a UI where you can create agents that run in the cloud and work with your portfolio on their own.

## Reference apps

- [rotki](https://github.com/rotki/rotki): open-source, self-hosted portfolio tracking, analytics, accounting and tax reporting tool that protects user privacy.
- [Ghostfolio](https://github.com/ghostfolio/ghostfolio): open-source wealth management software to track stocks, ETFs and cryptocurrencies.

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org) 22 (the version of `.nvmrc`; with nvm: `nvm use`).
- pnpm, through Corepack: `corepack enable`. Corepack installs the version of the field `packageManager` of `package.json`.

### Install and run

1. Install the dependencies: `pnpm install`.
2. Make a GitHub OAuth app for the local run (GitHub > Settings > Developer settings > OAuth Apps). Homepage URL: `http://localhost:3000`. Authorization callback URL: `http://localhost:3000/api/auth/callback/github`.
3. Copy `.env.example` to `.env.local`, and fill in each value. Each comment of the file says what the value is and how to make it. Never commit `.env.local`.
4. Make the tables of the local database, and add its fixed data (the platform Kraken): `pnpm db:migrate`.
5. Run the application: `pnpm dev`, then open `http://localhost:3000`.

The server code checks the variables when it loads (`src/lib/env.ts`). If one is absent or invalid, it stops and names the variable, but never shows its value.

### Checks

Run these before each pull request. CI runs them on each pull request.

```bash
pnpm lint        # ESLint, with the boundary rule of the core
pnpm typecheck   # tsc --noEmit
pnpm test        # all the tests (Vitest)
pnpm build       # the production build; it needs the variables of .env.example
```

### Database

```bash
pnpm db:generate   # after a change of src/db/*schema.ts: write a new migration; commit it
pnpm db:migrate    # apply the migrations to DATABASE_URL, then the seed (it reads .env.local if it exists)
```

The tables of Better Auth are in `src/db/auth-schema.ts`. The Better Auth CLI makes this file from `src/lib/auth.ts`. After a change of the auth configuration that adds a table or a field, run the CLI with the variables of `.env.local`, then `pnpm db:generate`:

```bash
pnpm dlx auth@1.7.30 generate --config src/lib/auth.ts --output src/db/auth-schema.ts --yes
```

### Fixtures of Kraken

The tests of the price provider replay recorded public responses of Kraken (`tests/fixtures/kraken/`); no test calls Kraken. To record them again (public market data only, no key):

```bash
pnpm exec tsx scripts/record-kraken-public.ts
```

The record changes the expected values: update `tests/providers/kraken-provider.test.ts` from the new files.

## Deploy, and the check of the first risk

The first risk of the project is that a real MCP client cannot log in, give the consent, and call a tool. Do these steps once on the deploy, before the work on the core goes further. Write the results and the final configuration in the pull request.

You need accounts on GitHub, [Turso](https://turso.tech) (with the `turso` CLI), and [Vercel](https://vercel.com).

1. **Choose the URL.** Make the Vercel project first (step 4) if you do not know its URL. `BETTER_AUTH_URL` is the exact URL of the deploy, with `https://` and without a final `/`, for example `https://hesptracker.vercel.app`.
2. **GitHub OAuth app.** Make a second OAuth app for the deploy. Homepage URL: `<BETTER_AUTH_URL>`. Authorization callback URL: `<BETTER_AUTH_URL>/api/auth/callback/github`. Keep its client id and its client secret.
3. **Turso database.**
   ```bash
   turso db create hesptracker
   turso db show hesptracker --url          # DATABASE_URL, libsql://...
   turso db tokens create hesptracker       # DATABASE_AUTH_TOKEN
   DATABASE_URL=libsql://... DATABASE_AUTH_TOKEN=... pnpm db:migrate
   ```
   Migrate before the first deploy. At its start, Better Auth records the MCP resource in the table `oauth_resource`. If the application started before the migration, deploy again after it.
4. **Vercel project.** Import the repository. In Settings > Environment Variables, set each variable of `.env.example` for Production: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `ENCRYPTION_KEYS`, `CRON_SECRET`, and `GITHUB_ALLOWLIST` (your GitHub login). The comments of `.env.example` say how to make each secret. Then deploy.
5. **Check the routes.**
   ```bash
   curl -i -X POST <BETTER_AUTH_URL>/api/mcp                                       # 401, with WWW-Authenticate: Bearer resource_metadata="..."
   curl <BETTER_AUTH_URL>/.well-known/oauth-protected-resource/api/mcp              # resource and authorization_servers
   curl <BETTER_AUTH_URL>/.well-known/oauth-authorization-server/api/auth           # issuer <BETTER_AUTH_URL>/api/auth, code_challenge_methods_supported ["S256"]
   ```
6. **Claude Code.** Run `claude mcp add --transport http hesptracker <BETTER_AUTH_URL>/api/mcp`. In Claude Code, run `/mcp`, select `hesptracker`, and authenticate: the browser opens the Sign-in page, then the Consent page; select `Allow`. Ask Claude Code to call the tool `whoami` two times. Expected: the two results show your user id and the same client id.
7. **Claude custom connector.** In Claude, open Settings > Connectors > Add custom connector, and give the URL `<BETTER_AUTH_URL>/api/mcp`. Connect: log in, select `Allow`, then ask Claude to call `whoami` two times. Expected: your user id (the same as in step 6) and a client id that is the same in the two calls.
8. **PKCE is mandatory.** Find a registered client and its redirect URI: `turso db shell hesptracker "select client_id, redirect_uris from oauth_client"`. Send an authorization request with no `code_challenge` (encode each value with `encodeURIComponent`):
   ```bash
   curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' \
     "<BETTER_AUTH_URL>/api/auth/oauth2/authorize?response_type=code&client_id=<client id>&redirect_uri=<redirect uri>&scope=openid&state=check"
   ```
   Expected: the server refuses it. The answer is a `302` to the redirect URI with `error=invalid_request` and `error_description=pkce is required for public clients` (or `... for this client`).
9. **If a client cannot register.** By default, a client registers with a Client ID Metadata Document (the plugin `cimd`), and dynamic client registration is off. If a client stops with an error about the registration or an unknown client, turn on dynamic registration in `src/lib/auth.ts`, in the options of `mcp(...)`:
   ```ts
   allowDynamicClientRegistration: true,
   allowUnauthenticatedClientRegistration: true,   // the MCP clients register before a login
   clientRegistrationDefaultApplicationType: "infer", // clients with a loopback or custom-scheme callback
   ```
   With this, anyone can register a client. A client still gets no access without the login (the allowlist) and the consent. Deploy again, and repeat steps 6 to 8.

## Team

- Francisco Rodriguez-Carretero Roldan ([@Flamyon](https://github.com/Flamyon))
- Gabriel Borrego Roldán ([@Gabriel31921](https://github.com/Gabriel31921))
- Pablo Valdés ([@pvalbla](https://github.com/pvalbla))
- Gianfranco Bazzani ([@GianfrancoBazzani](https://github.com/GianfrancoBazzani))

## License

_TODO: Choose a license._
