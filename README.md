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

What the container does:

- At each start, it makes or updates the tables of the database, then it runs the application. The image holds no secret: the container reads `.env.local` at its start.
- The database is a SQLite file in the Docker volume `hesptracker-data`. The data stays when you remove the container. The option `-e DATABASE_URL=...` puts the file in the volume, and takes precedence over the value of `.env.local`. For a Turso database, remove this option.
- If a variable is absent or invalid, the pages give an error. The log of the container (`docker logs`) names the variable, but never shows its value.
- The container has no scheduler for the daily jobs. A read of the portfolio updates the prices that are not current, and the `Sync now` button or your agent starts a sync.

To develop without Docker, use the commands of [AGENTS.md](AGENTS.md).

## Team

- Francisco Rodriguez-Carretero Roldan ([@Flamyon](https://github.com/Flamyon))
- Gabriel Borrego Roldán ([@Gabriel31921](https://github.com/Gabriel31921))
- Pablo Valdés ([@pvalbla](https://github.com/pvalbla))
- Gianfranco Bazzani ([@GianfrancoBazzani](https://github.com/GianfrancoBazzani))

## License

_TODO: Choose a license._
