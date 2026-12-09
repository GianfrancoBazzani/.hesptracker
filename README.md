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

## Try it

> **Live app:** https://hesptracker.204-168-128-106.sslip.io
>
> **MCP server for your agent:** `https://hesptracker.204-168-128-106.sslip.io/api/mcp`

Sign in with GitHub. Only the GitHub accounts in the allowlist of the deploy can create an account.

### Connect your agent

.hespTracker works with different agents. It is a standard remote MCP server, with HTTP and OAuth: an MCP client that follows the MCP authorization spec can connect to it. We use these two:

| Agent | How to connect |
| --- | --- |
| Claude Code | Run `claude mcp add --transport http hesptracker https://hesptracker.204-168-128-106.sslip.io/api/mcp`. Then run `/mcp`, select `hesptracker`, and sign in with GitHub. |
| Claude | Open Settings, then Connectors, then Add custom connector, and paste the MCP URL. |

You sign in with GitHub and select `Allow` on the Consent page. The agent never sees your password or your exchange key.

You can connect more than one agent at the same time. Each one is a separate agent in the tracker:

- It gets its own callsign: 3 or 4 letters made from its name. The dashboard shows the callsign as the author of each change that the agent makes.
- It has its own limit of 60 tool calls each minute.
- You can remove one agent on the Agents page. The others keep working.

Then speak to your agent, for example: *"I bought 0.5 BTC at 40,000 euros today on Kraken"*, or *"How much is my portfolio worth?"*

## Architecture

```mermaid
flowchart LR
    subgraph People["Who uses it"]
        AG["AI agents<br/>Claude Code, Claude,<br/>any MCP client"]
        HU["You, in the browser"]
    end

    subgraph App["One Next.js app, in one Docker container"]
        AUTH["Better Auth<br/>GitHub sign-in,<br/>OAuth for the agents"]
        MCP["MCP server<br/>/api/mcp, 10 tools"]
        UI["Dashboard<br/>Overview, Holdings, Activity,<br/>Agents, Settings"]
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

    classDef agent fill:#ede9fe,stroke:#7c3aed,color:#1f1f1f
    classDef core fill:#dbeafe,stroke:#2563eb,stroke-width:3px,color:#1f1f1f
    classDef outside fill:#f3f4f6,stroke:#6b7280,color:#1f1f1f
    class AG,HU agent
    class CORE core
    class KPUB,KPRIV outside
```

How to read it:

- **Three ways in, one set of rules.** Your agent (an OAuth token), you in the browser (a session cookie), and the daily jobs of the server all call the same core. The core holds all the rules. The other parts hold none.
- **The model interprets, the code computes.** The model is in your agent: it turns your sentence into the fields of a tool call. The core checks each field, writes the change with its author, and calculates each number that you see.
- **Stored and calculated.** The database stores the operations, the activity record, and the prices. The positions, the totals, and the value series are calculated on each request.
- **Kraken, read-only.** The tracker reads prices and your closed orders. It never places an order.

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
