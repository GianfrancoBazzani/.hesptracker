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
2. Copy `.env.example` to `.env.local`, and fill in each value. Each comment of the file says what the value is and how to make it. Never commit `.env.local`.
3. Run the application: `pnpm dev`, then open `http://localhost:3000`.

The server code checks the variables when it loads (`src/lib/env.ts`). If one is absent or invalid, it stops and names the variable, but never shows its value.

### Checks

Run these before each pull request. CI runs them on each pull request.

```bash
pnpm lint        # ESLint, with the boundary rule of the core
pnpm typecheck   # tsc --noEmit
pnpm test        # all the tests (Vitest)
pnpm build       # the production build; it needs the variables of .env.example
```

## Team

- Francisco Rodriguez-Carretero Roldan ([@Flamyon](https://github.com/Flamyon))
- Gabriel Borrego Roldán ([@Gabriel31921](https://github.com/Gabriel31921))
- Pablo Valdés ([@pvalbla](https://github.com/pvalbla))
- Gianfranco Bazzani ([@GianfrancoBazzani](https://github.com/GianfrancoBazzani))

## License

_TODO: Choose a license._
