# Instructions for agents

Rules for each AI agent, and each person, that works in this repository.

## Read first

| File | What it defines | When to read it |
| --- | --- | --- |
| This file | Current product scope, architecture, development rules, and commands | Before you write or change code |
| [Archived core design](https://github.com/GianfrancoBazzani/.hesptracker/blob/25e93b74b4d60a1920cc3e01a79bfff00dd256c6/docs/superpowers/specs/2026-12-08-hesptracker-core-design.md) (the historical spec) | The original product decisions and the numbered sections referenced here and in the code | Before changing a behavior described in the design |
| `STYLE.md` | The look of the dashboard: the tokens, the components, and the rules | Before you write or change UI code |
| `JUDGES_QUESTIONS.md` | The questions that the judges ask each team member | Before you finish a change |

If the files disagree:

- Use this file and `README.md` for the current stack, deployment, and commands. The historical spec records the original design and predates later changes.
- Use `STYLE.md` for the current UI.

Each decision in the spec has a label:

- **[Decided]** The owner of the product made this decision. Do not change it. If you think that it is wrong, stop and ask.
- **[Proposal]** The author of the spec proposed this decision. You can propose a change. Document the accepted change in the current repository docs in the same pull request as the code.

## Project

Hespérides hackathon, Team 7. **.hespTracker** is an agentic-first portfolio tracker.

- MCP is the primary interface. The user speaks to an AI agent. The agent reads and writes the portfolio data through MCP tools.
- A sync with the exchanges brings in the trades with no work from the user. Kraken is the exchange of the first version.
- A dashboard shows the result and the author of each change. The human can undo a change.

The build has three parts: the core and the MCP server, the dashboard, and the sync (historical spec, section 14).

## Scope of the first version

Do not build a non-goal of the spec (section 2), or a pattern of `STYLE.md` that the first version does not build (spec, section 9.4). The most important are:

- No form in the dashboard to enter an operation.
- No agent modes, no pause of the agents, and no approval step.
- No model call on the server. Thus there is no `Ask an agent` function.
- No operation types other than BUY and SELL.
- No more than one currency for each user.
- No exchange other than Kraken.
- No target weights, no drift, and no rebalancer in the server. The skill `hesptracker-news-recommendations` lets the agent of the user recommend a direction for each asset from the news, with no amount, and the skill `hesptracker-portfolio-design` lets it propose target weights for a new strategy, with that label and no amount, and the skill `hesptracker-portfolio-audit` gives the rebalancing operations of a strategy, with amounts that its script computes (see Skills).

The product fails, even if it operates, if one of these anti-goals occurs:

- An agent changes the portfolio and the change does not show its author, or the human cannot undo it.
- One user can read or change the data of a different user.
- An exchange key goes through the conversation, appears in a tool result, or appears in a log.
- A number that the user sees comes from the model and not from the code.
- The team cannot explain a part of the code to the judges.

## Architecture rules

1. **Code computes, the model interprets.** Each number that the user sees comes from a deterministic function. A model never calculates, estimates, or recalls one. A script of a skill in `skills/` is such a function: the agent runs it and copies its result.
2. **The server makes no model call.** The server holds no key of a model provider. The model is in the agent of the user.
3. **The core holds all the rules.** The core must run and be tested without an agent. It does not import the web framework or the MCP SDK. It does not read a cookie.
4. **The other layers are thin.** The MCP layer, the pages, and the scheduler hold no rules and do not query the database directly. Each MCP tool calls one core function.
5. **MCP is the only door for an agent.** An agent reads and changes the portfolio only through the MCP tools.
6. **One write path.** The agents, the human, and the sync change the portfolio through the same core functions. The spec lists the exceptions for the sync (section 8.2).
7. **The actor comes from the entry point.** The session cookie, the OAuth token, or the sync run gives the actor. No tool has a user id or an agent id as an input.
8. **Each query on a user table filters on the user id.**
9. **Each change adds one activity item with its author.** An activity item is not deleted. An undo is a new item.
10. **An agent writes with one tool call.** The OAuth consent is the authorization. Do not add a second authorization layer.
11. **Store the prices, calculate the rest.** Do not store positions, totals, or the value series. Calculate them on each request from the operations and the stored prices.
12. **No trades.** The tracker places no order. An exchange key is read-only.

## Structure of the source

The core, dashboard, and sync are implemented. The historical spec's section 12 records the manual deployment checks.

```
src/
  core/            rules: actor, errors, limits, decimal, time, deps, activity, trace, settings, accounts, assets, prices (the price update), agents, callsign, rate-limit (the MCP rate limit), positions (pure), portfolio (the portfolio and position reads), series (the value series), allocation (the allocation by asset class, asset, account, and platform; computeAllocation is pure), asset-detail (the detail of one asset for the asset dialog: the price and the average cost of each day of a period, and the part of each account; computeAssetPriceSeries is pure), context (get_context), page (the limit and the cursor of a list), secrets (the encryption of an exchange key, scrub), connections (add, remove, and list the exchange connections; the detection of the base currency), sync (the sync run: the lock, the pages, the cursor, the counts), sync-deps (SyncDeps: the exchange connector and the key ring), sync-limits (the limits of the sync); index.ts gives the public names
  core/operations/ validate.ts (the checks of a write), write.ts (addOperations, writeOperations, with the branch of the sync), read.ts (listOperations, the operation view), void.ts (void and restore), undo.ts (undoActivity), adopt.ts (the adoption of an operation of an agent by the sync)
  db/              client.ts (the Db, the queue, inTransaction), schema.ts, auth-schema.ts (generated by the Better Auth CLI), migrate.ts (the migrations, then the seed), migrate-cli.ts (the command `pnpm db:migrate`), seed.ts, raw.ts (tests only)
  db/queries/      one file for each table (exchange-connection.ts for the exchange connections), and auth.ts for the tables of Better Auth; the core calls these functions
  db/migrations/   SQL that `pnpm db:generate` writes; do not edit it by hand
  providers/       price provider interface, Kraken implementation through CCXT, Yahoo Finance implementation for stocks/ETFs/funds, retry on a network error
  mcp/             server.ts (one MCP server for each request, with the instructions of instructions.ts), run-tool.ts (parse; count the rate limit and record the call in one transaction (R32); run; complete the record), tools/ (one file for each tool; each calls one core function)
  app/             Next.js routes: Sign-in and Consent pages, api/auth, api/mcp, the OAuth metadata routes, actions/exchanges.ts (the server actions of the exchange connections), actions/position.ts (the server action that reads the detail of one asset), globals.css, icon.svg (the favicon)
  lib/             env validation, Better Auth configuration (auth.ts) and its client for the pages (auth-client.ts), allowlist, the one Db of the application (db.ts), getDeps, getSyncDeps (sync-deps.ts: the Kraken connector and the key ring of `ENCRYPTION_KEYS`), logger, session, scheduler.ts (the timers of the daily jobs: the price job each day at 03:00 UTC and the sync job each day at 04:00 UTC, only while the server runs; a missed time is not done later)
  proxy.ts         sends a page request with no session cookie to the Sign-in page; it does not verify the session: a page with data of the user calls requireHumanActor()
  instrumentation.ts  the `register` function of Next.js: when the server starts, it loads instrumentation-node.ts on the Node.js runtime only
  instrumentation-node.ts  the start of the Node.js server: it stops the process if the environment is not valid, then it starts the scheduler of the daily jobs (`lib/scheduler.ts`)
  connectors/      exchange-connector.ts (the interface), kraken-connector.ts (the closed orders of Kraken through CCXT, read-only); a connector does not write to the database
  components/      the UI components of STYLE.md (plan 2); exchanges-block.tsx (the Exchanges block of the Settings page, plan 3); donut.tsx and allocation-block.tsx (the Allocation page); asset-detail-modal.tsx and asset-price-chart.tsx (the asset dialog: the one view of an asset, which the holdings table, the Allocation page, and the command palette open; there is no position page)
tests/
  setup.ts         sets a test value for each environment variable, before each test file
  helpers.ts       temporary database, fixed clock, fake price provider, test users, agents, accounts, and prices
  sync-helpers.ts  fake exchange connector, the test deps of the sync (makeSyncTestDeps), exchange orders, and connections
  fixtures/kraken/ recorded public responses of Kraken, and private responses with invented values only; no test calls Kraken
  fixtures/yahoo/  recorded public responses of Yahoo Finance; no test calls Yahoo Finance
  connectors/ core/ db/ lib/ mcp/ providers/ routes/ skills/   the tests, by layer (skills/: the scripts of the skills in `skills/`); core/isolation.test.ts (two users), core/full-loop.test.ts (the full loop of spec 12), and core/no-key-leak.test.ts (no exchange key in a result, a stored row, or a log)
scripts/
  record-kraken-public.ts   records the fixtures of Kraken again (public market data, no key)
  record-kraken-private.ts  records the raw private answers outside the repository, with a read-only key in the shell, and checks that no raw value is in a fixture
  record-yahoo-public.ts    records the fixtures of Yahoo Finance again (public market data, no key)
  record-eval-tools.ts      writes evals/mocks/hesptracker/_tools.json from the tools of src/mcp/tools/
.claude-plugin/plugin.json  makes the repository the plugin `hesptracker` (the skills of skills/ and the MCP server), for `claude plugin eval`
evals/             the evals of the skills (README.md): one directory for each case, and mocks/hesptracker/ (the answers of the MCP tools, sample data)
skills/
  hesptracker-daily-research/  SKILL.md: the daily news of the assets of the user, for the agent of the user (see Skills)
  hesptracker-news-recommendations/  SKILL.md: a recommendation for each asset from the news, with no amount, for the agent of the user (see Skills)
  hesptracker-portfolio-design/  SKILL.md: a portfolio strategy in a markdown file, from an interview and options of target weights, with no amount, for the agent of the user (see Skills)
  hesptracker-portfolio-audit/  SKILL.md: an audit of the portfolio against a strategy of hesptracker-portfolio-design, with the news and the situation of the user; rebalance.mjs: the amounts and the units of the rebalancing operations (decimal arithmetic, no dependency), for the agent of the user (see Skills)
```

- `core/` does not import from `app/`, from `components/`, from `mcp/`, or from the web framework. A lint rule makes sure of this.
- Only `db/` imports Drizzle.

## Database rules

- A transaction is always `inTransaction(db, fn)` of `src/db/client.ts`. Do not call `db.transaction`.
- All the operations of one `Db` run one at a time, through an in-process queue. Why: the calls of the SQLite client are synchronous, so two connections of one process to one file cannot wait for each other. Without the queue, a write during an open transaction fails at once with "database is locked".
- Inside a transaction, use the handle `tx` that it gives. A query on the outer `Db` inside a transaction fails at once with a clear error. It does not wait forever.
- A check that reads the stored state, and the write that depends on it, run in the same transaction (R31: the base currency, the held quantity, and the duplicate of a write of operations). A check outside the transaction sees a state that a parallel call can change before the write. Do not call a provider inside a transaction: it holds the queue.
- The application has one `Db` instance: `getDb()` of `src/lib/db.ts`. Better Auth and the core use it, so their writes share one queue. Do not make a second `Db` in the application. Only `getDb()`, the `pnpm db:migrate` command (`src/db/migrate-cli.ts`), and the tests call `createDb` directly.
- Each query function of `src/db/queries/` on a user table takes `userId` as an argument and filters on it. The global tables (`platform`, `price`, the `KRAKEN` and `YAHOO` assets) have no user. `getAssetById` has no user filter: use it only for an id that the core resolved, never for an id of a tool input. Two queries of a user table have no user filter: `listPricedOperationsOfAllUsers` of `src/db/queries/operation.ts`, which only `refreshPrices` (the price job) calls, and `listConnectionsOfAllUsers` of `src/db/queries/exchange-connection.ts`, which only `syncAllConnections` (the sync job) calls.
- In the tables of the tracker (`src/db/schema.ts`), a time is ISO 8601 UTC text (`2026-12-08T14:02:00.000Z`), a price day is `YYYY-MM-DD`, and an amount is decimal text. The tables of Better Auth store times as milliseconds.
- The foreign keys of the tracker tables have no `ON DELETE` action. A delete removes the child rows first, then the parent row.

## Commands

Use Node.js 22.18 or later (`.nvmrc` holds `22`, CI uses Node 22, and `engines.node` is `>=22.18`) and pnpm (the version of the field `packageManager` of `package.json`, through `corepack enable`).

| Command | What it does |
| --- | --- |
| `pnpm install` | Install the dependencies. CI uses `pnpm install --frozen-lockfile`. |
| `pnpm dev` | Run the application on `http://localhost:3000`. It needs a `.env.local` (copy `.env.example`). |
| `pnpm build` | Build the application. It needs the variables of `.env.example`. |
| `pnpm start` | Run the build of `pnpm build` on `http://localhost:3000`. It needs the same variables. |
| `pnpm test` | Run all the tests. |
| `pnpm test tests/lib/env.test.ts` | Run one test file. |
| `pnpm lint` | Run ESLint, with the boundary rule of the core. |
| `pnpm typecheck` | Run the type check (`tsc --noEmit`). |
| `pnpm check:style` | The search checks of `STYLE.md` section 16.7 on `src/app` and `src/components` |
| `pnpm db:generate` | Write a new migration in `src/db/migrations/` from the Drizzle schema (`drizzle-kit generate`). Commit the migration. |
| `pnpm db:migrate` | Apply the migrations of `src/db/migrations/` to `DATABASE_URL`, then the seed (`tsx src/db/migrate-cli.ts`). The seed adds the platform Kraken if it is absent. It reads `.env.local` if it exists. |
| `docker build -t hesptracker .` | Build the Docker image (`Dockerfile`): it installs the dependencies and runs `pnpm build` with test values of the variables. No secret goes in the image, and `.dockerignore` keeps each `.env` file and each local database out of it. |
| `claude plugin eval . --tag offline --no-publish` | Run the evals of the skills that need no tool other than the mocks of the MCP server. Each run is a model call and costs money. `evals/README.md` gives the cases and the commands of the tags `script` and `web`. |
| `pnpm tsx scripts/record-eval-tools.ts` | Write `evals/mocks/hesptracker/_tools.json` again after a change of a tool. |
| `docker run --env-file .env.local -e DATABASE_URL=file:/data/hesptracker.db -v hesptracker-data:/data -p 3000:3000 hesptracker` | Run the image on `http://localhost:3000`. The container applies the migrations and the seed at each start, then runs the build. The database is a SQLite file in the volume `/data`. The scheduler of the daily jobs runs in the server, thus in the container. |

Before each commit, run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm check:style`. CI also runs `pnpm build` with test values of the variables (`.github/workflows/ci.yml`).

When you add a command, write it in this section in the same pull request.

## Stack

| Layer | Selection |
| --- | --- |
| Language and application | TypeScript, Next.js 16 (App Router), React 19 |
| Styles | Tailwind CSS 4 with the tokens of `STYLE.md` |
| Authentication | Better Auth, GitHub provider, `@better-auth/mcp` plugin |
| MCP | Official TypeScript SDK, HTTP transport, route `/api/mcp` |
| Database | SQLite through libSQL, with Drizzle and its migrations |
| Validation | Zod |
| Exchange and prices | CCXT |
| Tests and CI | Vitest, GitHub Actions |
| Deploy | A Docker image (`Dockerfile`) |

- Do not copy code from Ghostfolio. Ghostfolio has the AGPL-3.0 license. We use its ideas only.
- Add a dependency only if it is necessary, and give the reason in the pull request.

## Amounts, currency, and time

- An amount is an exact decimal. The database, the tool inputs, and the tool results hold it as a decimal string.
- The core does the arithmetic with a decimal library. Do not use the number type of JavaScript for an amount.
- Only the `<Num>` component formats an amount for the screen. A page does no arithmetic.
- Each user has one base currency. An operation in a different currency is an error. Do not add amounts in different currencies.
- The cost method is the average cost.
- The database holds each time in UTC. A tool input gives a time with its offset.
- Each price carries its source and its time. If a price is absent or stale, show that. Do not fill the gap with an invented value.
- Sample data must have a label that says that it is sample data.

## UI code

`STYLE.md` is mandatory for all the UI code. Read it fully before you write UI code. These are the rules that an agent breaks most frequently:

- Use the semantic tokens of `src/app/globals.css`. Do not write a color value, a radius value, or a size value in a component.
- Do not use the default Tailwind classes for color, radius, shadow, and text size. They give no style in this project.
- Do not use the `dark:` variant. A component does not know the theme.
- Do not use an icon set, an emoji, or a component library that brings its own styles. The favicon (`src/app/icon.svg`) is the one emoji of the application (`STYLE.md` section 9).
- A page has a maximum of four blocks. A block shows a maximum of eight rows.
- If you need a new token or component, add it to `STYLE.md` first, with a value for the two themes.
- If you change `STYLE.md` or `globals.css`, change the other file in the same commit.
- Show a text that a model wrote as plain text. Do not interpret markdown or HTML in it.

## Tests

- All the tests are Vitest tests. There is no browser test and no property test.
- The tests call the core and the MCP tool functions with a test actor and a temporary SQLite database.
- No test calls Kraken. The connector and the provider use recorded responses.
- A test is in the set only if it protects an anti-goal, the arithmetic, or a rule that an agent or the sync can break with no visible error (spec, section 12).
- Work out the expected values of a calculation independently of the code.
- A new tool, or a new core function that takes an id, needs a case in `tests/core/isolation.test.ts`: user B calls it with the ids of user A. The test fails if a tool has no case. A new tool also needs its valid input in `tests/core/no-key-leak.test.ts`, and its name in the list of `tests/mcp/tools.test.ts`. `snapshotOfUser` finds each table with a user column by itself.
- Errors must be visible. Each error of the core has a stable code and a message.
- Each pull request runs the lint, the type check, the checks of `STYLE.md` section 16.7, and all the tests.

## Secrets and security

- Do not commit keys, tokens, `.env` files, or real portfolio data. This repository is public.
- Secrets come from environment variables. The application validates them at the start. A `.env.example` file lists them.
- Do not write a secret, a token, or an exchange key to a log.
- An exchange key goes in through the settings page only. It is encrypted before the write. No tool, page, log, or trace gives it back.
- The public routes are only the sign-in page, the auth routes, and the OAuth metadata routes. The static files (the files of `_next/static`, and the favicon `/icon.svg`) are public too: they hold no data of a user.

## Skills

The skills of this repository are in `.agents/skills/`. `.claude/skills/` holds links to them. They come from `obra/superpowers`, and `skills-lock.json` records the commit of each skill. Do not edit the skill files by hand.

The skills in `skills/` are for the agents of the users, not for the work on this repository: for example `hesptracker-daily-research` and `hesptracker-news-recommendations`. They add no code to the server, and they follow the rules of this file: an agent gives the numbers of the tracker and calculates none, the server gives no advice, and a recommendation of `hesptracker-news-recommendations` comes from the agent of the user, with its sources and no amount. The one number that a skill lets the model give is a target weight of `hesptracker-portfolio-design`: the owner accepted it, because it is a proposal of a design, not a fact of the portfolio. It always has the label "proposal of your agent", the user selects it, and the current weights still come from `get_allocation`. The amounts of `hesptracker-portfolio-audit` come from its script `rebalance.mjs`, not from the model: the agent runs it with the numbers of the tracker and the targets of the strategy, and `tests/skills/rebalance.test.ts` tests its arithmetic. The evals of `evals/` (`claude plugin eval`) check that an agent with a skill follows its rules, against mocks of the MCP server. A new version of a strategy needs the acceptance of the user. Write or change one with the skill `writing-skills`: a test without the skill first, then the skill.

Before you start a task, find out if a skill is applicable. If a skill is applicable, use it.

| Step | Skill | Result |
| --- | --- | --- |
| Design a new function or a change of behaviour | `brainstorming` | A spec in `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md` |
| Plan an approved spec | `writing-plans` | A plan in `docs/superpowers/plans/YYYY-MM-DD-<feature-name>.md` |
| Do the tasks of a plan | `subagent-driven-development` or `executing-plans` | The code |
| Write a function or a correction | `test-driven-development` | A test that fails first, then the code |
| Find the cause of a bug or of a test that fails | `systematic-debugging` | The cause, before a correction |
| Say that the work is complete | `verification-before-completion` | The real output of the commands |
| Review | `requesting-code-review`, `receiving-code-review` | — |
| Integrate the work | `finishing-a-development-branch` | A pull request |

The instructions of your human and the rules of this file are more important than a skill.

## Git workflow

- Never commit directly to `main`; open a pull request.
- Branch names: `<type>/<short-description>-<name>`, for example `feature/mcp-server-gabriel`.
- Commit messages follow `<emoji> <type>: <what changes>`, for example `✨ feat: add average cost calculation`.
- Keep pull requests small and about one thing.
- Do not rewrite or delete other people's work.

## Before you start

- Say what you are going to change and what you will not touch.
- If a requirement is unclear, ask before you write code.
- Prefer the simplest solution that works. Less is more.

## Before you finish

- Run the tests and report the real result.
- Update the docs if behaviour or commands changed.
- Explain the change so your human can defend it: see `JUDGES_QUESTIONS.md`.
