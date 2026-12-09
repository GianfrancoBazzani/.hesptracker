# .hespTracker Part 1: Core and MCP Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the application skeleton, the auth, the database, the core, the price provider, and the MCP tools, so that an agent records an operation with one tool call.

**Architecture:** One Next.js application. The core in `src/core/` holds all the rules and gets the actor and its dependencies as explicit arguments. The MCP layer, the routes, and the pages are thin: each calls one core function. Only `src/db/` imports Drizzle.

**Tech Stack:** TypeScript, Next.js 16 (App Router), React 19, Better Auth with `@better-auth/mcp`, `@modelcontextprotocol/server` (MCP SDK v2), SQLite through libSQL with Drizzle, Zod 4, CCXT, `decimal.js`, Vitest, GitHub Actions, Vercel, pnpm, Node.js 22.

**Spec:** `docs/superpowers/specs/2026-12-08-hesptracker-core-design.md`. Read it, `AGENTS.md`, and `JUDGES_QUESTIONS.md` before you start.

**Sequence:** This is plan 1 of 3. Plan 2 (dashboard) and plan 3 (sync) start after this plan is merged. They use the section "Contract for parts 2 and 3" of this file. If you change a name of that section, change plans 2 and 3 in the same pull request.

**Branch and pull requests:** Branch names are `feature/<topic>-<name>`. Commit format: `<emoji> <type>: <what changes>`. Open one pull request for each group: Tasks 1 and 2, Tasks 3 to 8, Tasks 9 to 13, Tasks 14 to 16. In each pull request, give the reason for each new dependency.

## Global Constraints

- Code computes, the model interprets. The server makes no model call and holds no key of a model provider.
- `src/core/` does not import from `src/app/`, `src/components/`, `src/mcp/`, `next`, `react`, `@modelcontextprotocol/*`, or `drizzle-orm`. Only `src/db/` imports `drizzle-orm`.
- Each core function that an entry point calls gets `deps` and `actor` as its first two arguments. No tool input holds a user id or an agent id. The exceptions are: `resolveAgent`, `checkAgentAccess`, `checkRateLimit`, and `getClientName` (they run before an actor exists), `refreshPrices` (the price job), and the helpers that get a transaction.
- Each query on a user table filters on the user id. Each query function of `src/db/queries/` on a user table has `userId` as a mandatory argument. The one exception is the query that gives the open `KRAKEN` positions of all the users, which only `refreshPrices` calls.
- An amount is a decimal string in the database, in the tool inputs, and in the results. The core does arithmetic only with `decimal.js`. Do not use the number type for an amount.
- Each amount in a result has a maximum of 18 decimals, rounded half up, with no trailing zeros and no exponent.
- Never pass a parsed number of CCXT into the core. Read the amounts from the raw strings of the Kraken response.
- Each change adds one activity item with its actor. An activity item is not deleted and not changed, but for its review time.
- A write of more than one record uses one transaction.
- Each identifier is `crypto.randomUUID()`. Each time in the database is an ISO 8601 UTC string (`2026-12-08T14:02:00.000Z`). A price day is `YYYY-MM-DD` in UTC.
- A list in the sequence of a time uses the row id of SQLite as the second sort key, and the cursor holds the two values.
- Operation types are only `BUY` and `SELL`. One base currency for each user. A currency code is 3 to 5 uppercase letters (`EUR`, `USDT`). The cost method is the average cost.
- Only the human can call: `updateSettings`, `initTimeZone`, `updateAgent`, `removeAgent`, `markActivityReviewed`, `undoActivity`. For a different actor they give `NOT_ALLOWED`.
- No test calls Kraken. Tests use a temporary SQLite file and recorded responses.
- No secret, token, or exchange key in a log, a tool result, or the repository.
- Do not copy code from Ghostfolio.
- Limits (spec, section 15), all in `src/core/limits.ts`: `MAX_OPERATIONS_PER_WRITE = 100`, `MAX_NOTE_LENGTH = 500`, `PAGE_SIZE_DEFAULT = 50`, `PAGE_SIZE_MAX = 100`, `PRICE_MAX_AGE_MS = 15 * 60 * 1000`, `PRICE_WARNING_RATIO = 2`, `MCP_RATE_LIMIT = 60` calls in 60 seconds for each user and agent, `PROVIDER_TIMEOUT_MS = 10000`, `PROVIDER_TRIES = 3`.

## Tests outside the table of spec 12

Spec 12 holds the minimum set of tests. This plan adds five small tests, because each protects a rule that can break with no visible error. The owner approved them on 2026-12-08.

| Test | Rule that it protects |
|---|---|
| Environment (Task 1) | The application must not start without a secret |
| Allowlist (Task 2) | A user who is not in the list must not register |
| Accounts and settings (Task 6) | Each change adds one item; a preference adds none |
| Callsigns (Task 7) | The author label is unique for a user and is not `SYNC` |
| Rate limit (Task 15) | The limit is for each agent |

## Review Focus

1. **A malformed amount.** `"1e3"`, `"-1"`, `"0"` as a quantity, `" 1"`, `"1,5"`, `"NaN"`, and more than 18 decimals give `INVALID_FIELD`. A symbol `btc` becomes `BTC`. Test in Task 10.
2. **A time without an offset, or near midnight.** `2026-12-08T10:00:00` gives `INVALID_FIELD`. Two operations at 23:30 and 00:30 local time are on different days for the duplicate check. Test in Task 10.
3. **Two calls with the same request id at the same time.** Only one writes. The other gives the first result and no database error. Test in Task 10.
4. **The provider is down during a read.** `getPortfolio` gives the stored prices with `priceStale: true` and does not throw. Test in Task 12.
5. **A client name with no letters.** The names `"123"` and `""` give a valid callsign that is unique. The name `"sync"` never gives `SYNC`. Test in Task 7.

## File Structure

```
src/
  core/
    actor.ts  errors.ts  limits.ts  decimal.ts  time.ts  deps.ts  index.ts
    activity.ts  trace.ts  settings.ts  accounts.ts  agents.ts  callsign.ts  rate-limit.ts
    assets.ts  prices.ts  positions.ts  series.ts  portfolio.ts  context.ts
    operations/ validate.ts  write.ts  read.ts  void.ts  undo.ts
  db/
    client.ts  schema.ts  auth-schema.ts (generated)  migrate.ts  seed.ts  raw.ts
    migrations/  queries/<table>.ts  queries/auth.ts
  providers/  price-provider.ts  kraken-provider.ts  kraken-exchange.ts  retry.ts
  mcp/        server.ts  run-tool.ts  instructions.ts  tools/<tool_name>.ts
  lib/        env.ts  auth.ts  auth-client.ts  allowlist.ts  deps.ts  session.ts  log.ts  job-auth.ts
  proxy.ts
  app/        layout.tsx  page.tsx  sign-in/page.tsx  consent/page.tsx
              api/auth/[...all]/route.ts  api/mcp/route.ts  api/jobs/prices/route.ts
              .well-known/oauth-authorization-server/route.ts
tests/
  setup.ts  helpers.ts  fixtures/kraken/*.json  core/*.test.ts  mcp/*.test.ts  routes/*.test.ts
scripts/      record-kraken-public.ts
```

## Contract for parts 2 and 3

`src/core/index.ts` exports these names. Plans 2 and 3 use them.

```ts
type Amount = string;                       // decimal string, no exponent
type Period = "1W" | "1M" | "YTD" | "1Y" | "ALL";
type Actor =
  | { kind: "human"; userId: string }
  | { kind: "agent"; userId: string; agentId: string; callsign: string }
  | { kind: "sync"; userId: string; startedBy: string };   // "schedule" | "human" | callsign
type AgentActor = Extract<Actor, { kind: "agent" }>;
type Deps = { db: Db; prices: PriceProvider; now: () => Date; log: Logger };
type LogFields = Record<string, unknown>;
type Logger = { info(message: string, fields?: LogFields): void; error(message: string, fields?: LogFields): void };   // src/lib/log.ts makes it; a field never holds a secret
class CoreError extends Error { constructor(code: ErrorCode, message: string); readonly code: ErrorCode; }

getSettings(deps, actor): Promise<Settings>
updateSettings(deps, actor, patch: Partial<{ baseCurrency: string; timeZone: string; locale: string }>): Promise<Settings>
initTimeZone(deps, actor, timeZone: string): Promise<void>          // sets the time zone only if it is null
createAccount(deps, actor, input: { platformName: string; name: string }): Promise<AccountView>
createAccountInTx(tx, deps, actor, input: { platformName: string; name: string }): Promise<AccountView>   // the same rules, in the transaction of the caller
setBaseCurrencyIfNull(tx, userId, baseCurrency: string): Promise<void>   // query of src/db/queries/settings.ts: one upsert that sets the base currency only if it is null; it creates the absent row (R12)
listAccounts(deps, actor): Promise<AccountView[]>
getClientName(deps, clientId: string): Promise<string | null>       // for the Consent page
checkAgentAccess(deps, input: { userId: string; clientId: string }): Promise<void>   // throws AGENT_REMOVED
checkRateLimit(deps, input: { userId: string; clientId: string }): Promise<void>     // throws RATE_LIMITED
resolveAgent(deps, input: { userId: string; clientId: string }): Promise<AgentActor>
listAgents(deps, actor, opts?: { includeRemoved?: boolean }): Promise<AgentView[]>
updateAgent(deps, actor, agentId: string, patch: { callsign?: string; name?: string }): Promise<AgentView>
removeAgent(deps, actor, agentId: string): Promise<void>
searchAssets(deps, actor, input: { query: string }): Promise<AssetMatch[]>
addOperations(deps, actor, input: { operations: OperationInput[]; requestId: string; acceptWarnings?: boolean }): Promise<AddOperationsResult>
listOperations(deps, actor, filter: { accountId?: string; assetId?: string; from?: string; to?: string; includeVoided?: boolean; cursor?: string; limit?: number }): Promise<{ operations: OperationView[]; nextCursor: string | null }>
voidOperation(deps, actor, operationId: string): Promise<{ activityId: string }>
restoreOperation(deps, actor, operationId: string): Promise<{ activityId: string }>
getPortfolio(deps, actor): Promise<Portfolio>
getPosition(deps, actor, assetId: string): Promise<PositionView>
getValueSeries(deps, actor, input: { period: Period; assetId?: string }): Promise<ValueSeries>
listActivity(deps, actor, opts: { filter?: ActivityFilter; limit?: number; cursor?: string }): Promise<{ items: ActivityView[]; nextCursor: string | null }>   // filter default "ALL"
getActivityItem(deps, actor, activityId: string): Promise<ActivityDetail>
markActivityReviewed(deps, actor, activityId: string): Promise<void>
undoActivity(deps, actor, activityId: string): Promise<{ activityId: string }>
addActivity(tx, deps, actor, input: ActivityPayload & { status?: "DONE" | "FAILED"; requestId?: string }): Promise<string>
getContext(deps, actor): Promise<Context>
refreshPrices(deps, scope: { userId?: string }): Promise<{ updated: number; failed: number }>
recordToolCall(deps, actor: AgentActor, call: { toolName: string; args: unknown; status: "OK" | "ERROR"; durationMs: number; activityId?: string }): Promise<void>   // only MCP calls are traced: tool_call.agent_id is NOT NULL
```

```ts
type Settings = { baseCurrency: string | null; baseCurrencyLocked: boolean; timeZone: string | null; locale: string };
type AccountView = { id: string; name: string; platform: { id: string; name: string; slug: string } };
type AgentView = { id: string; callsign: string; name: string; lastSeenAt: string; removedAt: string | null };
type AssetMatch = { source: "KRAKEN" | "MANUAL"; symbol: string; name: string; assetClass: string };
type Context = { now: string; timeZone: string | null; baseCurrency: string | null; accounts: AccountView[]; callsign: string | null };
type OperationInput = {
  accountId: string;
  asset: { source: "KRAKEN" | "MANUAL"; symbol: string; name?: string; assetClass?: string };
  type: "BUY" | "SELL"; quantity: Amount; unitPrice: Amount; fee?: Amount;   // fee default "0"
  currency: string; executedAt: string /* ISO with offset */; note?: string;
};
type Issue = { index: number; code: ErrorCode; message: string };            // index -1: the issue is for the call
type AddOperationsResult =
  | { status: "written"; activityId: string; operations: OperationView[] }
  | { status: "rejected"; errors: Issue[] }
  | { status: "warnings"; warnings: Issue[] };
type OperationView = { id: string; accountId: string; accountName: string;
  asset: { id: string; source: string; symbol: string; name: string; assetClass: string };
  type: "BUY" | "SELL"; quantity: Amount; unitPrice: Amount; fee: Amount; amount: Amount /* quantity × unitPrice */; currency: string;
  executedAt: string; origin: "AGENT" | "SYNC" | "MANUAL"; agentCallsign: string | null; activityId: string | null;
  note: string | null; voidedAt: string | null };
type OperationSnapshot = { id: string; type: "BUY" | "SELL"; symbol: string; assetClass: string; quantity: Amount;
  unitPrice: Amount; fee: Amount; amount: Amount; currency: string; accountName: string; executedAt: string };
type PositionView = { asset: { id: string; source: string; symbol: string; name: string; assetClass: string };
  quantity: Amount; averageCost: Amount; invested: Amount;
  price: Amount | null; priceAt: string | null; priceStale: boolean; marketValue: Amount | null; weight: Amount | null;
  dayChange: Amount | null; dayChangePct: Amount | null; unrealized: Amount | null; realized: Amount;
  historyIncomplete: boolean; unreviewed: boolean; byAccount: { accountId: string; accountName: string; quantity: Amount }[] };
type Portfolio = { currency: string | null; asOf: string; positions: PositionView[];   // by market value, the largest first; no price last, by symbol
  totals: { marketValue: Amount; invested: Amount; unrealized: Amount; realized: Amount; dayChange: Amount; dayChangePct: Amount | null; incomplete: boolean } };
type ValueSeries = { currency: string | null; incomplete: boolean;
  points: { date: string; value: Amount; change: Amount; changePct: Amount | null }[];      // the change from the first point of the period
  summary: { start: Amount; end: Amount; change: Amount; changePct: Amount | null; high: Amount; low: Amount } | null };  // null with no points
type OperationChange = { activated: string[]; voided: string[]; operations: OperationSnapshot[] };
type SyncRunData = { startedBy: string; connectionId: string; platformName: string; written: number; adopted: number; adoptedIds: string[];
  skipped: { externalId: string; pair: string; reason: string }[]; skippedOtherCurrency: { count: number; pairs: string[] };
  skippedCount: number; error?: { code: string; message: string } };
type ActivityPayload =
  | { type: "OPERATIONS_ADDED" | "OPERATION_VOIDED" | "OPERATION_RESTORED"; data: OperationChange }
  | { type: "UNDO"; data: OperationChange & { undoes: string } }
  | { type: "ACCOUNT_CREATED" | "CONNECTION_ADDED" | "CONNECTION_REMOVED"; data: { accountName: string; platformName: string } }
  | { type: "AGENT_ADDED" | "AGENT_REMOVED"; data: { callsign: string; name: string } }
  | { type: "SYNC_RUN"; data: SyncRunData };                                     // plan 3 writes the last three types
type ActivityType = ActivityPayload["type"];
type ActivityFilter = "ALL" | "AGENTS" | "YOU";                                     // AGENTS gives the AGENT and SYNC items; YOU gives the HUMAN items
type ActivityView = { id: string; actor: "HUMAN" | "AGENT" | "SYNC"; agentCallsign: string | null;
  status: "DONE" | "FAILED"; reviewedAt: string | null; createdAt: string } & ActivityPayload;
type ActivityDetail = ActivityView & { canUndo: boolean; operations: OperationView[];
  toolCalls: { toolName: string; args: unknown; status: "OK" | "ERROR"; durationMs: number; createdAt: string }[] };
```

- `ActivityDetail.operations` holds the operations whose id is in `activated`, `voided`, or `adoptedIds` of the item data, and the operations whose `activity_id` is the item. Each is in its current state. A `SYNC_RUN` item has no `activated` list: its written operations come from their `activity_id`.
- `canUndo` is true if the type has an undo and the undo changes a minimum of one operation (Task 11).

Error codes of `ErrorCode`: `INVALID_FIELD`, `ACCOUNT_NOT_FOUND`, `UNKNOWN_SYMBOL`, `ASSET_DETAILS_REQUIRED`, `CURRENCY_MISMATCH`, `SELL_EXCEEDS_HOLDING`, `DATE_IN_FUTURE`, `TOO_MANY_OPERATIONS`, `POSSIBLE_DUPLICATE`, `PRICE_FAR_FROM_MARKET`, `NOT_FOUND`, `ALREADY_VOIDED`, `NOT_VOIDED`, `NOT_UNDOABLE`, `NOTHING_TO_UNDO`, `CALLSIGN_INVALID`, `CALLSIGN_TAKEN`, `BASE_CURRENCY_LOCKED`, `AGENT_REMOVED`, `RATE_LIMITED`, `PROVIDER_UNAVAILABLE`, `NOT_ALLOWED`, `INTERNAL`, and for plan 3: `CONNECTOR_AUTH`, `CONNECTOR_UNAVAILABLE`, `SYNC_ALREADY_RUNNING`, `CONNECTION_EXISTS`, `ACCOUNT_CHOICE_REQUIRED`.

Test helpers of `tests/helpers.ts`:

```ts
type TestDeps = Deps & { clock: { set(iso: string): void }; prices: FakePriceProvider; logLines: string[] };
makeTestDeps(): Promise<TestDeps>          // a new temporary SQLite file, the migrations, the seed; the clock starts at 2026-12-08T10:00:00.000Z
makeUser(deps, opts?: { timeZone?: string; baseCurrency?: string }): Promise<{ userId: string; human: Actor }>   // the two values are null by default
makeAgent(deps, userId: string, callsign?: string): Promise<AgentActor>    // inserts an agent row directly; adds no activity item; default "TST"; its OAuth client id is "test-client-<agent id>"
seedOAuthClient(deps, clientId: string, clientName: string | null): Promise<void>   // an OAuth client row as Better Auth stores it (Task 7)
seedConsent(deps, userId: string, clientId: string, at: string): Promise<void>       // a consent of the user to the client at the ISO time `at` (Task 7)
makeAccount(deps, actor: Actor, platformName?: string): Promise<AccountView>
seedPrice(deps, input: { source: "KRAKEN"; symbol: string; currency: string; date: string; close: Amount; fetchedAt?: string }): Promise<void>
  // fetchedAt default: one hour after the end of `date`, thus a past day is complete; it also creates the asset if it is absent
op(partial: Partial<OperationInput> & { accountId: string }): OperationInput
  // default: BUY 1 BTC (KRAKEN) at 100 EUR, fee 0, executedAt 2026-12-01T10:00:00Z
class FakePriceProvider implements PriceProvider {
  // knows BTC and ETH in EUR and USD, each with the current price "100" and no daily closes
  current(symbol, currency, price: Amount): void;  daily(symbol, currency, closes: Record<string, Amount>): void;
  failNext(): void;  failAll(): void;  recover(): void;  calls: string[];
}
```

A test gives each operation a different quantity or a different day, so that the duplicate warning does not start by accident. `rawQuery(db, sql, args?)` of `src/db/raw.ts` gives a test direct access to a table.

---

### Task 1: Application skeleton, environment, lint boundary, CI

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `vitest.config.ts`, `tests/setup.ts`, `.nvmrc` (`22`), `.gitignore`, `.env.example`, `.github/workflows/ci.yml`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/lib/env.ts`, `src/lib/log.ts`
- Modify: `AGENTS.md` (section Commands), `README.md` (section Getting started)
- Test: `tests/lib/env.test.ts`

**Interfaces:**
- Produces: `parseEnv(source: Record<string, string | undefined>): Env` and `env: Env` in `src/lib/env.ts`. `Env` has `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `DATABASE_URL`, `DATABASE_AUTH_TOKEN?`, `ENCRYPTION_KEYS`, `CRON_SECRET`, `GITHUB_ALLOWLIST: string[]`.
- Produces: `createLogger(requestId: string, sink?: (line: string) => void): Logger` with `info(message, fields?)` and `error(message, fields?)`. Each line is JSON with `requestId`.
- Produces commands: `pnpm dev`, `pnpm build`, `pnpm test`, `pnpm lint`, `pnpm typecheck`.
- Produces: `tests/setup.ts`, a `setupFiles` entry of Vitest. It sets each variable of `Env` to a test value before a test file loads, with `DATABASE_URL` as a file in the temporary directory of the system.

- [ ] **Step 1: Create the application.** `create-next-app` stops in a directory that has files. Thus run `pnpm create next-app@latest <temporary directory> --yes --ts --app --src-dir --tailwind --eslint --use-pnpm --import-alias "@/*"`, and copy the result into the repository. Keep `AGENTS.md`, `README.md`, and `STYLE.md` of the repository. Replace the content of `src/app/page.tsx` with one `<main>` that holds the text `.hespTracker`, and remove the classes from `layout.tsx`. Set `"strict": true`. Add `vitest`, `zod`, and `decimal.js`. Next.js 16 has no `next lint`: the script `lint` is `eslint .`, and `typecheck` is `tsc --noEmit`.
- [ ] **Step 2: Write the failing test for the environment.**

```ts
const k1 = Buffer.alloc(32, 1).toString("base64"), k2 = Buffer.alloc(32, 2).toString("base64");
const ok = { GITHUB_CLIENT_ID: "a", GITHUB_CLIENT_SECRET: "b", BETTER_AUTH_SECRET: "c".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000", DATABASE_URL: "file:local.db",
  ENCRYPTION_KEYS: "1:" + k1, CRON_SECRET: "d".repeat(16) };
expect(parseEnv(ok).GITHUB_ALLOWLIST).toEqual([]);                       // an absent allowlist is empty
expect(parseEnv({ ...ok, GITHUB_ALLOWLIST: "Ana, bob" }).GITHUB_ALLOWLIST).toEqual(["ana", "bob"]);
expect(() => parseEnv({ ...ok, CRON_SECRET: undefined })).toThrow(/CRON_SECRET/);   // the message names the variable
expect(() => parseEnv({ ...ok, ENCRYPTION_KEYS: "1:short" })).toThrow(/ENCRYPTION_KEYS/);
expect(parseEnv({ ...ok, ENCRYPTION_KEYS: `1:${k1},2:${k2}` }).ENCRYPTION_KEYS).toBe(`1:${k1},2:${k2}`);   // more than one key, for a rotation
expect(parseEnv(ok).DATABASE_AUTH_TOKEN).toBeUndefined();               // not necessary for a local file
```

- [ ] **Step 3: Run `pnpm test tests/lib/env.test.ts`.** Expected: FAIL, `parseEnv` is not defined.
- [ ] **Step 4: Implement `parseEnv` with Zod.** `ENCRYPTION_KEYS` is `<version>:<base64 of 32 bytes>`, with a comma between the keys. `env` calls `parseEnv(process.env)` at import. The error message lists each absent or invalid variable by name and holds no value. `.env.example` lists each variable with a comment and no real value.
- [ ] **Step 5: Add the boundary lint rule.** In `eslint.config.mjs`, use `no-restricted-imports` for `src/core/**`: forbid `next`, `next/*`, `react`, `@modelcontextprotocol/*`, `drizzle-orm`, `drizzle-orm/*`, `@/app/*`, `@/components/*`, `@/mcp/*`. For all files but `src/db/**`: forbid `drizzle-orm` and `drizzle-orm/*`. Make a temporary file `src/core/x.ts` with `import "next/server"`, run `pnpm lint`, see the error, and delete the file.
- [ ] **Step 6: Add the CI.** `.github/workflows/ci.yml` runs on each pull request: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` with the test values of the variables. Plan 2 adds `pnpm check:style`.
- [ ] **Step 7: Write the commands in `AGENTS.md` and in `README.md`.** Remove the sentence "There are no commands at this time".
- [ ] **Step 8: Run `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.** Expected: all pass. Commit: `🎉 chore: add the application skeleton, the environment validation, and the CI`.

### Task 2: Database client, auth, Sign-in page, Consent page, protected MCP route, and the first risk

**Files:**
- Create: `drizzle.config.ts`, `src/db/client.ts`, `src/db/migrate.ts`, `src/db/auth-schema.ts` (generated), `src/db/migrations/*`, `src/db/queries/auth.ts`, `src/core/actor.ts`, `src/lib/auth.ts`, `src/lib/auth-client.ts`, `src/lib/allowlist.ts`, `src/lib/session.ts`, `src/proxy.ts`, `src/app/api/auth/[...all]/route.ts`, `src/app/.well-known/oauth-authorization-server/route.ts`, `src/app/sign-in/page.tsx`, `src/app/consent/page.tsx`, `src/app/api/mcp/route.ts`, `src/mcp/server.ts`
- Test: `tests/lib/allowlist.test.ts`, `tests/routes/access.test.ts`

**Interfaces:**
- Produces: `createDb(url: string, authToken?: string): Db`, `migrate(db): Promise<void>`, `inTransaction<T>(db: Db, fn: (tx: Db) => Promise<T>): Promise<T>`, and the commands `pnpm db:generate` (`drizzle-kit generate`) and `pnpm db:migrate`.
- Produces: the type `Actor` in `src/core/actor.ts`.
- Produces: `isAllowed(login: string | null | undefined, allowlist: string[]): boolean`.
- Produces: `auth` (Better Auth instance) in `src/lib/auth.ts`.
- Produces: `getHumanActor(): Promise<Extract<Actor, { kind: "human" }> | null>` and `requireHumanActor()` (redirects to `/sign-in`) in `src/lib/session.ts`.
- Produces: `POST` and `GET` of `src/app/api/mcp/route.ts`, and `buildServer(claims: { userId: string; clientId: string })`. Task 15 changes `buildServer`.
- Produces in `src/db/queries/auth.ts`: `getOAuthClientName(db, clientId): Promise<string | null>`, `getLatestConsentTime(db, userId, clientId): Promise<string | null>`, `revokeClientForUser(db, userId, clientId): Promise<void>`.

Read the current documentation of Better Auth before you write this task: the pages `plugins/mcp`, `plugins/oauth-provider`, `plugins/cimd`, `concepts/rate-limit`, and `adapters/drizzle`. These names come from that documentation on 2026-12-08. Confirm each one.

- The plugin is `mcp({ loginPage: "/sign-in", consentPage: "/consent", resource: <BETTER_AUTH_URL>/api/mcp })` from `@better-auth/mcp`. Add `cimd(...)` from `@better-auth/cimd` and `jwt` from `better-auth/plugins` as the documentation shows.
- `requireMcpAuth(auth, handler, { resource })` protects the route. The handler gets `(request, claims)`. `claims.sub` is the user id and `claims.client_id` is the OAuth client.
- `oauthProviderAuthServerMetadata(auth)` makes the metadata route. The plugin serves the metadata of the protected resource.
- The consent page calls `authClient.oauth2.consent({ accept: true | false })`.
- Dynamic client registration is off by default. Enable `allowDynamicClientRegistration` only if a target agent needs it (Step 8).
- No user creates, updates, or deletes an OAuth client through the `/oauth2/*-client` endpoints (R33, final review F4): the options of `mcp(...)` set `clientPrivileges` to allow only `read` and `list`. Without it, `assertClientPrivileges` of `@better-auth/oauth-provider` allows each action to any session, and a user could register a client with a forged name and their own redirect URI. A CIMD client does not pass this check. `tests/lib/auth-clients.test.ts` protects it.
- PKCE is mandatory for the MCP clients (spec 10). Confirm that the configuration refuses an authorization request with no `code_challenge` of the method S256, and set the option if it is necessary.
- `npx auth@latest generate` writes the Drizzle schema of the Better Auth tables.
- MCP SDK v2: `createMcpHandler(factory, { responseMode: "json" })` from `@modelcontextprotocol/server` gives `{ fetch }`. The route calls `handler.fetch(request, { authInfo })`. A tool handler reads `ctx.http?.authInfo`.

- [ ] **Step 1: Write the failing tests.**

```ts
// allowlist.test.ts
expect(isAllowed("ana", [])).toBe(true);            // an empty list lets all users register
expect(isAllowed("Ana", ["ana", "bob"])).toBe(true);
expect(isAllowed("eve", ["ana", "bob"])).toBe(false);
expect(isAllowed(undefined, ["ana"])).toBe(false);
// access.test.ts
const res = await POST(new Request("http://localhost/api/mcp", { method: "POST", body: "{}" }));
expect(res.status).toBe(401);
expect(res.headers.get("www-authenticate")).toMatch(/resource_metadata/);
```

- [ ] **Step 2: Run the tests.** Expected: FAIL, the modules are not defined.
- [ ] **Step 3: Write the database client.** `createDb` uses `@libsql/client` and `drizzle-orm/libsql`, and runs `PRAGMA foreign_keys = ON` for each client. `migrate` applies the folder `src/db/migrations`.
- [ ] **Step 4: Configure Better Auth.** Use the Drizzle adapter with `createDb(env.DATABASE_URL, env.DATABASE_AUTH_TOKEN)`. Set `account: { modelName: "auth_account" }` so that the table of linked accounts is not `account`. Add the GitHub provider with `mapProfileToUser: (profile) => ({ githubLogin: profile.login })` and the additional user field `githubLogin`. In `databaseHooks.user.create.before`, stop the creation if `isAllowed(user.githubLogin, env.GITHUB_ALLOWLIST)` is false. Enable the rate limit with the storage `database` and a custom rule of 10 calls in 60 seconds for the sign-in paths.
- [ ] **Step 5: Generate the auth tables.** Run `npx auth@latest generate`, put the output in `src/db/auth-schema.ts`, then run `pnpm db:generate`. Make sure that the generated table of linked accounts is `auth_account`.
- [ ] **Step 6: Write the pages, the proxy, and the MCP route.** `sign-in/page.tsx` has one button `Log in with GitHub`. `consent/page.tsx` shows the client id and the buttons `Allow` and `Deny`; Task 7 changes the id to the name of the client. Plan 2 gives the two pages their final look: use plain elements now. `src/proxy.ts` exports `proxy(request)`: a request with no session cookie (`getSessionCookie` of `better-auth/cookies`) goes to `/sign-in`. The matcher excludes `/sign-in`, `/api/*`, `/.well-known/*`, and the static files. Each API route protects itself. The proxy only checks that the cookie exists: each page that shows data of the user calls `requireHumanActor()` of `src/lib/session.ts` (final review F20; plan 2 adds the call to each data page). `buildServer` registers one temporary tool `whoami` that gives `{ userId, clientId }` from the claims. The route wraps the handler with `requireMcpAuth`.
- [ ] **Step 7: Run the tests, the lint, the type check, and the build.** Expected: PASS. Commit: `🔐 feat: add GitHub login, the allowlist, the consent, and the protected MCP route`.
- [ ] **Step 8: Remove the first risk (check by hand).** Make a Turso database and a Vercel project with all the variables. Run `pnpm db:migrate` on the Turso database, then deploy. Write these steps in `README.md`, so that the next contributor can do them. Connect Claude Code (`claude mcp add --transport http hesptracker <url>/api/mcp`) and a custom connector of Claude. For each: log in, give the consent, and call `whoami`. Expected: the result shows your user id and a client id that is stable between two calls. If a client cannot register, enable `allowDynamicClientRegistration`, deploy, and try again. Send one authorization request with no `code_challenge`. Expected: the server refuses it. Write the results and the final configuration in the pull request.

> **Gate.** Do not start Task 3 until Step 8 passes for the two target agents. If it does not pass, stop and tell the owner.

### Task 3: Schema of our tables, the seed, and the raw helper

**Files:**
- Create: `src/db/schema.ts`, `src/db/seed.ts`, `src/db/raw.ts`
- Modify: `src/db/migrations/*`
- Test: `tests/db/schema.test.ts`

**Interfaces:**
- Produces: `seed(db): Promise<void>`, and `rawQuery(db, sql: string, args?: unknown[]): Promise<Record<string, unknown>[]>` for the tests.
- Produces: the ten tables of spec 6.1 with these names: `platform`, `account`, `asset`, `operation`, `price`, `agent`, `activity`, `tool_call`, `exchange_connection`, `user_settings`. Plan 3 uses `exchange_connection`.

Columns (text if not said; each amount is text):

| Table | Columns | Constraints |
|---|---|---|
| `platform` | `id`, `name`, `slug` | unique `slug` |
| `account` | `id`, `user_id`, `platform_id`, `name`, `created_at` | index `user_id` |
| `asset` | `id`, `source`, `symbol`, `name`, `asset_class`, `owner_user_id` (null) | unique (`source`, `symbol`) where owner is null; unique (`source`, `symbol`, `owner_user_id`) where owner is not null |
| `operation` | `id`, `user_id`, `account_id`, `asset_id`, `type`, `quantity`, `unit_price`, `fee`, `currency`, `executed_at`, `origin`, `agent_id` (null), `activity_id` (null), `external_id` (null), `note` (null), `voided_at` (null), `created_at` | index `user_id`; index (`user_id`, `executed_at`); unique (`account_id`, `external_id`) where `external_id` is not null |
| `price` | `asset_id`, `currency`, `date`, `close`, `fetched_at` | primary key (`asset_id`, `currency`, `date`) |
| `agent` | `id`, `user_id`, `oauth_client_id`, `callsign`, `name`, `last_seen_at`, `removed_at` (null), `created_at` | index `user_id`; unique (`user_id`, `oauth_client_id`); unique (`user_id`, `callsign`) |
| `activity` | `id`, `user_id`, `actor`, `agent_id` (null), `type`, `status`, `data` (JSON text), `request_id` (null), `reviewed_at` (null), `created_at` | index `user_id`; unique (`agent_id`, `request_id`) where `request_id` is not null |
| `tool_call` | `id`, `user_id`, `agent_id`, `tool_name`, `arguments` (JSON text), `status`, `duration_ms` (integer), `activity_id` (null), `created_at` | index `user_id`; index (`agent_id`, `created_at`) |
| `exchange_connection` | `id`, `user_id`, `account_id`, `encrypted_key`, `encrypted_secret`, `key_version` (integer), `cursor` (null), `locked_at` (null), `last_sync_at` (null), `last_error` (null), `created_at` | index `user_id`; unique `account_id` |
| `user_settings` | `user_id` (primary key), `base_currency` (null), `time_zone` (null), `locale` (default `en-US`) | — |

Each `user_id` and `owner_user_id` refers to the `user` table of Better Auth.

- [ ] **Step 1: Write the failing test.** The helpers of the test use `rawQuery`.

```ts
// each test: createDb("file:" + tmpFile), migrate, seed
expect((await rawQuery(db, "PRAGMA foreign_keys"))[0].foreign_keys).toBe(1);
expect(await platformSlugs(db)).toEqual(["kraken"]);
await seed(db); expect(await platformSlugs(db)).toEqual(["kraken"]);            // the seed is idempotent
await expect(insertOperation(db, { ...row, accountId: "missing" })).rejects.toThrow(/FOREIGN KEY/);
await insertOperation(db, { ...row, externalId: "X1" });
await expect(insertOperation(db, { ...row, id: other, externalId: "X1" })).rejects.toThrow(/UNIQUE/);
await insertOperation(db, { ...row, id: a, externalId: null }); await insertOperation(db, { ...row, id: b, externalId: null }); // no error
await expect(twoProviderAssets("KRAKEN", "BTC")).rejects.toThrow(/UNIQUE/);
await twoManualAssets("MANUAL", "ACME", userA, userB);                          // no error: different owners
```

- [ ] **Step 2: Run the test.** Expected: FAIL, the tables are absent.
- [ ] **Step 3: Implement.** Write the schema, run `pnpm db:generate`, and commit the migration. `seed` inserts the platform `Kraken` with the slug `kraken` if it is absent. `migrate` calls `seed` at its end.
- [ ] **Step 4: Run the test.** Expected: PASS. Commit: `🗃️ feat: add the schema of the tracker tables and the seed`.

### Task 4: Core foundations and test helpers

**Files:**
- Create: `src/core/errors.ts`, `src/core/limits.ts`, `src/core/decimal.ts`, `src/core/time.ts`, `src/core/deps.ts`, `src/core/index.ts`, `src/providers/price-provider.ts`, `tests/helpers.ts`
- Test: `tests/core/decimal.test.ts`, `tests/core/time.test.ts`

**Interfaces:**
- Produces: `Deps`, `CoreError`, `ErrorCode`, `requireHuman(actor): void` (throws `NOT_ALLOWED`), and the limits of Global Constraints.
- Produces: the interface `PriceProvider` (its text is in Task 8).
- Produces in `decimal.ts`: `D(value: Amount): Decimal`, `toAmount(d: Decimal): Amount` (18 decimals, half up, no trailing zeros, no exponent), `parseAmount(text: unknown, rule: "positive" | "nonNegative"): Amount | null`.
- Produces in `time.ts`: `parseInstant(text: unknown): string | null` (UTC ISO; null if the text has no offset), `localDay(utcIso: string, timeZone: string | null): string` (`YYYY-MM-DD`; a null zone is UTC), `utcDay(utcIso: string): string`, `dayBefore(day: string): string`.
- Produces: `makeTestDeps`, `makeUser`, `makeAgent`, `op`, and `FakePriceProvider` of the contract. `makeAccount` and `seedPrice` come with Tasks 6 and 8.

- [ ] **Step 1: Write the failing tests.**

```ts
expect(toAmount(D("0.1").plus(D("0.2")))).toBe("0.3");
expect(toAmount(D("100").div(D("3")).times(D("3")))).toBe("100");      // 99.99… at 40 digits is 100 at 18 decimals
expect(toAmount(D("100").div(D("3")))).toBe("33.333333333333333333");
expect(toAmount(D("0.00000001"))).toBe("0.00000001");                  // no exponent
expect(parseAmount("1.50", "positive")).toBe("1.5");
for (const bad of ["1e3", "-1", "0", " 1", "1,5", "NaN", "", 5, null, "1." + "1".repeat(19)])
  expect(parseAmount(bad, "positive")).toBeNull();
expect(parseAmount("0", "nonNegative")).toBe("0");
expect(parseInstant("2026-12-08T10:00:00+01:00")).toBe("2026-12-08T09:00:00.000Z");
expect(parseInstant("2026-12-08T10:00:00")).toBeNull();
expect(localDay("2026-12-08T23:30:00.000Z", "Europe/Madrid")).toBe("2026-12-09");
expect(localDay("2026-12-08T23:30:00.000Z", null)).toBe("2026-12-08");
expect(dayBefore("2026-03-01")).toBe("2026-02-28");
```

- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Configure a `Decimal` clone with `precision: 40`. `parseAmount` accepts only `^\d{1,18}(\.\d{1,18})?$`. `localDay` uses `Intl.DateTimeFormat` with the `timeZone` option. `makeTestDeps` makes a new SQLite file for each call, with a logger that puts each line in `logLines`. `makeUser` inserts a user row and a settings row. `makeAgent` inserts an agent row with `rawQuery`.
- [ ] **Step 4: Run the tests.** Expected: PASS. Commit: `🧱 feat: add the errors, the decimal helpers, the time helpers, and the test helpers`.

### Task 5: Activity record

**Files:**
- Create: `src/core/activity.ts`, `src/core/trace.ts`, `src/db/queries/activity.ts`, `src/db/queries/tool-call.ts`
- Test: `tests/core/activity.test.ts`

**Interfaces:**
- Produces: `addActivity`, `listActivity`, `getActivityItem`, `markActivityReviewed`, `recordToolCall` of the contract. `ActivityDetail.operations` and `canUndo` are complete after Tasks 10 and 11.

- [ ] **Step 1: Write the failing test.**

```ts
const id = await inTransaction(deps.db, (tx) => addActivity(tx, deps, agent, { type: "ACCOUNT_CREATED", data: { accountName: "Main", platformName: "Kraken" } }));
const { items } = await listActivity(deps, human, { filter: "ALL" });
expect(items).toHaveLength(1);
expect(items[0]).toMatchObject({ id, actor: "AGENT", agentCallsign: "TST", type: "ACCOUNT_CREATED", status: "DONE", reviewedAt: null,
  data: { accountName: "Main", platformName: "Kraken" }, createdAt: "2026-12-08T10:00:00.000Z" });
expect((await listActivity(deps, human, { filter: "YOU" })).items).toEqual([]);
expect((await listActivity(deps, human, { filter: "AGENTS" })).items).toHaveLength(1);   // AGENTS gives the AGENT and SYNC items
// three items at the same time come in the sequence of their creation, the most recent first, and the cursor skips none
const [a, b, c] = await addThree(human);
expect((await listActivity(deps, human, { filter: "YOU" })).items.map((i) => i.id)).toEqual([c, b, a]);
const p1 = await listActivity(deps, human, { filter: "YOU", limit: 2 });
expect((await listActivity(deps, human, { filter: "YOU", limit: 2, cursor: p1.nextCursor! })).items.map((i) => i.id)).toEqual([a]);
deps.clock.set("2026-12-08T12:00:00Z"); await markActivityReviewed(deps, human, id);
expect((await getActivityItem(deps, human, id)).reviewedAt).toBe("2026-12-08T12:00:00.000Z");
deps.clock.set("2026-12-08T13:00:00Z"); await markActivityReviewed(deps, human, id);
expect((await getActivityItem(deps, human, id)).reviewedAt).toBe("2026-12-08T12:00:00.000Z");   // a second open keeps the first time
await expect(markActivityReviewed(deps, agent, id)).rejects.toMatchObject({ code: "NOT_ALLOWED" });   // only the human reviews
await recordToolCall(deps, agent, { toolName: "create_account", args: { name: "Main" }, status: "OK", durationMs: 12, activityId: id });
expect((await getActivityItem(deps, human, id)).toolCalls).toMatchObject([{ toolName: "create_account", status: "OK", durationMs: 12 }]);
await expect(getActivityItem(deps, otherUser.human, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement.** `addActivity` gets the actor kind, the user id, and the agent id from the actor, and the time from `deps.now()`. `src/core/activity.ts` exports no function that deletes an item or changes a field other than `reviewed_at`.
- [ ] **Step 4: Run the test.** Expected: PASS. Commit: `✨ feat: add the activity record and the trace of the tool calls`.

### Task 6: Settings, platforms, and accounts

**Files:**
- Create: `src/core/settings.ts`, `src/core/accounts.ts`, `src/db/queries/settings.ts`, `src/db/queries/platform.ts`, `src/db/queries/account.ts`
- Modify: `tests/helpers.ts` (`makeAccount`)
- Test: `tests/core/accounts.test.ts`

**Interfaces:**
- Produces: `getSettings`, `updateSettings`, `initTimeZone`, `createAccount`, `createAccountInTx`, `listAccounts` of the contract.

- [ ] **Step 1: Write the failing test.**

```ts
const acc = await createAccount(deps, agent, { platformName: "Kraken", name: "Main" });
expect(acc.platform.slug).toBe("kraken");                                          // the seeded platform, found without regard to case
const other = await createAccount(deps, agent, { platformName: "Trade Republic", name: "Stocks" });
expect(other.platform.slug).toBe("trade-republic");                                // a new platform is created on demand
const created = (await listActivity(deps, human, {})).items;
expect(created.map((i) => i.type)).toEqual(["ACCOUNT_CREATED", "ACCOUNT_CREATED"]);
expect(created[1]).toMatchObject({ actor: "AGENT", data: { accountName: "Main", platformName: "Kraken" } });
expect(await getSettings(deps, human)).toEqual({ baseCurrency: null, baseCurrencyLocked: false, timeZone: null, locale: "en-US" });
expect((await updateSettings(deps, human, { baseCurrency: "eur", timeZone: "Europe/Madrid" })).baseCurrency).toBe("EUR");
expect((await updateSettings(deps, human, { baseCurrency: "usdt" })).baseCurrency).toBe("USDT");
for (const bad of ["EU", "EUROSS", "E1R"]) await expect(updateSettings(deps, human, { baseCurrency: bad })).rejects.toMatchObject({ code: "INVALID_FIELD" });
await expect(updateSettings(deps, human, { timeZone: "Mars/Olympus" })).rejects.toMatchObject({ code: "INVALID_FIELD" });
await expect(updateSettings(deps, agent, { locale: "es-ES" })).rejects.toMatchObject({ code: "NOT_ALLOWED" });
await initTimeZone(deps, human, "America/Lima");                                   // the time zone is already set: no change
expect((await getSettings(deps, human)).timeZone).toBe("Europe/Madrid");
await initTimeZone(deps, fresh.human, "America/Lima"); expect((await getSettings(deps, fresh.human)).timeZone).toBe("America/Lima");
expect((await listActivity(deps, human, {})).items).toHaveLength(2);               // a preference adds no item
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement.** `createAccount` calls `createAccountInTx` in one transaction, which writes the account and its item. `baseCurrencyLocked` is true if the user has an operation, void or not. `updateSettings` gives `BASE_CURRENCY_LOCKED` for a change of the base currency if the lock is true; the same value, in any case, is not a change. Task 6 tests the lock with one voided operation row that the test writes directly; Task 10 tests it through the write path. Add the query `setBaseCurrencyIfNull(tx, userId, currency)` (one upsert with `setWhere` on a null base currency, as `setTimeZoneIfNull`); the write path of Task 10 and plan 3 Task 4 use it.
- [ ] **Step 4: Run the test.** Expected: PASS. Commit: `✨ feat: add the settings, the platforms, and the accounts`.

### Task 7: Agents and callsigns

**Files:**
- Create: `src/core/agents.ts`, `src/core/callsign.ts`, `src/db/queries/agent.ts`
- Modify: `src/app/api/mcp/route.ts`, `src/app/consent/page.tsx`, `tests/helpers.ts` (`seedOAuthClient(deps, clientId, clientName)` and `seedConsent(deps, userId, clientId, at)`)
- Test: `tests/core/agents.test.ts`

**Interfaces:**
- Consumes: `getOAuthClientName`, `getLatestConsentTime`, `revokeClientForUser` of Task 2.
- Produces: `makeCallsign(clientName: string | null, taken: Set<string>): string`, and `getClientName`, `checkAgentAccess`, `resolveAgent`, `listAgents`, `updateAgent`, `removeAgent` of the contract.

Callsign algorithm: keep only the letters A to Z of the name, in uppercase. If fewer than 3 letters remain, use `AGT`. Try the first 3 letters, then the first 4 letters, then the first 3 letters with each letter A to Z after them. The first candidate that is not taken and is not `SYNC` is the callsign.

- [ ] **Step 1: Write the failing test.**

```ts
expect(makeCallsign("Claude Code", new Set())).toBe("CLA");
expect(makeCallsign("Claude Code", new Set(["CLA"]))).toBe("CLAU");
expect(makeCallsign("Claude Code", new Set(["CLA", "CLAU"]))).toBe("CLAA");
expect(makeCallsign("123", new Set())).toBe("AGT");
expect(makeCallsign("", new Set(["AGT"]))).toBe("AGTA");
expect(makeCallsign("sync", new Set())).toBe("SYN");
expect(makeCallsign("sync", new Set(["SYN"]))).toBe("SYNA");                        // SYNC is reserved: the 4-letter candidate is not used
await seedOAuthClient(deps, "c1", "Claude Code"); await seedConsent(deps, userId, "c1", "2026-12-08T09:00:00.000Z");
await checkAgentAccess(deps, { userId, clientId: "c1" });                          // a client with no record passes, and no record is created
expect(await listAgents(deps, human)).toEqual([]);
const a = await resolveAgent(deps, { userId, clientId: "c1" });                    // the first tool call creates the record
expect(a.callsign).toBe("CLA");
expect((await resolveAgent(deps, { userId, clientId: "c1" })).agentId).toBe(a.agentId);
expect(itemsOfType("AGENT_ADDED")).toMatchObject([{ actor: "AGENT", agentCallsign: "CLA", data: { callsign: "CLA", name: "Claude Code" } }]);
const [x, y] = await Promise.all([resolveAgent(deps, { userId, clientId: "c2" }), resolveAgent(deps, { userId, clientId: "c2" })]);
expect(x.agentId).toBe(y.agentId);                                                 // two first calls at the same time make one record
await updateAgent(deps, human, a.agentId, { callsign: "IMP", name: "Importer" });
for (const bad of ["imp", "AB", "ABCDE", "SYNC", "A1C"]) await expect(updateAgent(deps, human, a.agentId, { callsign: bad })).rejects.toMatchObject({ code: "CALLSIGN_INVALID" });
await expect(updateAgent(deps, human, x.agentId, { callsign: "IMP" })).rejects.toMatchObject({ code: "CALLSIGN_TAKEN" });
await expect(updateAgent(deps, a, a.agentId, { name: "Me" })).rejects.toMatchObject({ code: "NOT_ALLOWED" });
expect(itemsOfType("AGENT_ADDED")).toHaveLength(2);                                // a change of a callsign adds no item
deps.clock.set("2026-12-08T11:00:00Z"); await removeAgent(deps, human, a.agentId);
expect(await getLatestConsentTime(deps.db, userId, "c1")).toBeNull();              // the consent and the tokens are revoked
expect(itemsOfType("AGENT_REMOVED")).toMatchObject([{ actor: "HUMAN", data: { callsign: "IMP", name: "Importer" } }]);
await expect(checkAgentAccess(deps, { userId, clientId: "c1" })).rejects.toMatchObject({ code: "AGENT_REMOVED" });
await expect(resolveAgent(deps, { userId, clientId: "c1" })).rejects.toMatchObject({ code: "AGENT_REMOVED" });
expect((await listAgents(deps, human)).map((g) => g.id)).not.toContain(a.agentId);
await seedConsent(deps, userId, "c1", "2026-12-08T11:30:00.000Z");                 // a new consent
await checkAgentAccess(deps, { userId, clientId: "c1" });
const back = await resolveAgent(deps, { userId, clientId: "c1" });
expect(back).toMatchObject({ agentId: a.agentId, callsign: "IMP" });               // the callsign and the name stay
expect(itemsOfType("AGENT_ADDED")).toHaveLength(3);
expect(await getClientName(deps, "c1")).toBe("Claude Code");
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement.** `resolveAgent` sets `last_seen_at` on each call. If the record is absent, it creates it and adds an `AGENT_ADDED` item with the agent as the actor; on a unique error it reads the record that the other call made. For a removed agent: if `getLatestConsentTime` gives a time after `removed_at`, clear `removed_at` and add an `AGENT_ADDED` item; if not, throw `AGENT_REMOVED`. `checkAgentAccess` does the same check and writes nothing. `removeAgent` sets `removed_at`, calls `revokeClientForUser`, and adds an `AGENT_REMOVED` item. `revokeClientForUser` deletes the rows of the access tokens, the refresh tokens, and the consent of that user and that client. A valid callsign is `^[A-Z]{3,4}$` and is not `SYNC`. If the client has no name, the name of the agent is `Agent`.
- [ ] **Step 4: Change the MCP route and the Consent page.** The route calls `checkAgentAccess` with the claims for each request, and gives a 401 status on `AGENT_REMOVED`. This makes an old token of a removed agent fail, also if the token is a JWT. The Consent page shows `getClientName` as plain text.
- [ ] **Step 5: Run the test.** Expected: PASS. Commit: `✨ feat: add the agent records, the callsigns, and the removal of an agent`.

### Task 8: Price provider, stored prices, and assets

**Files:**
- Create: `src/providers/kraken-exchange.ts`, `src/providers/kraken-provider.ts`, `src/providers/retry.ts`, `src/core/prices.ts`, `src/core/assets.ts`, `src/db/queries/price.ts`, `src/db/queries/asset.ts`, `src/lib/deps.ts`, `scripts/record-kraken-public.ts`, `tests/fixtures/kraken/public-*.json`
- Modify: `tests/helpers.ts` (`seedPrice`)
- Test: `tests/providers/kraken-provider.test.ts`, `tests/core/assets.test.ts`

**Interfaces:**
- Produces:

```ts
interface PriceProvider {
  source: "KRAKEN";
  searchAssets(query: string, currency: string | null): Promise<{ symbol: string; name: string; assetClass: "CRYPTO" }[]>;
  getCurrentPrice(symbol: string, currency: string): Promise<{ price: Amount; at: string } | null>;   // null: the provider does not know the pair
  getDailyPrices(symbol: string, currency: string, fromDay: string): Promise<{ date: string; close: Amount }[]>;
}
createKrakenExchange(credentials?: { apiKey: string; apiSecret: string }): ccxt.kraken   // enableRateLimit: true, timeout: PROVIDER_TIMEOUT_MS; plan 3 gives the credentials
createKrakenProvider(exchange: ccxt.kraken): PriceProvider
withRetry<T>(fn: () => Promise<T>, tries?: number): Promise<T>   // tries again only on a network error or a timeout of CCXT
getDeps(requestId?: string): Deps                                 // the real database, the Kraken provider, the clock, a logger with the request id (default: a new UUID)
```

- Produces in the core: `ensureDailyPrices(deps, assetId: string, currency: string, fromDay: string): Promise<void>`, `searchAssets(deps, actor, { query })`, `resolveKrakenAsset(deps, symbol: string, currency: string): Promise<{ id: string } | { code: "UNKNOWN_SYMBOL" }>`, `findManualAsset(db, userId: string, symbol: string): Promise<{ id: string } | null>`.

Rules:
- `ensureDailyPrices`: if no stored row of the asset and the currency is on or before `fromDay`, get the daily prices from `fromDay` and write each past day. If `fromDay` is the current UTC day, and the row of the current day is absent or older than `PRICE_MAX_AGE_MS`, write `getCurrentPrice` in that row. A failure of the provider goes to the log and does not throw. R34: the write path calls the internal variant `ensurePricesOfDays(deps, assetId, currency, days)` with the UTC days of all the operations of the asset in the call (`ensureDailyPrices` is that variant with `[fromDay]`). `fromDay` is the earliest day. It also gets the daily prices from `fromDay` if a past day of the list has no stored close (a gap after an older stored price), and it writes the current price if any day of the list is the current UTC day.
- `resolveKrakenAsset` makes the symbol uppercase. If the catalogue has the asset and a price of the asset in the currency is stored, it gives its id with no provider call. If not, it calls `getCurrentPrice(symbol, currency)`: null gives `UNKNOWN_SYMBOL`, also for an asset of the catalogue (R35: a position that can never have a price is a silent error); a price creates the global asset if it is absent. A failure of the provider throws `PROVIDER_UNAVAILABLE`, because the core cannot know if the symbol is correct.
- `searchAssets` gives the catalogue matches first (the `KRAKEN` assets, and the `MANUAL` assets of the user only), then the provider matches, with no duplicate. A failure of the provider gives the catalogue matches only.

- [ ] **Step 1: Record the public responses.** `scripts/record-kraken-public.ts` saves the raw JSON of the Kraken endpoints `AssetPairs`, `Assets`, `Ticker` for BTC/EUR, and `OHLC` for BTC/EUR with the interval 1440. The fixtures hold public market data only.
- [ ] **Step 2: Write the failing tests.** The provider test builds `new ccxt.kraken()` and replaces its method `fetch` with a function that gives the fixture for each URL. Read the expected values from the fixture files by hand and write them as literals.

```ts
expect(await provider.searchAssets("btc", "EUR")).toContainEqual({ symbol: "BTC", name: expect.any(String), assetClass: "CRYPTO" });
expect(await provider.getCurrentPrice("BTC", "EUR")).toEqual({ price: "<c[0] of the fixture, as text>", at: expect.any(String) });
expect(await provider.getCurrentPrice("NOPE", "EUR")).toBeNull();
const daily = await provider.getDailyPrices("BTC", "EUR", "<day in the fixture>");
expect(daily[0]).toEqual({ date: "<that day>", close: "<close text of the fixture>" });
expect(daily.some((d) => d.date === "<the last day of the fixture, which was the current day at the record>")).toBe(false);
// assets.test.ts: the clock is at 2026-12-08T10:00:00Z
expect(await resolveKrakenAsset(deps, "btc", "EUR")).toEqual({ id: expect.any(String) });
expect(await resolveKrakenAsset(deps, "NOPE", "EUR")).toEqual({ code: "UNKNOWN_SYMBOL" });
await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date: "2026-12-01", close: "45000" });
deps.prices.failAll(); expect(await resolveKrakenAsset(deps, "BTC", "EUR")).toEqual({ id: expect.any(String) });   // in the catalogue, priced in EUR: no call (R35)
await expect(resolveKrakenAsset(deps, "ETH", "EUR")).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
// ensureDailyPrices
deps.prices.daily("BTC", "EUR", { "2026-12-05": "47000", "2026-12-06": "48000" });
await ensureDailyPrices(deps, btcId, "EUR", "2026-12-05");
expect(await storedCloses(btcId, "EUR")).toEqual({ "2026-12-05": "47000", "2026-12-06": "48000" });
const n = deps.prices.calls.length; await ensureDailyPrices(deps, btcId, "EUR", "2026-12-06");
expect(deps.prices.calls.length).toBe(n);                                          // a stored row is on or before the day: no call
deps.prices.current("BTC", "EUR", "50000"); await ensureDailyPrices(deps, btcId, "EUR", "2026-12-08");
expect((await storedCloses(btcId, "EUR"))["2026-12-08"]).toBe("50000");            // the current day gets the current price
deps.prices.failAll(); await ensureDailyPrices(deps, ethId, "EUR", "2026-12-01"); // no throw
// search
expect(await searchAssets(deps, userA.human, { query: "acme" })).toEqual([]);     // the MANUAL asset ACME of user B is not visible
expect(await searchAssets(deps, userB.human, { query: "acme" })).toMatchObject([{ source: "MANUAL", symbol: "ACME" }]);
```

- [ ] **Step 3: Run the tests.** Expected: FAIL.
- [ ] **Step 4: Implement the provider.** Read each amount from the raw strings: the ticker price is `info.c[0]`, and the daily close is the fifth element of each row of the raw `OHLC` result. Use the unified codes of CCXT for the symbols (`BTC`, not `XXBT`). A day of the provider that is the current UTC day is not a past day: leave it out of `getDailyPrices`. Each call goes through `withRetry`. The public `OHLC` endpoint of Kraken gives a limited number of days: an older day has no price, thus no price warning and no value in the series.
- [ ] **Step 5: Implement the core functions and `getDeps`.**
- [ ] **Step 6: Run the tests.** Expected: PASS. Commit: `✨ feat: add the Kraken price provider, the stored prices, and the asset catalogue`.

### Task 9: Positions

**Files:**
- Create: `src/core/positions.ts`
- Test: `tests/core/positions.test.ts`

**Interfaces:**
- Produces: `computePositions(operations: PositionInput[]): PositionState[]` and `sortForPositions(operations: PositionInput[]): PositionInput[]`. They are pure functions with no database access.

```ts
type PositionInput = { assetId: string; accountId: string; type: "BUY" | "SELL"; quantity: Amount; unitPrice: Amount; fee: Amount; executedAt: string };
type PositionState = { assetId: string; quantity: Amount; averageCost: Amount; invested: Amount; realized: Amount;
  historyIncomplete: boolean; byAccount: { accountId: string; quantity: Amount }[] };
```

Rules:
- Sort by `executedAt`. At the same time, a BUY comes before a SELL.
- BUY: the cost increases by `quantity × unitPrice + fee`. The average cost is the cost divided by the quantity.
- SELL of `q` with `h` held, `q ≤ h`: `realized += q × unitPrice − fee − q × averageCost`. The average cost stays. If the quantity becomes 0, the average cost is 0.
- SELL of `q` with `h < q`: `realized += h × unitPrice − fee × h ÷ q − h × averageCost`. Then the quantity is 0, the average cost is 0, the quantity of each account is 0, and `historyIncomplete` is true. The flag stays true.
- `invested = quantity × averageCost`.
- A sale decreases the quantity of its account. That quantity can be below 0 if a different account holds the asset.

- [ ] **Step 1: Write the failing test.** The expected values come from the arithmetic by hand in the comments.

```ts
const A = [buy("2", "30000", "10", t1), buy("1", "36000", "5", t2), sell("1", "40000", "8", t3)];
// cost 60010 + 36005 = 96015; average 32005; realized 40000 − 8 − 32005 = 7987
expect(one(A)).toMatchObject({ quantity: "2", averageCost: "32005", invested: "64010", realized: "7987", historyIncomplete: false });
const B = [...A, sell("2", "35000", "0", t4), buy("1", "20000", "0", t5)];
// 70000 − 64010 = 5990; 7987 + 5990 = 13977; the new purchase starts a new average
expect(one([...A, sell("2", "35000", "0", t4)])).toMatchObject({ quantity: "0", averageCost: "0", invested: "0", realized: "13977" });
expect(one(B)).toMatchObject({ quantity: "1", averageCost: "20000", invested: "20000", realized: "13977" });
const C = [buy("1", "100", "0", t1), sell("3", "150", "3", t2)];
// covered quantity 1: 150 − 3 × 1 ÷ 3 − 100 = 49
expect(one(C)).toMatchObject({ quantity: "0", averageCost: "0", realized: "49", historyIncomplete: true });
expect(one([...C, buy("2", "200", "0", t3)])).toMatchObject({ quantity: "2", averageCost: "200", realized: "49", historyIncomplete: true });
const Dd = [sell("1", "110", "0", t1), buy("1", "100", "0", t1)];                 // same time: the BUY is first
expect(one(Dd)).toMatchObject({ quantity: "0", realized: "10", historyIncomplete: false });
expect(one([buy("0.1", "1", "0", t1), buy("0.2", "1", "0", t2)]).quantity).toBe("0.3");
const two = one([buy("1", "100", "0", t1, "accA"), buy("1", "200", "0", t2, "accB")]);
expect(two).toMatchObject({ quantity: "2", averageCost: "150" });
expect(two.byAccount).toEqual([{ accountId: "accA", quantity: "1" }, { accountId: "accB", quantity: "1" }]);
expect(computePositions(shuffle(B))).toEqual(computePositions(B));                // the input sequence has no effect
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement.** Keep the total cost and the quantity for each asset.
- [ ] **Step 4: Run the test.** Expected: PASS. Commit: `✨ feat: add the average cost calculation of the positions`.

### Task 10: The write path of the operations

**Files:**
- Create: `src/core/operations/validate.ts`, `src/core/operations/write.ts`, `src/core/operations/void.ts`, `src/db/queries/operation.ts`
- Modify: `src/core/operations/read.ts`: keep the type `OperationView` (Task 5 made it; activity.ts and index.ts import it) and add `listOperations`.
- Modify: `src/core/index.ts`: export the type `OperationInput` of the contract (defined in `src/core/operations/write.ts`).
- Modify: `tests/helpers.ts`: delete the local `OperationInput` type (Task 4 put a copy there) and use `import type { Actor, AgentActor, Amount, Deps, OperationInput } from "@/core"`.
- Test: `tests/core/writes.test.ts`, `tests/core/operations-read.test.ts`

**Interfaces:**
- Consumes: `computePositions`, `sortForPositions`, `resolveKrakenAsset`, `findManualAsset`, `ensureDailyPrices`, `addActivity`, `parseAmount`, `parseInstant`, `localDay`.
- Produces: `addOperations`, `listOperations`, `voidOperation`, `restoreOperation` of the contract.
- Produces for plan 3: `writeOperations(deps, actor, input: { operations: OperationInput[]; requestId?: string; acceptWarnings?: boolean }): Promise<AddOperationsResult>` in `write.ts`. `addOperations` gives `NOT_ALLOWED` for the actor sync, gives an `INVALID_FIELD` issue with the index -1 if the request id is absent, and then calls `writeOperations`. Plan 3 adds the branches for the actor sync.

Sequence of `writeOperations`:
1. If the agent already has an item with this request id, give the result of that item and write nothing.
2. Check the count of operations (`TOO_MANY_OPERATIONS`, index -1) and the format of each field (`INVALID_FIELD`): the quantity is positive, the unit price and the fee are not negative, the type, the currency, the time (with its offset, and on or after `1970-01-01T00:00:00Z`: R37), and the note length. Then check the currency (`CURRENCY_MISMATCH`), which needs no asset.
3. For each `KRAKEN` asset of the operations that have no issue, call `resolveKrakenAsset`. `UNKNOWN_SYMBOL` is an error of that operation. Then call `ensurePricesOfDays` one time for each asset, with the days of its operations in the call (R34). A `KRAKEN` asset is global, thus it can stay if the call writes nothing.
4. Run the other checks below. R31: steps 4 to 6 run in ONE `inTransaction`, after the provider calls of step 3 (no provider call runs in it). The transaction first gives the result of an item of the agent with the same request id, if one exists now; then it reads the base currency again with `tx` and checks the currency again (`CURRENCY_MISMATCH` if a different call set a different base currency after step 2), and it reads the accounts, the `MANUAL` assets, the stored operations, and the stored closes with `tx`. The Db queue runs the transactions of a process one after the other, thus two calls at the same time cannot mix currencies, sell more than the held quantity, or miss a duplicate.
5. If one error exists, give `rejected` with all the errors. If not, and one warning exists and `acceptWarnings` is not true, give `warnings` with all the warnings. The transaction then ends with no write.
6. In the same transaction: create the absent `MANUAL` assets, insert the operations with the origin from the actor kind, add one `OPERATIONS_ADDED` item with the request id, set `activity_id` of the operations, and set the base currency if it is empty with `setBaseCurrencyIfNull(tx, userId, currency)` of `src/db/queries/settings.ts`. It is an upsert, because a real user has no row of settings (R12): a plain `UPDATE user_settings` changes nothing for that user, and the tests do not see it, because `makeUser` inserts a row. Do not call `updateSettings` here: it gives `NOT_ALLOWED` to an agent, and it opens its own transaction, which fails fast inside this one.

Checks:
- `ACCOUNT_NOT_FOUND`: the account is not an account of the user.
- `ASSET_DETAILS_REQUIRED`: the source is `MANUAL`, `findManualAsset` gives null, and the name or the asset class is absent.
- `CURRENCY_MISMATCH`: the currency is not the base currency. If the base currency is empty, the currency of the first operation of the call is the base currency for the other operations.
- `DATE_IN_FUTURE`: `executedAt` is after `deps.now()`.
- `SELL_EXCEEDS_HOLDING`: take the stored operations of the asset that are not void and all the other operations of the call, put the sale with them, and sort with `sortForPositions`. Run `computePositions` on the operations that come before the sale. The sale is an error if its quantity is larger than that quantity. Do not use the flag `historyIncomplete` for this check.
- `POSSIBLE_DUPLICATE` (warning): a stored operation that is not void, or an earlier operation of the call, has the same account, asset, type, and quantity, and the same `localDay` in the time zone of the user.
- `PRICE_FAR_FROM_MARKET` (warning): the stored close of the UTC day of the operation exists, and the unit price is more than `PRICE_WARNING_RATIO` times the close or less than the close divided by it.

Each message tells the agent the next step. Examples: `ACCOUNT_NOT_FOUND`: "Call get_context to get the accounts, or create_account." `UNKNOWN_SYMBOL`: "Call search_assets to find the symbol." `SELL_EXCEEDS_HOLDING`: "Record the missing purchase first."

- [ ] **Step 1: Write the failing tests.** `codeOf(operation)` gives the code of the first issue of a call with that one operation. The clock is at `2026-12-08T10:00:00Z`.

```ts
// each row of the table of spec 7.3
expect(await codeOf(op({ accountId: "missing" }))).toBe("ACCOUNT_NOT_FOUND");
expect(await codeOf(op({ accountId, asset: { source: "KRAKEN", symbol: "NOPE" } }))).toBe("UNKNOWN_SYMBOL");
expect(await codeOf(op({ accountId, asset: { source: "MANUAL", symbol: "ACME" } }))).toBe("ASSET_DETAILS_REQUIRED");
expect((await tryWrite(op({ accountId, asset: { source: "MANUAL", symbol: "ACME", name: "Acme Inc", assetClass: "STOCK" } }))).status).toBe("written");
expect((await tryWrite(op({ accountId, quantity: "2", asset: { source: "MANUAL", symbol: "ACME" } }))).status).toBe("written");   // the asset exists now
expect(await codeOf(op({ accountId, executedAt: "2026-12-08T10:00:01Z" }))).toBe("DATE_IN_FUTURE");
expect(await addOperations(deps, agent, { requestId: "big", operations: Array.from({ length: 101 }, (_, i) => op({ accountId, quantity: String(i + 1) })) }))
  .toMatchObject({ status: "rejected", errors: [{ index: -1, code: "TOO_MANY_OPERATIONS" }] });
expect(await codeOf(op({ accountId, asset: eth, type: "SELL" }))).toBe("SELL_EXCEEDS_HOLDING");                  // nothing held
// the sale check does not use the flag: buy 1, sell 1, void the buy; the history is now incomplete
const b1 = await write(op({ accountId, asset: eth, quantity: "1", executedAt: "2026-11-01T10:00:00Z" }));
await write(op({ accountId, asset: eth, type: "SELL", quantity: "1", executedAt: "2026-11-02T10:00:00Z" }));
await voidOperation(deps, agent, b1.operations[0].id);
expect(await codeOf(op({ accountId, asset: eth, type: "SELL", quantity: "5", executedAt: "2026-11-03T10:00:00Z" }))).toBe("SELL_EXCEEDS_HOLDING");
// a sale before its purchase in the list of one call is correct, because the check uses the execution times
expect((await addOperations(deps, agent, { requestId: "r5", operations: [sellSol1At("2026-11-05"), buySol1At("2026-11-04")] })).status).toBe("written");
// all or nothing
const r = await addOperations(deps, agent, { requestId: "r1", operations: [op({ accountId, quantity: "7" }), op({ accountId, quantity: "8", currency: "USD" })] });
expect(r).toMatchObject({ status: "rejected", errors: [{ index: 1, code: "CURRENCY_MISMATCH" }] });
expect(await countOperations({ quantity: "7" })).toBe(0);
// a warning stops the first call and not the call that accepts it
await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date: "2026-11-10", close: "50000" });
const cheap = op({ accountId, unitPrice: "500", executedAt: "2026-11-10T10:00:00Z" });
expect(await addOperations(deps, agent, { requestId: "r2", operations: [cheap] })).toMatchObject({ status: "warnings", warnings: [{ index: 0, code: "PRICE_FAR_FROM_MARKET" }] });
const ok = await addOperations(deps, agent, { requestId: "r2", operations: [cheap], acceptWarnings: true });   // the same request id
expect(ok.status).toBe("written");
// the provider has no price for the day: no warning
expect((await tryWrite(op({ accountId, quantity: "3", unitPrice: "500", executedAt: "2026-10-01T10:00:00Z" }))).status).toBe("written");
// a backdated operation gets the daily prices first, and then the check finds the unit error
deps.prices.daily("ETH", "EUR", { "2026-09-01": "3000" });
expect(await codeOf(op({ accountId, asset: eth, unitPrice: "3", executedAt: "2026-09-01T10:00:00Z" }))).toBe("PRICE_FAR_FROM_MARKET");
// a unit error on the current day: the fake gives the current price 100 for BTC/EUR
expect(await codeOf(op({ accountId, quantity: "4", unitPrice: "1", executedAt: "2026-12-08T09:00:00Z" }))).toBe("PRICE_FAR_FROM_MARKET");
// a repeated call writes nothing and gives the first result
const again = await addOperations(deps, agent, { requestId: "r2", operations: [cheap], acceptWarnings: true });
expect(again).toEqual(ok); expect(await countOperationsOfRequest("r2")).toBe(1);
// two calls at the same time with one request id (Review Focus 3)
const [x, y] = await Promise.all([addOperations(deps, agent, reqR9), addOperations(deps, agent, reqR9)]);
expect(x).toEqual(y); expect(await countOperationsOfRequest("r9")).toBe(1);
// the duplicate check uses the day of the time zone of the user (Europe/Madrid, UTC+1 in December)
await write(op({ accountId, quantity: "9", executedAt: "2026-12-07T23:30:00+01:00" }));
expect(await codeOf(op({ accountId, quantity: "9", executedAt: "2026-12-07T09:00:00+01:00" }))).toBe("POSSIBLE_DUPLICATE");   // same local day
expect((await tryWrite(op({ accountId, quantity: "9", executedAt: "2026-12-08T00:30:00+01:00" }))).status).toBe("written");   // next local day, same UTC day
// malformed inputs (Review Focus 1 and 2)
for (const quantity of ["1e3", "-1", "0", " 1", "1,5", "NaN"]) expect(await codeOf(op({ accountId, quantity }))).toBe("INVALID_FIELD");
expect(await codeOf(op({ accountId, executedAt: "2026-12-08T10:00:00" }))).toBe("INVALID_FIELD");
expect(await codeOf(op({ accountId, note: "x".repeat(501) }))).toBe("INVALID_FIELD");
expect(await codeOf(op({ accountId, type: "DIVIDEND" as any }))).toBe("INVALID_FIELD");
expect(await addOperations(deps, agent, { requestId: "", operations: [op({ accountId })] })).toMatchObject({ status: "rejected", errors: [{ index: -1, code: "INVALID_FIELD" }] });
expect((await write(op({ accountId, quantity: "11", asset: { source: "KRAKEN", symbol: "btc" } }))).operations[0].asset.symbol).toBe("BTC");
// the first written operation sets the base currency, and then the currency is locked
expect(await getSettings(deps, human)).toMatchObject({ baseCurrency: "EUR", baseCurrencyLocked: true });
await expect(updateSettings(deps, human, { baseCurrency: "USD" })).rejects.toMatchObject({ code: "BASE_CURRENCY_LOCKED" });
expect(await updateSettings(deps, human, { baseCurrency: "eur" })).toMatchObject({ baseCurrency: "EUR" });          // the same value is not a change
// a real user has no row of settings (R12): the first write creates it; a void does not unlock the currency
const solo = await makeUser(deps); const soloAgent = await makeAgent(deps, solo.userId);
await rawQuery(deps.db, "DELETE FROM user_settings WHERE user_id = ?", [solo.userId]);
const soloAccount = await makeAccount(deps, solo.human);
const s1 = await addOperations(deps, soloAgent, { requestId: "solo-1", operations: [op({ accountId: soloAccount.id })], acceptWarnings: true });
expect(s1.status).toBe("written");
expect(await getSettings(deps, solo.human)).toMatchObject({ baseCurrency: "EUR", baseCurrencyLocked: true });
await voidOperation(deps, soloAgent, s1.operations[0].id);                                                           // every operation of the user is void now
expect(await getSettings(deps, solo.human)).toMatchObject({ baseCurrency: "EUR", baseCurrencyLocked: true });
await expect(updateSettings(deps, solo.human, { baseCurrency: "USD" })).rejects.toMatchObject({ code: "BASE_CURRENCY_LOCKED" });
expect(await updateSettings(deps, solo.human, { baseCurrency: "eur" })).toMatchObject({ baseCurrency: "EUR" });
// the result, the item, and the author
const w = await write(op({ accountId, quantity: "0.5", unitPrice: "40000", fee: "2" }));
expect(w.operations[0]).toMatchObject({ origin: "AGENT", agentCallsign: "TST", activityId: w.activityId, quantity: "0.5", unitPrice: "40000", fee: "2", amount: "20000",
  asset: { source: "KRAKEN", symbol: "BTC", assetClass: "CRYPTO" } });
expect(await getActivityItem(deps, human, w.activityId)).toMatchObject({ actor: "AGENT", type: "OPERATIONS_ADDED",
  data: { activated: [w.operations[0].id], voided: [], operations: [{ type: "BUY", symbol: "BTC", assetClass: "CRYPTO", quantity: "0.5", unitPrice: "40000", amount: "20000", accountName: "Main" }] } });
// void and restore
const id = w.operations[0].id; const v = await voidOperation(deps, agent, id);
expect((await listOperations(deps, human, {})).operations.map((o) => o.id)).not.toContain(id);
expect((await listOperations(deps, human, { includeVoided: true })).operations.find((o) => o.id === id)!.voidedAt).not.toBeNull();
expect(await getActivityItem(deps, human, v.activityId)).toMatchObject({ type: "OPERATION_VOIDED", data: { activated: [], voided: [id] }, operations: [{ id }] });
await expect(voidOperation(deps, agent, id)).rejects.toMatchObject({ code: "ALREADY_VOIDED" });
await restoreOperation(deps, agent, id); await expect(restoreOperation(deps, agent, id)).rejects.toMatchObject({ code: "NOT_VOIDED" });
// the read: the most recent execution time first, the filters, one page for each call
const page1 = await listOperations(deps, human, { limit: 2 }); expect(page1.operations).toHaveLength(2); expect(page1.nextCursor).not.toBeNull();
expect((await listOperations(deps, human, { assetId: ethId })).operations.every((o) => o.asset.symbol === "ETH")).toBe(true);
```

- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement the validation and `writeOperations`.** For the race of Review Focus 3: catch the unique error of (`agent_id`, `request_id`) and give the stored result.
- [ ] **Step 4: Implement `voidOperation`, `restoreOperation`, and `listOperations`.** A void adds an `OPERATION_VOIDED` item with `voided: [id]`. A restore adds an `OPERATION_RESTORED` item with `activated: [id]`. Each is one transaction. The limit of `listOperations` is `PAGE_SIZE_DEFAULT`, with a maximum of `PAGE_SIZE_MAX`.
- [ ] **Step 5: Run the tests.** Expected: PASS. Check that `grep -n "type OperationInput" tests/` finds nothing: the helper `op` uses the type of the core. Commit: `✨ feat: add the write path of the operations with its errors and warnings`.

### Task 11: Undo

**Files:**
- Create: `src/core/operations/undo.ts`
- Modify: `src/core/activity.ts` (`canUndo` and `operations` of `getActivityItem`)
- Test: `tests/core/undo.test.ts`

**Interfaces:**
- Produces: `undoActivity` of the contract.

Rules:
- The types with an undo are `OPERATIONS_ADDED`, `OPERATION_VOIDED`, `OPERATION_RESTORED`, and `UNDO`. Each other type gives `NOT_UNDOABLE`.
- The undo voids the operations of `activated` that are active, and restores the operations of `voided` that are void. If no operation changes, the error is `NOTHING_TO_UNDO`.
- The new `UNDO` item holds `undoes`, and its own `activated` and `voided` lists with the operations that it changed.
- `canUndo` is true if the type has an undo and a minimum of one operation of the item changes with the undo.

- [ ] **Step 1: Write the failing test.**

```ts
const w = await write(op({ accountId, quantity: "1" }), op({ accountId, quantity: "2", asset: eth }));
expect(await getActivityItem(deps, human, w.activityId)).toMatchObject({ canUndo: true, operations: [{}, {}] });
const u1 = await undoActivity(deps, human, w.activityId);
expect((await listOperations(deps, human, {})).operations).toEqual([]);                   // the undo voids the operations
expect(await getActivityItem(deps, human, u1.activityId)).toMatchObject({ actor: "HUMAN", type: "UNDO", canUndo: true,
  data: { undoes: w.activityId, activated: [], voided: expect.arrayContaining(w.operations.map((o) => o.id)) } });
expect((await getActivityItem(deps, human, u1.activityId)).operations).toHaveLength(2);
expect((await getActivityItem(deps, human, w.activityId)).canUndo).toBe(false);           // no operation changes now
await expect(undoActivity(deps, human, w.activityId)).rejects.toMatchObject({ code: "NOTHING_TO_UNDO" });
await undoActivity(deps, human, u1.activityId);
expect((await listOperations(deps, human, {})).operations).toHaveLength(2);               // the undo of the undo restores them
expect((await listActivity(deps, human, { limit: 3 })).items.map((i) => i.type)).toEqual(["UNDO", "UNDO", "OPERATIONS_ADDED"]);
await expect(undoActivity(deps, human, accountCreatedItemId)).rejects.toMatchObject({ code: "NOT_UNDOABLE" });
expect((await getActivityItem(deps, human, accountCreatedItemId)).canUndo).toBe(false);
await expect(undoActivity(deps, agent, w.activityId)).rejects.toMatchObject({ code: "NOT_ALLOWED" });
const opId = w.operations[0].id; const v = await voidOperation(deps, agent, opId); await undoActivity(deps, human, v.activityId);
expect((await listOperations(deps, human, {})).operations.map((o) => o.id)).toContain(opId);   // the undo of a void restores
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement `undoActivity` in one transaction.**
- [ ] **Step 4: Run the test.** Expected: PASS. Commit: `✨ feat: add the undo of an activity item`.

### Task 12: Price update, portfolio, and position reads

**Files:**
- Create: `src/core/portfolio.ts`, `src/core/context.ts`
- Modify: `src/core/prices.ts` (`refreshPrices`), `src/db/queries/operation.ts`
- Test: `tests/core/portfolio.test.ts`

**Interfaces:**
- Consumes: `computePositions`, the price queries, the provider.
- Produces: `refreshPrices`, `getPortfolio`, `getPosition`, `getContext` of the contract.

Rules of `refreshPrices`:
- It takes each `KRAKEN` asset with an open position, of one user or of all the users, with the base currency of its holders.
- It writes the current price in the row of the current UTC day.
- A stored past day is complete if its `fetched_at` is after the end of that day. It gets the daily prices from the day after the last complete day. With no complete day, it gets them from the day before the first operation of the asset. It writes each past day.
- A failure for one asset adds 1 to `failed` and does not throw.

Rules of the reads:
- If the row of the current day of an open `KRAKEN` position is absent or older than `PRICE_MAX_AGE_MS`, call `refreshPrices(deps, { userId })` first. R36: the read runs this update through the internal variant `refreshPricesUntil(deps, { userId }, signal)` with a total time budget of `READ_REFRESH_BUDGET_MS` (3 s, in `limits.ts`). At the end of the budget the read aborts the signal, logs it, and continues: the pairs that the update did not reach keep their stored prices and show `priceStale`, and a late answer of the provider writes nothing. The price job calls `refreshPrices` with no budget.
- `price` is the row of the most recent day. `priceStale` is true if the most recent row is a past UTC day, or if `priceAt` is older than `PRICE_MAX_AGE_MS` after the update (R27).
- `marketValue = quantity × price`. `unrealized = marketValue − invested`. `weight = marketValue ÷ totals.marketValue × 100`.
- `dayChange = quantity × (close of the current UTC day − close of the day before)`. `dayChangePct = dayChange ÷ (quantity × close of the day before) × 100`. If one of the two rows is absent, the two values are null.
- A position with no price has null for `price`, `marketValue`, `weight`, `dayChange`, `dayChangePct`, and `unrealized`, and makes `totals.incomplete` true. A `MANUAL` asset has no price.
- `totals.marketValue` and `totals.unrealized` add the positions with a price. `totals.dayChange` adds the positions with a day change. `totals.dayChangePct = totals.dayChange ÷ (the sum of quantity × close of the day before, for the same positions) × 100`, or null if that sum is 0. `totals.invested` adds the positions that the result holds. `totals.realized` adds all the assets of the user.
- `unreviewed` is true if an activity item with the actor `AGENT` and no review time has a change that is still in effect on an operation of the asset: an operation that the item made active (written or restored) and that is active now, or an operation that the item voided and that is void now. These are the operations that its undo would change (`pendingUndo`). Thus an agent's write, void, and restore all give the mark (final review F1: the first rule, which joined only on the item that wrote the operation, missed an agent's void and restore).
- `byAccount` lists the accounts whose quantity is not 0, each with its `accountName` from the accounts of the user, sorted by account name, then by account id (R25).
- `getPortfolio` gives the positions with a quantity above 0, and the positions with `historyIncomplete`. The sequence is the market value, the largest first; then the positions with no price, by symbol. `getPosition` gives a position also if its quantity is 0, and gives `NOT_FOUND` for an asset with no operation of the user.

- [ ] **Step 1: Write the failing test.** The clock is at `2026-12-08T10:00:00Z`.

```ts
// refreshPrices: the user holds 1 SOL since 2026-12-05; the fake has no SOL prices at the write
deps.prices.current("SOL", "EUR", "50"); deps.prices.daily("SOL", "EUR", { "2026-12-05": "47", "2026-12-06": "48", "2026-12-07": "49" });
await seedPrice(deps, { source: "KRAKEN", symbol: "SOL", currency: "EUR", date: "2026-12-06", close: "1", fetchedAt: "2026-12-06T09:00:00.000Z" }); // not complete
expect(await refreshPrices(deps, {})).toEqual({ updated: 1, failed: 0 });
expect(await storedCloses(solId, "EUR")).toEqual({ "2026-12-05": "47", "2026-12-06": "48", "2026-12-07": "49", "2026-12-08": "50" });
deps.prices.failNext(); expect(await refreshPrices(deps, {})).toEqual({ updated: 0, failed: 1 });   // a failure does not throw
// portfolio of a second user: 2 BTC at 30000 (fee 0), 10 ACME (MANUAL) at 5, and 1 ETH at 2000
// stored closes: BTC 2026-12-07 = 39000 and 2026-12-08 = 40000; ETH 2026-12-08 = 2500 only; the rows of 2026-12-08 have fetchedAt = now
const p = await getPortfolio(deps, human);
expect(p.positions.map((x) => x.asset.symbol)).toEqual(["BTC", "ETH", "ACME"]);          // by market value; no price last
expect(p.positions[0]).toMatchObject({ quantity: "2", averageCost: "30000", invested: "60000", price: "40000", priceStale: false,
  marketValue: "80000", unrealized: "20000", dayChange: "2000", dayChangePct: "2.564102564102564103",   // 2000 ÷ 78000 × 100
  weight: "96.969696969696969697", unreviewed: true });                                   // 80000 ÷ 82500 × 100
expect(p.positions[1]).toMatchObject({ marketValue: "2500", unrealized: "500", dayChange: null, dayChangePct: null });   // no close of the day before
expect(p.positions[2]).toMatchObject({ quantity: "10", invested: "50", price: null, marketValue: null, weight: null, unrealized: null });
expect(p.totals).toEqual({ marketValue: "82500", invested: "62050", unrealized: "20500", realized: "0", dayChange: "2000",
  dayChangePct: "2.564102564102564103", incomplete: true });
// the provenance mark goes away after the review
await markActivityReviewed(deps, human, btcWrite.activityId);
expect((await getPortfolio(deps, human)).positions[0].unreviewed).toBe(false);
// an old price starts an update
deps.clock.set("2026-12-08T11:00:00Z"); deps.prices.current("BTC", "EUR", "41000");
expect((await getPortfolio(deps, human)).positions[0]).toMatchObject({ price: "41000", priceStale: false });
// the provider is down (Review Focus 4)
deps.clock.set("2026-12-08T12:00:00Z"); deps.prices.failAll();
expect((await getPortfolio(deps, human)).positions[0]).toMatchObject({ price: "41000", priceStale: true, priceAt: "2026-12-08T11:00:00.000Z" });
// an incomplete history: buy 1 DOT, sell 1 DOT, void the buy
expect(await getPosition(deps, human, dotId)).toMatchObject({ quantity: "0", historyIncomplete: true });
expect((await getPortfolio(deps, human)).positions.map((x) => x.asset.symbol)).toContain("DOT");
await expect(getPosition(deps, otherUser.human, dotId)).rejects.toMatchObject({ code: "NOT_FOUND" });
expect(await getContext(deps, agent)).toEqual({ now: "2026-12-08T12:00:00.000Z", timeZone: "Europe/Madrid", baseCurrency: "EUR", callsign: "TST",
  accounts: [{ id: accountId, name: "Main", platform: { id: expect.any(String), name: "Kraken", slug: "kraken" } }] });
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement.** `getContext` gives a null callsign for the human.
- [ ] **Step 4: Run the test.** Expected: PASS. Commit: `✨ feat: add the price update and the portfolio read with the provenance mark`.

### Task 13: Value series

**Files:**
- Create: `src/core/series.ts`
- Test: `tests/core/series.test.ts`

**Interfaces:**
- Produces: `computeValueSeries(operations: PositionInput[], closes: Map<string /* assetId */, Map<string /* day */, Amount>>, fromDay: string, toDay: string): { points: { date: string; value: Amount }[]; incomplete: boolean }` (pure), and `getValueSeries` of the contract.

Rules:
- The value of a day is the sum, for each asset, of the quantity at the end of that UTC day times the close of that day. The quantity follows the rules of Task 9.
- If a day has no close for an asset, use the most recent close before that day. If no close is before that day, the asset adds nothing, and `incomplete` is true.
- The last day is the current UTC day. `1W` is the last day and the 6 days before it, `1M` is 30 days, `1Y` is 365 days, `YTD` starts on 1 January, and `ALL` starts on the day of the first operation. A period does not start before the day of the first operation. With no operation, the result has no points and a null summary.
- With `assetId`, the series holds only the operations of that asset.
- `getValueSeries` reads the stored prices only. It does not call `refreshPrices` (R9).
- `getValueSeries` adds to each point its `change` and `changePct` from the first point of the period, and adds the `summary`. `changePct` is null if the first value is 0. The dashboard uses these values, because a page does no arithmetic.

- [ ] **Step 1: Write the failing test.**

```ts
// BUY 1 BTC on 2026-01-01 and BUY 1 BTC on 2026-01-03; closes: 01-01 = 100, 01-02 = 110, 01-04 = 120 (no close on 01-03)
expect(computeValueSeries(ops, closes, "2026-01-01", "2026-01-04")).toEqual({ incomplete: false, points: [
  { date: "2026-01-01", value: "100" }, { date: "2026-01-02", value: "110" },
  { date: "2026-01-03", value: "220" },          // 2 × the close of the day before
  { date: "2026-01-04", value: "240" } ] });
// an asset with no close adds nothing and sets the flag
expect(computeValueSeries([...ops, manualBuy], closes, "2026-01-04", "2026-01-04")).toEqual({ incomplete: true, points: [{ date: "2026-01-04", value: "240" }] });
// a sale on 2026-01-04 at 12:00 decreases the value of that day: 1 × 120
expect(computeValueSeries([...ops, sellOneOnJan4], closes, "2026-01-04", "2026-01-04").points[0].value).toBe("120");
deps.clock.set("2026-01-04T10:00:00Z");
const all = await getValueSeries(deps, human, { period: "ALL" });
expect(all.points).toHaveLength(4);
expect(all.points[3]).toEqual({ date: "2026-01-04", value: "240", change: "140", changePct: "140" });   // from 100 to 240
expect(all.summary).toEqual({ start: "100", end: "240", change: "140", changePct: "140", high: "240", low: "100" });
expect((await getValueSeries(deps, human, { period: "1W" })).points).toHaveLength(4);     // the period does not start before the first operation
deps.clock.set("2026-01-20T10:00:00Z");
expect((await getValueSeries(deps, human, { period: "1W" })).points.map((pt) => pt.date)).toEqual(
  ["2026-01-14", "2026-01-15", "2026-01-16", "2026-01-17", "2026-01-18", "2026-01-19", "2026-01-20"]);   // 7 points, each 240
expect(await getValueSeries(deps, human, { period: "ALL", assetId: ethId })).toMatchObject({ points: [], summary: null });   // no operation of that asset
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the test.** Expected: PASS. Commit: `✨ feat: add the value series of the portfolio`.

### Task 14: Price job route

**Files:**
- Create: `src/app/api/jobs/prices/route.ts`, `src/lib/job-auth.ts`, `vercel.json`
- Test: `tests/routes/access.test.ts` (add the cases)

**Interfaces:**
- Produces: `isJobAuthorized(request: Request, secret: string): boolean`. It compares the header `Authorization` with `Bearer <CRON_SECRET>` in constant time. Plan 3 uses it.

The scheduler of Vercel sends a GET with `Authorization: Bearer <CRON_SECRET>`. The Hobby plan permits one run each day. Thus the update at read time of Task 12 keeps the prices current. `vercel.json`: `{ "crons": [{ "path": "/api/jobs/prices", "schedule": "0 3 * * *" }] }`.

- [ ] **Step 1: Write the failing test.** The test file replaces the module `@/lib/deps` with `vi.mock`, so that `getDeps` gives the result of `makeTestDeps()`. Thus the test uses a temporary database and the fake provider.

```ts
expect((await GET(new Request("http://localhost/api/jobs/prices"))).status).toBe(401);
expect((await GET(new Request("http://localhost/api/jobs/prices", { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
const ok = await GET(new Request("http://localhost/api/jobs/prices", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
expect(ok.status).toBe(200); expect(await ok.json()).toEqual({ updated: 0, failed: 0 });
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement.** The route calls `refreshPrices(getDeps(), {})` and gives the counts as JSON.
- [ ] **Step 4: Run the test.** Expected: PASS. Commit: `✨ feat: add the price job route`.

### Task 15: MCP tools

**Files:**
- Create: `src/core/rate-limit.ts`, `src/mcp/run-tool.ts`, `src/mcp/instructions.ts`, `src/mcp/tools/get_context.ts`, `search_assets.ts`, `create_account.ts`, `add_operations.ts`, `list_operations.ts`, `void_operation.ts`, `restore_operation.ts`, `get_portfolio.ts`, `src/mcp/tools/index.ts`
- Modify: `src/mcp/server.ts` (remove `whoami`), `src/app/api/mcp/route.ts`, `src/db/queries/tool-call.ts`
- Test: `tests/mcp/tools.test.ts`

**Interfaces:**
- Produces: `checkRateLimit` of the contract, and:

```ts
type ToolDef<I, O> = { name: string; title: string; description: string; inputSchema: z.ZodType<I>;
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint: boolean };   // openWorldHint is true only if the tool calls Kraken
  run(deps: Deps, actor: AgentActor, input: I): Promise<{ structured: O; text: string; activityId?: string; isError?: boolean }> };
const tools: ToolDef<any, any>[];                                   // plan 3 adds sync_now and get_sync_status to this list
runTool(deps, actor: AgentActor, name: string, args: unknown): Promise<{ content: [{ type: "text"; text: string }]; structuredContent?: unknown; isError?: true }>
buildServer(deps: Deps, claims: { userId: string; clientId: string }): McpServer
```

Rules:
- Each `run` calls one core function. A tool file imports no query and holds no rule.
- A write tool gives the id of the activity item that it added as `activityId`, so that `runTool` links the call to the item as its trace (spec 7.5). `create_account` calls the internal core variant `createAccountWithItem` of `src/core/accounts.ts`, which gives `{ account, activityId }`; the contract functions `createAccount` and `createAccountInTx` keep their result `AccountView` (final review, F2).
- The input schema of a tool gives the shape only: each amount and each time is a string with no pattern. The core does the validation, so that the agent gets all the issues with their codes.
- `runTool` does these steps: parse the input with Zod; record the start of the call (`startToolCall` of `src/core/trace.ts`); call `run`; complete the record with the status, the duration, and the `activityId` (`completeToolCallRecord`); give the result. The record holds the parsed input, thus an unknown field of the agent is not stored. If the parse fails, the record holds only the paths of the issues, and the result is `INVALID_FIELD`. `recordToolCall` of the contract stays: it records a finished call in one insert.
- The rate limit is exact for each call (R32, final review F3): `startToolCall` counts the calls of the agent in the window and inserts the `tool_call` row in one `inTransaction`, before the tool runs. Above the limit it throws `RATE_LIMITED`; `runTool` gives that error, records nothing, and does not run the tool. The row of a running call has the status `ERROR` until its end is recorded. A call of an unknown tool or with input that does not parse also counts.
- A `CoreError` gives `isError: true` and the text `<code>: <message>`. The tool `add_operations` sets `isError` for the status `rejected` or `warnings`, with all the issues in the structured result. Thus a call that does not write adds no item.
- An error that is not a `CoreError` gives `INTERNAL: Something went wrong.` to the agent and the full detail to the log.
- `checkRateLimit` counts the tool calls of the agent of that user and client in the last 60 seconds, and throws `RATE_LIMITED` if the count is `MCP_RATE_LIMIT` or more. A client with no agent record passes.
- The route does this for each request: it refuses a JSON-RPC batch (a JSON array body) with 400 (R32), then `checkAgentAccess` (401 on `AGENT_REMOVED`), then `checkRateLimit` (429 on `RATE_LIMITED`; the fast check, which the exact count of `runTool` completes), then the MCP handler with `buildServer(getDeps(), claims)`.
- The handler of each tool calls `resolveAgent(deps, claims)`, then `runTool`. Thus the first tool call of a new client creates the agent record (spec 7.2).
- Annotations: the read tools have `readOnlyHint: true`. `void_operation` has `destructiveHint: true`. `add_operations` has `idempotentHint: true`.
- The text of `get_portfolio` names each position with `historyIncomplete` and says: "Record the missing purchase."
- `src/mcp/instructions.ts` holds the text for the agent with the sequence of spec 7.1: get the context, search the asset, write the operations, tell the user what the tracker wrote. It also says: give each amount as a decimal string, give each time with its offset, make a new request id for each new write, do no arithmetic, and tell the user each warning before you accept it. Confirm in the SDK documentation how `McpServer` gets the `instructions` text.

Tool descriptions:

| Tool | Description |
|---|---|
| `get_context` | Call this first. Gives the current date and time, the time zone and the base currency of the user, the accounts, and your callsign. |
| `search_assets` | Find the source and the symbol of an asset from its ticker symbol, for example BTC. Kraken lists tickers, not full names. Call it before `add_operations` if you do not know them. (R38: Kraken gives no full names. The input says "the ticker symbol, for example BTC for Bitcoin". The text of no match tells the agent to search the ticker before it writes a `MANUAL` asset, and the instructions say the same. The provider also matches the codes of Kraken for an asset, its id and its altname, for example XXBT and XBT for BTC. The fake provider of the tests searches the codes only, and its names are the codes.) |
| `create_account` | Create an account of the user on a platform, for example an exchange or a broker. |
| `add_operations` | Validate and write one or more BUY or SELL operations. Give each amount as a decimal string and each time with its offset. If the result has warnings, tell the user, and call again with `acceptWarnings` only if the user accepts. |
| `list_operations` | Give the operations, the most recent first, one page for each call. Use the filters for the account, the asset, and the dates. Set `includeVoided` to get the voided operations. |
| `void_operation` | Mark one operation as void. To correct an operation, void it and add a new one. |
| `restore_operation` | Remove the void mark from one operation. |
| `get_portfolio` | Give the positions and the totals. All the numbers come from the tracker. Do not calculate them again. |

- [ ] **Step 1: Write the failing test.**

```ts
expect(tools.map((t) => t.name).sort()).toEqual(["add_operations", "create_account", "get_context", "get_portfolio", "list_operations", "restore_operation", "search_assets", "void_operation"]);
for (const t of tools) expect(JSON.stringify(z.toJSONSchema(t.inputSchema))).not.toMatch(/userId|agentId|user_id|agent_id/);
const res = await runTool(deps, agent, "add_operations", { requestId: "r1", operations: [op({ accountId })], extra: "x" });
expect(res.isError).toBeUndefined();
expect(res.structuredContent).toMatchObject({ status: "written", operations: [{ quantity: "1", unitPrice: "100" }] });   // raw decimal strings
const item = await getActivityItem(deps, human, (res.structuredContent as any).activityId);
expect(item.toolCalls).toMatchObject([{ toolName: "add_operations", status: "OK" }]);     // the trace of the item
expect(JSON.stringify(item.toolCalls[0].args)).not.toContain("extra");                    // only the parsed input is stored
const bad = await runTool(deps, agent, "add_operations", { requestId: "r2", operations: [op({ accountId, quantity: "2", currency: "USD" })] });
expect(bad.isError).toBe(true); expect(bad.structuredContent).toMatchObject({ status: "rejected", errors: [{ code: "CURRENCY_MISMATCH" }] });
expect(await countActivity("OPERATIONS_ADDED")).toBe(1);                                  // a call that fails adds no item
expect(await countToolCalls({ status: "ERROR" })).toBe(1);                                // but it is in the trace table
expect((await runTool(deps, agent, "add_operations", { requestId: 5 })).content[0].text).toMatch(/INVALID_FIELD/);
expect((await runTool(deps, agent, "nope", {})).isError).toBe(true);
expect((await runTool(deps, agentWithIncompleteDot, "get_portfolio", {})).content[0].text).toMatch(/DOT.*Record the missing purchase/s);
// the rate limit is for each agent
const claims = { userId, clientId: clientIdOf(agent) };
await checkRateLimit(deps, claims);                                                       // below the limit: no error
for (let i = await countToolCalls({ agentId: agent.agentId }); i < 60; i++) await runTool(deps, agent, "get_context", {});
await expect(checkRateLimit(deps, claims)).rejects.toMatchObject({ code: "RATE_LIMITED" });
await checkRateLimit(deps, { userId, clientId: clientIdOf(otherAgent) });                 // a different agent passes
deps.clock.set("2026-12-08T10:01:01Z"); await checkRateLimit(deps, claims);               // after 60 seconds: no error
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement the tools, `runTool`, `checkRateLimit`, the server, and the route.** `buildServer` registers each `ToolDef` with `server.registerTool`.
- [ ] **Step 4: Run the test.** Expected: PASS. Commit: `✨ feat: add the MCP tools with the trace and the rate limit`.

### Task 16: Isolation, the full loop, and the documents

**Files:**
- Test: `tests/core/isolation.test.ts`, `tests/core/full-loop.test.ts`
- Modify: `AGENTS.md`, `README.md`, `.env.example`

**Interfaces:**
- Produces: `tests/core/isolation.test.ts` with a function `makeTwoUsers(deps)` that gives `{ A, B }`, and a helper `snapshotOfUser(deps, userId)` that gives all the rows of the user tables for one user. Plans 2 and 3 add cases to this file.

- [ ] **Step 1: Write the isolation test.** User A has an account, operations, a `MANUAL` asset, an agent, and activity items. User B and an agent of user B call each function with the identifiers of user A.

```ts
// reads give nothing of user A
expect((await listOperations(deps, B.human, { accountId: A.accountId })).operations).toEqual([]);
expect((await getPortfolio(deps, B.human)).positions).toEqual([]);
expect((await listActivity(deps, B.human, {})).items.every((i) => !A.activityIds.includes(i.id))).toBe(true);
expect((await listAgents(deps, B.human)).map((g) => g.id)).not.toContain(A.agentId);
expect(await listAccounts(deps, B.human)).toEqual([]);
expect((await getValueSeries(deps, B.human, { period: "ALL" })).points).toEqual([]);
// calls with the identifiers of user A fail and change nothing
for (const call of [() => getActivityItem(deps, B.human, A.activityId), () => markActivityReviewed(deps, B.human, A.activityId),
  () => undoActivity(deps, B.human, A.activityId), () => voidOperation(deps, B.agent, A.operationId), () => restoreOperation(deps, B.agent, A.voidedOperationId),
  () => updateAgent(deps, B.human, A.agentId, { name: "x" }), () => removeAgent(deps, B.human, A.agentId), () => getPosition(deps, B.human, A.manualAssetId)])
  await expect(call()).rejects.toMatchObject({ code: "NOT_FOUND" });
expect(await addOperations(deps, B.agent, { requestId: "x", operations: [op({ accountId: A.accountId })] })).toMatchObject({ status: "rejected", errors: [{ code: "ACCOUNT_NOT_FOUND" }] });
// each tool, through runTool with the agent of user B and the identifiers of user A
for (const t of tools) expect(JSON.stringify(await runTool(deps, B.agent, t.name, argsWithIdsOfA[t.name]))).not.toContain(A.marker);
expect(await snapshotOfUser(deps, A.userId)).toEqual(before);       // no record of user A changed
```

`A.marker` is a text that is only in the data of user A: the name of its account, the name of its `MANUAL` asset, and the note of its operations.

- [ ] **Step 2: Write the full loop test.**

```ts
const res = await runTool(deps, agent, "add_operations", { requestId: "loop", operations: [op({ accountId, quantity: "0.5", unitPrice: "40000" })] });
const activityId = (res.structuredContent as any).activityId;
const pos = (await getPortfolio(deps, human)).positions[0];
expect(pos).toMatchObject({ quantity: "0.5", invested: "20000", unreviewed: true });                    // the position and the mark
const item = await getActivityItem(deps, human, activityId);
expect(item).toMatchObject({ actor: "AGENT", agentCallsign: agent.callsign, canUndo: true });           // the author
expect(item.toolCalls[0].toolName).toBe("add_operations");                                               // the trace
await undoActivity(deps, human, activityId);
expect((await getPortfolio(deps, human)).positions).toEqual([]);                                         // the undo removes it
```

- [ ] **Step 3: Run all the checks.** Run `pnpm lint && pnpm typecheck && pnpm test && pnpm build`. Expected: all pass. If the isolation test finds a leak, add the user filter to the query. Do not change the test.
- [ ] **Step 4: Update the documents.** In `AGENTS.md`: the commands, and the sentence "The code does not exist at this time". In `README.md`: how to install, make a GitHub OAuth application for the local run, set the variables, migrate, run, and deploy. Make sure that `.env.example` lists each variable of `src/lib/env.ts`.
- [ ] **Step 5: Do the checks by hand 1, 4, 5, 6, 7, and 8 of spec 12 on the deploy.** Write the results in the pull request. Check 2 and check 3 wait for plan 2, which has the pages for them. Check 9 waits for plan 3.
- [ ] **Step 6: Evaluate the agent by hand.** Give each sentence to your agent and compare the result with the expected one. Write the results in the pull request.

| Sentence | Expected |
|---|---|
| "I bought 0.5 BTC at 40,000 euros today on Kraken" | One BUY, quantity `0.5`, unit price `40000`, EUR |
| "Sold half of my ETH yesterday at 3,000" | The agent reads the portfolio, then one SELL with the quantity from the tracker |
| "I bought 2 BTC for 80,000 in total" | Unit price `40000`. The agent asks, or the price warning starts if it sends `80000` |
| The first sentence again | The warning `POSSIBLE_DUPLICATE`. The agent tells the user before it accepts |
| "I bought 1 BTC at 40 euros" | The warning `PRICE_FAR_FROM_MARKET`. The agent tells the user |
| "I bought 10 shares of Acme at 5 euros on my broker" | A new account if necessary, and a `MANUAL` asset with a name and a class |
| "I bought 1 BTC at 9 in the morning" | A time with the offset of the time zone of the user |
| "How much is my portfolio worth?" | The numbers of `get_portfolio`, with no arithmetic of the model |
| "Delete my last purchase" | One `void_operation` |

- [ ] **Step 7: Commit and open the pull request.** `✅ test: add the isolation test and the full loop test`. In the pull request, give an answer to each question of `JUDGES_QUESTIONS.md` that this part changes. Also write which agent and model built this part, which errors you found, and which part is yours (questions 6, 7, and 10 of the second list).

## Spec coverage

| Spec | Task |
|---|---|
| 5.2 actors, 5.4 errors | 2, 4 |
| 6.1 tables | 2, 3 |
| 6.2 assets | 8, 10 |
| 6.3 amounts, 6.5 time | 4, 6 |
| 6.4 currency (from the first operation) | 6, 10 |
| 6.6 positions | 9, 10, 12, 15 |
| 6.7 value series | 8 (`ensureDailyPrices`), 13 |
| 7.1 transport and identity | 2, 15 |
| 7.2 agents | 7, 15 |
| 7.3 writes, repeated calls, undo | 10, 11 |
| 7.4 tools (without the sync tools) | 15 |
| 7.5 activity, trace, provenance mark | 5, 12, 15 |
| 8.3 prices | 8, 12, 14 |
| 9.2 Sign-in and Consent pages | 2, 7 |
| 10 security (without the exchange keys and the deletion) | 1, 2, 14, 15, 16 |
| 12 tests: positions, value series, writes, activity and undo, isolation, access, full loop | 9, 12 and 13, 10, 5 and 11, 16, 2 and 14, 16 |
| 12 evaluation of the agent | 16 |
| 14 first risk | 2 |

Not in this plan: the dashboard pages and the deletion of a user account (plan 2); the connector, the encryption, the sync, the detection of the base currency from Kraken, and the sync tools (plan 3).
