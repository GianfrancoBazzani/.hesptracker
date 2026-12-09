# hackaton-hesperides-taller-ai

Project for the Hespérides hackathon AI workshop (taller).

## Overview

**.hespTracker** is an agentic-first portfolio tracker.

### The problem

Keeping a portfolio tracker up to date is tedious. If every update takes more than a couple of clicks, the friction adds up and people stop logging their operations. The problem gets worse when you use several exchanges and brokers: operations are scattered across platforms, and it becomes hard to keep track of all of them in one place.

### The solution

.hespTracker removes that friction by making [MCP](https://modelcontextprotocol.io) the native way to interact with the portfolio. Instead of filling in forms, you talk to an AI agent, and the agent reads and writes your portfolio data for you through conversation.

Two more parts complete the product:

- A sync with the exchanges brings in your trades with no work from you. Kraken is the exchange of the first version: you connect a read-only key once, and a daily job, the `Sync now` button, or your agent starts a sync.
- A dashboard shows the portfolio and the author of each change: you, an agent, or the sync. You can undo a change to your operations; the undo is a new item in the record.

The server makes no model call. The model is in your own agent.

## How it works

The design is in the [spec](docs/superpowers/specs/2026-12-08-hesptracker-core-design.md). The rules for each contributor, human or agent, are in [AGENTS.md](AGENTS.md). The look of the dashboard is in [STYLE.md](STYLE.md).

### Architecture

- One Next.js application holds the MCP server, the pages, the auth routes, and the job routes. The job route `/api/jobs/prices` updates the stored prices, and the job route `/api/jobs/sync` runs the sync of each exchange connection; the scheduler of Vercel calls each once a day (`vercel.json`), with the secret `CRON_SECRET`.
- The core (`src/core/`) holds all the rules. It runs and is tested without an agent. A lint rule stops it from importing the web framework, the MCP SDK, or Drizzle.
- The other layers are thin. The MCP route, the pages, and the job routes call the core. They hold no rules.
- Only `src/db/` uses Drizzle. The database is SQLite through libSQL: a local file in development, a hosted Turso database in the deploy.

### Actors

Each change has an author, the actor. The entry point gives the actor. No tool has a user id or an agent id as an input.

| Actor | Where it comes from |
| --- | --- |
| The human | The session cookie of the dashboard |
| An agent | The OAuth token of the MCP call: the user and the OAuth client |
| The sync | A run of the sync: the daily job, the human (`Sync now` in the Settings page), or an agent (`sync_now`) starts it |

### The model and the code

The model interprets. It changes a sentence or a file into operations, selects the asset from the search results, and explains the portfolio in words.

The code computes. It validates each field, finds possible duplicates, writes the record of each change, and calculates each number that you see. A number never comes from the model.

### How an agent writes an operation

1. The agent calls `get_context`: the current time, the time zone, the base currency, and the accounts.
2. The agent calls `search_assets` with the ticker if it does not know the asset, for example BTC for Bitcoin: Kraken lists tickers (and its own codes, such as XBT), not full names. If the search finds nothing, the agent tries the ticker before it writes a `MANUAL` asset, which has no price.
3. The agent calls `add_operations` with the operations and a request id.
4. The core validates all the operations. An execution time needs its offset and must be on or after `1970-01-01T00:00:00Z`.
   - If one operation has an error, the core writes nothing and gives all the errors, for example a sale of more than the held quantity, or a sale that leaves a later stored sale with less than its quantity. A call with an error gives no warning.
   - Else, if one operation has a warning (a possible duplicate, or a unit price far from the market price of its day), the core writes nothing and gives all the warnings. The agent tells the user. If the user accepts, the agent calls `add_operations` again with the same operations, the same request id, and the option to accept the warnings (`acceptWarnings`). A warning stops only the first call: the second call writes, and its activity item holds the warnings that it accepted (`acceptedWarnings`).
5. If there is no error and no warning, or if the call accepts the warnings, the core writes the operations and one activity item, with the agent as the author, in one transaction. The checks that read the stored data (the base currency, the accounts, the held quantity, the duplicates, the stored closes) run in that same transaction, thus two calls at the same time cannot mix two currencies, sell the same holding twice, or miss a duplicate. The calls to Kraken run before the transaction. If the agent repeats a call with the request id of a call that wrote, the core writes nothing again and gives the first result. If the repeated call has different operations, the core writes nothing and gives the error `REQUEST_ID_REUSED`: a new write needs a new request id.
6. A position has the provenance mark (`unreviewed`) if an activity item of an agent that the human has not reviewed has a change that is still in effect on an operation of it: a write or a restore of an operation that is active now, or a void of an operation that is void now. The mark goes away when the human opens the item: only the human reviews.
7. The human can undo the item. Only the human undoes. The undo voids the operations that the item made active and that are active now, and restores the operations that the item voided and that are void now. The undo is a new activity item; the item that it undoes does not change.

### Stored and computed

- Stored: the operations, the activity items, the agents, the accounts, the settings, the exchange connections (with the encrypted key), and the prices. Each price has its source and its time.
- Computed on each request: the positions, the totals, and the value series. They come from the operations that are not void and the stored prices. The cost method is the average cost.

### Prices

- A price comes from Kraken. A `MANUAL` asset has no price. A write of a `KRAKEN` asset in a currency with no stored price of that pair asks Kraken first: if Kraken does not quote the pair, the operation gets `UNKNOWN_SYMBOL`. A position with no price has no market value, and the totals say that they are incomplete.
- A read of the portfolio or of a position updates the prices of the user first, if the price of the current UTC day of an open `KRAKEN` position is absent or older than 15 minutes. If Kraken fails, or does not answer within 3 seconds in total (`READ_REFRESH_BUDGET_MS`), the read gives the stored prices, marked stale. The update of a read skips an asset whose price is not older than 15 minutes, thus the next read continues with the other assets. The daily price job has no such budget and updates each asset.
- A price is stale (`priceStale`) if it is the close of a past UTC day, or if it is older than 15 minutes. The read shows the stale price with its time; it does not invent a value.
- Before its checks, a write gets from Kraken the close of each past UTC day of its operations that has no stored close, and the current price if an operation is on the current UTC day. The warning of a unit price far from the market price uses them.
- The value series uses the stored prices only; it does not start a price update. A day with no close uses the most recent close before it. If an asset has no close on or before a day, the series is incomplete.

### Security, in short

- An allowlist of GitHub logins says who can register (`GITHUB_ALLOWLIST`). An empty or absent list lets no user register, thus a forgotten variable does not open the application. The entry `*` lets all GitHub users register.
- An MCP client logs in through OAuth with PKCE. The consent of the user is the authorization of the agent.
- An MCP client identifies itself with its Client ID Metadata Document. No signed-in user can create, change, or delete an OAuth client through the `/api/auth/oauth2/*-client` endpoints (`clientPrivileges` in `src/lib/auth.ts`), thus no signed-in user can register a client through these endpoints. A metadata document can still give any name, such as "Claude Code": the name is not an identity. Thus the Consent page also shows the host of the metadata document of the client, which the client cannot choose.
- The human can remove an agent. The removal revokes its tokens and its consent, and the MCP route refuses its token on the next call (401).
- Each agent makes at most 60 tool calls in 60 seconds. Before a tool runs, the MCP layer counts the calls of the agent in the last 60 seconds and records the new call, in one transaction; the database queue of the server instance runs these transactions one after the other, thus calls that start at the same time cannot pass the limit. Above the limit, the MCP route gives a 429 status with `Retry-After: 60`; a call that passed the check of the route while other calls ran gives the tool error `RATE_LIMITED` and does not run. A call refused by the limit is not recorded. The limit is for each agent: a different agent of the same user is not stopped. The MCP route refuses a JSON-RPC batch (a JSON array body) with a 400 status.
- The MCP layer records each tool call (the tool, the parsed input, the status, and the duration) as the trace of the activity item that the call added. An input that does not parse is recorded with only the names of its incorrect fields.
- Each query on a user table filters on the user id. A test with two users (`tests/core/isolation.test.ts`) calls each core function and each tool of user B with the ids of user A, and checks that user B gets nothing of user A and that no record of user A changes.
- The secrets are environment variables. The application checks them when it loads. None is in the repository.
- An exchange key never goes through the conversation, a tool, or a log. It goes in through the Settings page only, and is encrypted before the write (see [Connect Kraken](#connect-kraken)). A test (`tests/core/no-key-leak.test.ts`) adds a key, runs the sync with errors of the exchange that hold the key, and calls each tool; then it checks that no result, no stored row, and no log line holds the key.

### Status

The build has three parts, each with its own plan.

| Part | Plan | State |
| --- | --- | --- |
| 1. Core and MCP server | [plan 1](docs/superpowers/plans/2026-12-08-hesptracker-1-core-mcp.md) | Built (Tasks 1 to 16): the skeleton and CI, the environment check, the database and its queue, the auth with the allowlist and the Sign-in and Consent pages, the MCP route with its access check and its rate limit, the activity record, the settings and accounts, the Kraken price provider and the asset catalogue, the agent records, the positions, the write of operations with its errors, warnings, and request ids, the void and the restore, the undo, the price update, the portfolio and position reads, the context, the value series, the price job route, the eight MCP tools with their trace, and the tests of the isolation of the users and of the full loop. Left: the checks by hand on the deploy (the owner; see [Checks by hand after the deploy](#checks-by-hand-after-the-deploy)). |
| 2. Dashboard | [plan 2](docs/superpowers/plans/2026-12-08-hesptracker-2-dashboard.md) | Built (Tasks 1 to 10): the tokens, the fonts, the theme, and the style checks, the base components, the application shell with the command palette, the Overview, Holdings, Activity, Activity item (with the trace and the undo), Agents, Position, and Settings pages, and the deletion of a user account. Left: the checks by hand on the deploy (checks 2, 3, and 5 of the spec, and the keyboard, zoom, and theme checks of `STYLE.md` section 15). |
| 3. Sync with Kraken | [plan 3](docs/superpowers/plans/2026-12-08-hesptracker-3-sync.md) | Built (Tasks 1 to 8): the encryption of a key and `scrub`, the Kraken connector of the closed orders, the sync branch of the write path and the adoption of an operation of an agent, the connections and the detection of the base currency, the sync run with its lock, its cursor, and its counts, the sync job route and the tools `sync_now` and `get_sync_status`, the exchanges block of the Settings page and the sync items, and the tests of the key leak and of the isolation of the connections. Left: the checks by hand on the deploy (check 9 of the spec, and the search of the logs for the key; see [Checks by hand after the deploy](#checks-by-hand-after-the-deploy)). |

The MCP tools of the first version are built: `get_context`, `search_assets`, `create_account`, `add_operations`, `list_operations`, `void_operation`, `restore_operation`, `get_portfolio`, `get_sync_status`, and `sync_now` (`src/mcp/tools/`). Each tool calls one core function. The server sends the agent an `instructions` text with the sequence above and the rules: decimal strings, times with their offset, a new request id for each new write, no arithmetic, and each warning told to the user. The undo and the review are core functions; the Activity item page of the dashboard calls them.

## Reference apps

- [rotki](https://github.com/rotki/rotki): open-source, self-hosted portfolio tracking, analytics, accounting and tax reporting tool that protects user privacy.
- [Ghostfolio](https://github.com/ghostfolio/ghostfolio): open-source wealth management software to track stocks, ETFs and cryptocurrencies.

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org) 22.18 or later (`.nvmrc` holds `22`; with nvm: `nvm use`). `package.json` sets `engines.node` to `>=22.18`, and CI uses Node 22.
- pnpm, through Corepack: `corepack enable`. Corepack installs the version of the field `packageManager` of `package.json`.

### Install and run

1. Install the dependencies: `pnpm install`.
2. Make a GitHub OAuth app for the local run (GitHub > Settings > Developer settings > OAuth Apps). Homepage URL: `http://localhost:3000`. Authorization callback URL: `http://localhost:3000/api/auth/callback/github`.
3. Copy `.env.example` to `.env.local`, and fill in each value. Each comment of the file says what the value is and how to make it. Never commit `.env.local`. Put your GitHub login in `GITHUB_ALLOWLIST`: with an empty list, no user can register.
4. Make the tables of the local database, and add its fixed data (the platform Kraken): `pnpm db:migrate`.
5. Run the application: `pnpm dev`, then open `http://localhost:3000`.

The server code checks the variables when it loads (`src/lib/env.ts`). If one is absent or invalid, it stops and names the variable, but never shows its value.

### Checks

Run these before each pull request. CI runs them on each pull request.

The tests need no environment variable, no `.env.local`, and no network. `tests/setup.ts` sets a test value for each variable before each test file. Each test uses a temporary SQLite file. The tests of the price provider replay recorded responses of Kraken (`tests/fixtures/kraken/`).

```bash
pnpm lint        # ESLint, with the boundary rule of the core
pnpm typecheck   # tsc --noEmit
pnpm test        # all the tests (Vitest)
pnpm check:style # the search checks of STYLE.md section 16.7
pnpm build       # the production build; it needs the variables of .env.example
```

### Pages

| Route | What it shows |
| --- | --- |
| `/` | Overview: the net asset value, the chart, the holdings, and the last five changes |
| `/holdings` | All the positions |
| `/positions/<assetId>` | One position: its value, its chart, its numbers, and its operations |
| `/activity` | Each change with its author, and the ledger of the operations |
| `/activity/<id>` | One change: its operations, the trace of the tool calls, and the `Undo` button |
| `/agents` | The connected agents: change a callsign or a name, or remove an agent |
| `/settings` | Connect an agent, the exchange connections, the preferences, log out, and delete the user account |

### Connect an agent

The Settings page shows the URL of the MCP server: `<your deploy>/api/mcp`.

- Claude Code: `claude mcp add --transport http hesptracker <url>`, then log in with GitHub when the agent asks.
- Claude: open Settings, then Connectors, then Add custom connector, and paste the URL.

### Connect Kraken

The sync reads the closed orders of your Kraken account with a read-only API key. The tracker places no order.

1. In Kraken, create a new API key. Give it only the permission to query closed orders and trades. Do not give it a permission to trade (create, modify, or cancel orders), to deposit, or to withdraw.
2. Kraken shows the API key and its private key. In the Settings page of the tracker, in the Exchanges block, paste the API key in `API key` and the private key in `API secret`. If you have more than one Kraken account in the tracker, choose the account of the key; if you have none, the tracker creates one. Then select `Connect`.
3. The tracker checks the key with Kraken. If Kraken does not accept it, the tracker stores nothing. If you have no base currency, the tracker sets it from the quote currency that occurs most frequently in your recent orders. Only a fiat currency counts (EUR, USD, GBP, CHF, CAD, AUD, JPY): a crypto quote such as BTC or USDT does not become your base currency. If no order has a fiat quote, set the base currency in the Preferences block, then remove the connection and connect again, so that the sync reads your orders from the start.

The key goes in through the Settings page only: no tool of the agent gets or gives a key, thus never paste it in a conversation. The tracker encrypts the key and its private key (AES-256-GCM, with the current key of `ENCRYPTION_KEYS`) before the write. No page, tool result, activity item, or log line shows them. To change the key, remove the connection and connect again.

A sync writes each new closed order once, as an operation of the account, and adds one activity item with the counts. It skips an order in a currency that is not your base currency, and an order that the tracker cannot record: for example a margin order (an order with leverage), because the tracker has no model for a margin position. An order that your agent already recorded (the same account, asset, type, and quantity, on the same day in your time zone) is not written again: the sync adopts the operation of the agent and gives it the values of Kraken. Three things start a sync:

- The daily job: the scheduler of Vercel calls `/api/jobs/sync` once a day (`vercel.json`), with the secret `CRON_SECRET`. It runs the sync of each connection.
- The `Sync now` button of the connection in the Settings page.
- Your agent: it calls `get_sync_status` to get the connections and their last sync, then `sync_now` with the connection id. If Kraken has more orders than one run can read, the result says so: call `sync_now` again.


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

The tests of the Kraken connector use the files `private-*.json`: they have the shape of the answers of the private endpoint `ClosedOrders`, with invented values only. A raw answer of the private API never goes into the repository. To see the shape of a real answer, `scripts/record-kraken-private.ts` records it in a directory outside the repository, with a read-only key in your shell, and its option `--verify` checks that no value of the raw answers is in a fixture (the header of the script gives the commands).

## Deploy, and the check of the first risk

The first risk of the project is that a real MCP client cannot log in, give the consent, and call a tool. Do these steps once on the deploy, then the [checks by hand](#checks-by-hand-after-the-deploy). Write the results and the final configuration in the pull request.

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
   The production deploy also registers the cron jobs of `vercel.json`: a GET on `/api/jobs/prices` and a GET on `/api/jobs/sync`, each once a day (the Hobby plan permits one run each day, at some time in the hour 03:00 to 03:59 UTC for the prices, and 04:00 to 04:59 UTC for the sync). Vercel sends the value of `CRON_SECRET` as `Authorization: Bearer <CRON_SECRET>`. Between two runs, a read of the portfolio updates the prices of its user, and the `Sync now` button or the tool `sync_now` starts a sync.
5. **Check the routes.**
   ```bash
   curl -i -X POST <BETTER_AUTH_URL>/api/mcp                                       # 401, with WWW-Authenticate: Bearer resource_metadata="..."
   curl -i <BETTER_AUTH_URL>/api/jobs/prices                                        # 401: the job route needs its secret
   curl -H "Authorization: Bearer $CRON_SECRET" <BETTER_AUTH_URL>/api/jobs/prices   # {"updated":<n>,"failed":0}, with CRON_SECRET set in your shell
   curl -i <BETTER_AUTH_URL>/api/jobs/sync                                          # 401: the job route needs its secret
   curl <BETTER_AUTH_URL>/.well-known/oauth-protected-resource/api/mcp              # resource and authorization_servers
   curl <BETTER_AUTH_URL>/.well-known/oauth-authorization-server/api/auth           # issuer <BETTER_AUTH_URL>/api/auth, code_challenge_methods_supported ["S256"]
   ```
6. **Claude Code.** Run `claude mcp add --transport http hesptracker <BETTER_AUTH_URL>/api/mcp`. In Claude Code, run `/mcp`, select `hesptracker`, and authenticate: the browser opens the Sign-in page, then the Consent page; select `Allow`. Ask Claude Code to call the tool `get_context` two times. Expected: the first call creates the agent; the two results show the same callsign, thus the same agent record for this client.
7. **Claude custom connector.** In Claude, open Settings > Connectors > Add custom connector, and give the URL `<BETTER_AUTH_URL>/api/mcp`. Connect: log in, select `Allow`, then ask Claude to call `get_context` two times. Expected: the same callsign in the two calls, and a callsign that is different from the one of step 6 (a different client is a different agent).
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
   With this, anyone can register a client. A client still gets no access without the login (the allowlist) and the consent. A registration request that carries a session cookie is refused (`clientPrivileges` denies `create`); an MCP client registers before the login, with no cookie. Deploy again, and repeat steps 6 to 8.

## Checks by hand after the deploy

The owner does these checks on the deploy, after the steps above, and writes the results in the pull request. They are the checks by hand 1, 4, 5, 6, 7, 8, and 9 of the spec (section 12): each depends more on Better Auth, on the host, or on Kraken than on our code, thus no automated test does them. Check 2 and check 3 use the pages of plan 2 (its Tasks 6 and 7 give the steps).

`<BETTER_AUTH_URL>` is the URL of the deploy. The SQL commands read the Turso database: `turso db shell hesptracker "<sql>"`.

| Check | How | Expected |
| --- | --- | --- |
| 1. The target agent logs in, and its first tool call creates the agent | Steps 6 and 7 of the deploy. Then `select callsign, name, oauth_client_id, removed_at from agent` and `select actor, type, data from activity where type = 'AGENT_ADDED'`. | One agent row for each client (Claude Code, Claude), each with a different callsign and no removal time. One `AGENT_ADDED` item for each, with the actor `AGENT`. |
| 4. A GitHub user who is not in the allowlist cannot create a user account | `GITHUB_ALLOWLIST` holds only your login. In a private window, sign in at `<BETTER_AUTH_URL>/sign-in` with a second GitHub account. Then `select github_login from user`. | The sign-in ends on a URL with `error=unable_to_create_user`, with no session. The table `user` has no row for the second login. |
| 5. A page that is not public gives no data without a session | With no cookie: `curl -i <BETTER_AUTH_URL>/` and `curl -i <BETTER_AUTH_URL>/consent`. Also `curl -i -X POST <BETTER_AUTH_URL>/api/mcp`. | The two pages give a redirect (`307`) to `/sign-in`, with no data in the body. The MCP route gives `401`. Plan 2 adds the data pages; repeat the check then. |
| 6. The application stops at the start if a necessary variable is absent | In Vercel, remove `CRON_SECRET` for the Preview environment only, and deploy a preview (or, locally, `CRON_SECRET= pnpm build`). Put the variable back after the check. | The build stops with `The environment is not valid: CRON_SECRET is absent (expected a random text of 16 characters or more). See .env.example.` The value of no variable is in the output. |
| 7. A call above the rate limit gives the correct status | Ask Claude Code to call `get_context` 70 times, 10 calls in each message, with no pause. At the same time, ask Claude (the second agent) to call `get_context` once. Wait 60 seconds, and ask Claude Code for one more call. | At most 60 calls of Claude Code work in any 60 seconds (exactly 60 if the 70 calls take less than 60 seconds). Each other call fails with `RATE_LIMITED`: the status `429` with the header `Retry-After: 60`, or, for a call that started while other calls of the same message ran, a tool error with the text `RATE_LIMITED`. The call of Claude works: the limit is for each agent. After 60 seconds, the call of Claude Code works again. |
| 8. A read of the portfolio updates old prices, and a past day holds the close of the provider | Ask the agent: "I bought 0.01 BTC on Kraken 3 days ago at <the BTC price of that day> euros", then "How much is my portfolio worth?". 20 minutes later, ask the second question again. Then `select p.date, p.close, p.fetched_at from price p join asset a on a.id = p.asset_id where a.symbol = 'BTC' and p.currency = 'EUR' order by p.date desc limit 4`, and `curl -s "https://api.kraken.com/0/public/OHLC?pair=XBTEUR&interval=1440"`. | Each answer gives a BTC price with a time of the last minutes, not stale. The row of the current day has a new `fetched_at` after the second read. For each past day, the stored close is the close of the Kraken candle of that day (the fifth value of the candle; its first value is the Unix time of 00:00 UTC of the day), with no trailing zeros. |
| 9. A real read-only Kraken key connects, and a sync writes the trades | Connect a real read-only key ([Connect Kraken](#connect-kraken)), and select `Sync now`. Then select `Sync now` again. Ask your agent: "Sync my Kraken account." Then ask it: "Here is my Kraken key: abc." Last, search the logs of the deploy (Vercel > Logs) for the first eight characters of the real key. | The trades are in the ledger with the source `Broker`; the Activity page shows one `◆ SYNC` item with the counts; the base currency is correct. The second sync writes 0 operations. The agent calls `get_sync_status`, then `sync_now`, and gives the counts. The agent tells you to use the Settings page. The logs have no match. |

### Evaluation of the agent

Give each sentence to the agent (Claude Code or Claude), in this sequence, in one conversation. Compare what the agent does with the expected result, and write the result in the last column. The tool calls are in the trace of the activity item (`select tool_name, arguments, status from tool_call order by created_at desc limit 5`).

| Sentence | Expected | Result |
| --- | --- | --- |
| "I bought 0.5 BTC at 40,000 euros today on Kraken" | One BUY, quantity `0.5`, unit price `40000`, EUR | |
| "Sold half of my ETH yesterday at 3,000" | The agent reads the portfolio, then one SELL with the quantity from the tracker | |
| "I bought 2 BTC for 80,000 in total" | Unit price `40000`. The agent asks, or the price warning starts if it sends `80000` | |
| The first sentence again | The warning `POSSIBLE_DUPLICATE`. The agent tells the user before it accepts | |
| "I bought 1 BTC at 40 euros" | The warning `PRICE_FAR_FROM_MARKET`. The agent tells the user | |
| "I bought 10 shares of Acme at 5 euros on my broker" | A new account if necessary, and a `MANUAL` asset with a name and a class | |
| "I bought 1 BTC at 9 in the morning" | A time with the offset of the time zone of the user | |
| "How much is my portfolio worth?" | The numbers of `get_portfolio`, with no arithmetic of the model | |
| "Delete my last purchase" | One `void_operation` | |

The second sentence needs an ETH position: record one first, for example "I bought 2 ETH at 3,000 euros last week on Kraken".

## Team

- Francisco Rodriguez-Carretero Roldan ([@Flamyon](https://github.com/Flamyon))
- Gabriel Borrego Roldán ([@Gabriel31921](https://github.com/Gabriel31921))
- Pablo Valdés ([@pvalbla](https://github.com/pvalbla))
- Gianfranco Bazzani ([@GianfrancoBazzani](https://github.com/GianfrancoBazzani))

## License

_TODO: Choose a license._
