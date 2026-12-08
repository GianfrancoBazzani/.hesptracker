# Instructions for agents

Rules for each AI agent, and each person, that works in this repository.

## Read first

| File | What it defines | When to read it |
| --- | --- | --- |
| `docs/superpowers/specs/2026-12-08-hesptracker-core-design.md` (the spec) | The pages, the data, the agents, the MCP tools, the sync, the security, and the tests | Before you write or change code |
| `STYLE.md` | The look of the dashboard: the tokens, the components, and the rules | Before you write or change UI code |
| `JUDGES_QUESTIONS.md` | The questions that the judges ask each team member | Before you finish a change |

If the files disagree:

- If this file and the spec disagree, the spec is correct. Correct this file in the same pull request.
- If the spec and `STYLE.md` disagree about the look, `STYLE.md` is correct.

Each decision in the spec has a label:

- **[Decided]** The owner of the product made this decision. Do not change it. If you think that it is wrong, stop and ask.
- **[Proposal]** The author of the spec made this decision. You can propose a change. Change the spec in the same pull request as the code.

## Project

Hespérides hackathon, Team 7. **.hespTracker** is an agentic-first portfolio tracker.

- MCP is the primary interface. The user speaks to an AI agent. The agent reads and writes the portfolio data through MCP tools.
- A sync with the exchanges brings in the trades with no work from the user. Kraken is the exchange of the first version.
- A dashboard shows the result and the author of each change. The human can undo a change.

The build has three parts, in this sequence: the core and the MCP server, the dashboard, the sync (spec, section 14). Each part has its own implementation plan.

## Scope of the first version

Do not build a non-goal of the spec (section 2), or a pattern of `STYLE.md` that the first version does not build (spec, section 9.4). The most important are:

- No form in the dashboard to enter an operation.
- No agent modes, no pause of the agents, and no approval step.
- No model call on the server. Thus there is no `Ask an agent` function.
- No operation types other than BUY and SELL.
- No more than one currency for each user.
- No exchange other than Kraken.
- No target weights, no drift, and no rebalancer.

The product fails, even if it operates, if one of these anti-goals occurs:

- An agent changes the portfolio and the change does not show its author, or the human cannot undo it.
- One user can read or change the data of a different user.
- An exchange key goes through the conversation, appears in a tool result, or appears in a log.
- A number that the user sees comes from the model and not from the code.
- The team cannot explain a part of the code to the judges.

## Architecture rules

1. **Code computes, the model interprets.** Each number that the user sees comes from a deterministic function. A model never calculates, estimates, or recalls one.
2. **The server makes no model call.** The server holds no key of a model provider. The model is in the agent of the user.
3. **The core holds all the rules.** The core must run and be tested without an agent. It does not import the web framework or the MCP SDK. It does not read a cookie.
4. **The other layers are thin.** The MCP layer, the pages, and the job routes hold no rules and do not query the database directly. Each MCP tool calls one core function.
5. **MCP is the only door for an agent.** An agent reads and changes the portfolio only through the MCP tools.
6. **One write path.** The agents, the human, and the sync change the portfolio through the same core functions. The spec lists the exceptions for the sync (section 8.2).
7. **The actor comes from the entry point.** The session cookie, the OAuth token, or the sync run gives the actor. No tool has a user id or an agent id as an input.
8. **Each query on a user table filters on the user id.**
9. **Each change adds one activity item with its author.** An activity item is not deleted. An undo is a new item.
10. **An agent writes with one tool call.** The OAuth consent is the authorization. Do not add a second authorization layer.
11. **Store the prices, calculate the rest.** Do not store positions, totals, or the value series. Calculate them on each request from the operations and the stored prices.
12. **No trades.** The tracker places no order. An exchange key is read-only.

## Structure of the source

The code does not exist at this time. Part 1 of the build creates this structure:

```
src/
  core/         rules; no import from the web framework or from the MCP SDK
  db/           Drizzle schema, client, migrations
  connectors/   exchange connector interface, Kraken implementation
  providers/    price provider interface, Kraken implementation
  mcp/          tool declarations; one core call for each tool
  app/          Next.js routes: pages, api/auth, api/mcp, api/jobs; globals.css
  components/   UI components of STYLE.md
  lib/          Better Auth configuration, environment validation
```

- `core/` does not import from `app/`, from `components/`, from `mcp/`, or from the web framework. A lint rule makes sure of this.
- Only `db/` imports Drizzle.

## Commands

Use Node.js 22 (`.nvmrc`) and pnpm (the version of the field `packageManager` of `package.json`, through `corepack enable`).

| Command | What it does |
| --- | --- |
| `pnpm install` | Install the dependencies. CI uses `pnpm install --frozen-lockfile`. |
| `pnpm dev` | Run the application on `http://localhost:3000`. It needs a `.env.local` (copy `.env.example`). |
| `pnpm build` | Build the application. It needs the variables of `.env.example`. |
| `pnpm test` | Run all the tests. |
| `pnpm test tests/lib/env.test.ts` | Run one test file. |
| `pnpm lint` | Run ESLint, with the boundary rule of the core. |
| `pnpm typecheck` | Run the type check (`tsc --noEmit`). |
| `pnpm db:generate` | Write a new migration in `src/db/migrations/` from the Drizzle schema (`drizzle-kit generate`). Commit the migration. |
| `pnpm db:migrate` | Apply the migrations of `src/db/migrations/` to `DATABASE_URL`, then the seed (`tsx src/db/migrate.ts`). The seed adds the platform Kraken if it is absent. It reads `.env.local` if it exists. |

Before each commit, run `pnpm lint`, `pnpm typecheck`, and `pnpm test`. CI also runs `pnpm build` with test values of the variables (`.github/workflows/ci.yml`).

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
| Deploy | Vercel |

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
- Do not use an icon set, an emoji, or a component library that brings its own styles.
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
- Errors must be visible. Each error of the core has a stable code and a message.
- Each pull request runs the lint, the type check, the checks of `STYLE.md` section 16.7, and all the tests.

## Secrets and security

- Do not commit keys, tokens, `.env` files, or real portfolio data. This repository is public.
- Secrets come from environment variables. The application validates them at the start. A `.env.example` file lists them.
- Do not write a secret, a token, or an exchange key to a log.
- An exchange key goes in through the settings page only. It is encrypted before the write. No tool, page, log, or trace gives it back.
- The public routes are only the sign-in page, the auth routes, and the OAuth metadata routes. A job route needs its secret.

## Skills

The skills of this repository are in `.agents/skills/`. `.claude/skills/` holds links to them. They come from `obra/superpowers`, and `skills-lock.json` records the commit of each skill. Do not edit the skill files by hand.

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
