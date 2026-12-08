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

The core, the auth, and the database come in part 1 of the build. Until part 1 is merged, the dashboard runs on stubs, and each page goes to the Sign-in page.

```sh
pnpm install
pnpm dev            # http://localhost:3000
pnpm test           # Vitest
pnpm check:style    # the search checks of STYLE.md section 16.7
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
| `/settings` | Connect an agent, the preferences, log out, and delete the user account |

### Connect an agent

The Settings page shows the URL of the MCP server: `<your deploy>/api/mcp`.

- Claude Code: `claude mcp add --transport http hesptracker <url>`, then log in with GitHub when the agent asks.
- Claude: open Settings, then Connectors, then Add custom connector, and paste the URL.

## Team

- Francisco Rodriguez-Carretero Roldan ([@Flamyon](https://github.com/Flamyon))
- Gabriel Borrego Roldán ([@Gabriel31921](https://github.com/Gabriel31921))
- Pablo Valdés ([@pvalbla](https://github.com/pvalbla))
- Gianfranco Bazzani ([@GianfrancoBazzani](https://github.com/GianfrancoBazzani))

## License

_TODO: Choose a license._
