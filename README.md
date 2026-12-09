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

## Team

- Francisco Rodriguez-Carretero Roldan ([@Flamyon](https://github.com/Flamyon))
- Gabriel Borrego Roldán ([@Gabriel31921](https://github.com/Gabriel31921))
- Pablo Valdés ([@pvalbla](https://github.com/pvalbla))
- Gianfranco Bazzani ([@GianfrancoBazzani](https://github.com/GianfrancoBazzani))

## License

_TODO: Choose a license._
