# Instructions for agents

Rules for any AI agent (and person) working in this repository.

- Read `STYLE.md` before you write or change UI code.

## Project

Hespérides hackathon, Team 7. A small portfolio tracker for an individual investor, answering: _has my portfolio drifted from my target, and what should I move?_

An agent uses the tracker through our own MCP server. The protocol must run inside the product, when someone uses it.

## Architecture rules

1. **Code computes, the model interprets.** Every figure comes from a deterministic function. A model never calculates, estimates or recalls one.
2. **The core has no AI.** No LLM calls in the core; it must run and be tested without any agent.
3. **MCP is the only door.** The agent reads and changes the portfolio only through MCP tools.
4. **Calculate live.** Do not precompute or hardcode the answers the user sees.
5. **No trades.** The product recommends; the user decides.

## Financial data

- Every figure shown to the user carries its source and date.
- State the currency, and never add amounts in different currencies without converting them.
- If data is missing or stale, say so. Never fill the gap with a made-up value.
- Sample data must be labelled as sample data.

## Code

- Prefer the simplest solution that works. Less is more.
- Calculations need tests with expected values worked out independently of the code.
- Errors must be visible, not silently swallowed.
- Add a dependency only if it is needed, and say why in the pull request.

## Secrets and security

- Never commit keys, tokens, `.env` files or real portfolio data. This repository is public.
- Secrets come from environment variables.
- Never log API keys. Exchange keys, if used, must be read-only.

## Git workflow

- Never commit directly to `main`; open a pull request.
- Branch names: `<type>/<short-description>-<name>`, for example `feature/mcp-server-gabriel`.
- Commit messages follow `<emoji> <type>: <what changes>`, for example `✨ feat: add allocation drift calculation`.
- Keep pull requests small and about one thing.
- Do not rewrite or delete other people's work.

## Before you start

- Say what you are going to change and what you will not touch.
- If a requirement is unclear, ask before writing code.

## Before you finish

- Run the tests and report the real result.
- Update the docs if behaviour or commands changed.
- Explain the change so your human can defend it: see `JUDGES_QUESTIONS.md`.
