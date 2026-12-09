# .hesptracker

<p align="center">
  <img src="docs/banner.svg" alt=".HESPTRACKER — Agentic-first portfolio tracker" width="100%" />
</p>

Project for the Hespérides hackathon AI workshop (taller).

## Overview

**.hespTracker** is an agentic-first portfolio tracker.

### The problem

Keeping a portfolio tracker up to date is tedious. If every update takes more than a couple of clicks, the friction adds up and people stop logging their operations. The problem gets worse when you use several exchanges and brokers: operations are scattered across platforms, and it becomes hard to keep track of all of them in one place.

### The solution

.hespTracker removes that friction by making [MCP](https://modelcontextprotocol.io) the native way to interact with the portfolio. Instead of filling in forms, you talk to an AI agent, and the agent reads and writes your portfolio data for you through conversation.

Two more parts complete the product:

- A sync with the exchanges brings in your trades with no work from you. Kraken is the exchange of the first version: you connect a read-only key once, and a daily job, the `Sync now` button, or your agent starts a sync. Large histories can span several runs. Kraken returns newer pages first, and the next run resumes where the previous one stopped.
- A dashboard shows the portfolio and the author of each change: you, an agent, or the sync. You can undo a change to your operations; the undo is a new item in the record.

The server makes no model call. The model is in your own agent.

## Try it

**Live app:** https://hesptracker.204-168-128-106.sslip.io · **MCP server:** `https://hesptracker.204-168-128-106.sslip.io/api/mcp`

Connect one or more agents. Each one gets its own callsign, so the dashboard shows who changed what:

- **Claude Code:** `claude mcp add --transport http hesptracker https://hesptracker.204-168-128-106.sslip.io/api/mcp`, then `/mcp` and sign in with GitHub.
- **Claude:** Settings → Connectors → Add custom connector → paste the MCP URL.

### Skills for your agent

The folder [`skills/`](skills/) holds skills for the agent that you connect. A skill is a file of instructions: it uses the MCP tools of the tracker, and it adds no code to the server.

| Skill | Ask your agent |
| --- | --- |
| [`hesptracker-daily-research`](skills/hesptracker-daily-research/SKILL.md) | "Give me my daily research": the news of the last 48 hours about the assets that you hold, each with its source and date. The numbers come from the tracker; the briefing gives no advice to buy or sell. |
| [`hesptracker-news-recommendations`](skills/hesptracker-news-recommendations/SKILL.md) | "What should I change in my portfolio, given today's news?": for each asset, reduce, increase, keep, or watch, with the news behind it and its source. The weights come from the tracker; there is no amount to buy or sell, and the tracker places no order. The recommendations come from your agent, not from a professional adviser. |
| [`hesptracker-portfolio-design`](skills/hesptracker-portfolio-design/SKILL.md) | "Design a new portfolio for me": your agent asks about your goal, your risk, your platforms, and your constraints, gives 2 or 3 options of target weights, and writes the option that you select in a markdown file. Each asset is one that the tracker finds; the current weights come from the tracker. The target weights are a proposal of your agent, and there is no amount to buy or sell. |
| [`hesptracker-portfolio-audit`](skills/hesptracker-portfolio-audit/SKILL.md) | "Audit my portfolio against my strategy": your agent compares the weights of the tracker with the targets of your strategy file, reads the news, the macro situation, and the changes in your situation, and writes an audit file. It gives the operations to buy and sell, with the amount and the units that the script of the skill computes (`node rebalance.mjs`) from the numbers of the tracker, and proposes changes of the strategy. A new version of the strategy needs your acceptance. The tracker places no order. |

To install a skill in Claude Code, copy its folder to `~/.claude/skills/`. The server makes no model call, thus it cannot send a briefing by itself: to get one each day, schedule it in your agent.

## Architecture

```mermaid
flowchart LR
    subgraph People["Who uses it"]
        AG["AI agents<br/>Claude Code, Claude,<br/>other MCP clients"]
        HU["You, in the browser"]
    end

    subgraph App["One Next.js app, in one Docker container"]
        AUTH["Better Auth<br/>GitHub sign-in,<br/>OAuth for the agents"]
        MCP["MCP server<br/>/api/mcp, 11 tools"]
        UI["Dashboard<br/>Overview, Allocation, Holdings,<br/>Activity, Agents, Settings"]
        JOBS["Daily jobs<br/>03:00 UTC prices<br/>04:00 UTC Kraken sync"]
        CORE["Core: all the rules<br/>checks, average cost, positions,<br/>activity record, undo"]
        DB[("SQLite<br/>operations, activity,<br/>prices")]
    end

    subgraph Kraken["Kraken"]
        KPUB["Public API<br/>prices"]
        KPRIV["Private API<br/>your trades,<br/>read-only key"]
    end

    AG -- "MCP over HTTP,<br/>OAuth token" --> MCP
    HU -- "session cookie" --> UI
    AG -. "sign-in and consent" .-> AUTH
    HU -. "GitHub sign-in" .-> AUTH
    MCP --> CORE
    UI --> CORE
    JOBS --> CORE
    CORE --> DB
    CORE -- "prices" --> KPUB
    CORE -- "closed orders" --> KPRIV
    DB ~~~ KPUB
    DB ~~~ KPRIV

    classDef agent fill:#ede9fe,stroke:#7c3aed,color:#1f1f1f
    classDef core fill:#dbeafe,stroke:#2563eb,stroke-width:3px,color:#1f1f1f
    classDef outside fill:#f3f4f6,stroke:#6b7280,color:#1f1f1f
    class AG,HU agent
    class CORE core
    class KPUB,KPRIV outside
```

The agents, the dashboard, and the daily jobs call the same core, which holds all the rules. The model only interprets; the code calculates every number.

## Tech stack

| Technology | Where it is used |
| --- | --- |
| [TypeScript](https://www.typescriptlang.org) | All the code: the core, the MCP server, the dashboard, the sync, and the tests. |
| [Next.js](https://nextjs.org) 16 (App Router) and [React](https://react.dev) 19 | The one application (`src/app/`): the pages of the dashboard, the Sign-in and Consent pages, and the routes of the auth and of MCP. |
| [Tailwind CSS](https://tailwindcss.com) 4 | The styles of the dashboard (`src/app/globals.css`, `src/components/`), with the tokens of `STYLE.md`. |
| [Better Auth](https://www.better-auth.com), with GitHub as the auth provider | The sign-in of the human (`src/lib/auth.ts`). You sign in with your GitHub account, and only a GitHub login of `GITHUB_ALLOWLIST` can register. |
| The MCP plugin of Better Auth (`@better-auth/mcp`) | The OAuth server for the agents: the Consent page and the access token of the MCP route. Thus an agent never sees your password or your session. |
| The [MCP](https://modelcontextprotocol.io) TypeScript SDK | The MCP server on the route `/api/mcp` (`src/mcp/`): the tools that an agent calls to read and write the portfolio. |
| SQLite through [libSQL](https://github.com/tursodatabase/libsql) | The database: a local file in development and in Docker, or a hosted [Turso](https://turso.tech) database. |
| [Drizzle](https://orm.drizzle.team) | The queries and the migrations of the database (`src/db/`). |
| [Zod](https://zod.dev) | The validation of the inputs of the MCP tools (`src/mcp/tools/`) and of the environment variables (`src/lib/env.ts`). |
| [CCXT](https://github.com/ccxt/ccxt) | The connection to Kraken: the public prices (`src/providers/`), and your closed orders with a read-only key (`src/connectors/`). |
| [decimal.js](https://github.com/MikeMcl/decimal.js) | The exact arithmetic of the amounts in the core (`src/core/decimal.ts`). |
| [Vitest](https://vitest.dev) and GitHub Actions | The tests (`tests/`), and the checks of each pull request (`.github/workflows/ci.yml`). |
| [Docker](https://www.docker.com) | The deploy: one container runs the application and its scheduler of the daily jobs (`Dockerfile`). |

## Reference apps

- [rotki](https://github.com/rotki/rotki): open-source, self-hosted portfolio tracking, analytics, accounting and tax reporting tool that protects user privacy.
- [Ghostfolio](https://github.com/ghostfolio/ghostfolio): open-source wealth management software to track stocks, ETFs and cryptocurrencies.

## Getting started

You need only [Docker](https://docs.docker.com/get-started/get-docker/) and a GitHub account.

1. Make a GitHub OAuth app (GitHub > Settings > Developer settings > OAuth Apps). Homepage URL: `http://localhost:3000`. Authorization callback URL: `http://localhost:3000/api/auth/callback/github`.
2. Copy `.env.example` to `.env.local`, and fill in each value. Each comment of the file says what the value is and how to make it. Put your GitHub login in `GITHUB_ALLOWLIST`: with an empty list, no user can register. Do not put quotation marks around a value: Docker keeps them as a part of the value. Never commit `.env.local`.
3. Build the image:

   ```sh
   docker build -t hesptracker .
   ```

4. Run the application, then open `http://localhost:3000`:

   ```sh
   docker run --env-file .env.local -e DATABASE_URL=file:/data/hesptracker.db -v hesptracker-data:/data -p 3000:3000 hesptracker
   ```

## Team

- Francisco Rodriguez-Carretero Roldan ([@Flamyon](https://github.com/Flamyon))
- Gabriel Borrego Roldán ([@Gabriel31921](https://github.com/Gabriel31921))
- Pablo Valdés ([@pvalbla](https://github.com/pvalbla))
- Gianfranco Bazzani ([@GianfrancoBazzani](https://github.com/GianfrancoBazzani))

## License

[MIT](LICENSE).
