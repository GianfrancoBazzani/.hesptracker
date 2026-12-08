# hackaton-hesperides-taller-ai

Project for the Hespérides hackathon AI workshop (taller), Team 7.

A small portfolio tracker that an AI agent can use only through our own MCP server.

> **Status:** design phase. This README describes what we are going to build; there is no runnable code yet.

## Overview

**Who it is for:** an individual investor with a target allocation.

**Decision it supports:** _has my portfolio drifted from my target, and what should I move?_

A dashboard alone only shows numbers. Here the user asks in natural language, the agent calls our tools, and answers with a concrete recommendation (for example, which asset class is overweight and how to rebalance it). The user makes the final decision: the product never places trades.

**Challenge track:** agent → tool. The portfolio calculations are exposed over [MCP](https://modelcontextprotocol.io/), so any MCP-capable agent can use them without us.

## How it works

Code computes, the model interprets. The core contains no LLM calls, and the MCP server is the agent's **only** way to read or change the portfolio.

```mermaid
flowchart LR
    U([User]) -- question --> A[Agent / LLM]
    A -- tool call --> M[MCP server]
    M --> C[Core: Python, no AI]
    C -- holdings --> P[(Portfolio data)]
    C -- prices and rates --> S[(Yahoo Finance / ECB)]
    C -- computed result --> M
    M -- result --> A
    A -- recommendation + tool trace --> U
```

| Layer | Responsibility |
| --- | --- |
| Core (code) | Holdings, live prices, allocation drift, risk exposure, rebalancing. Deterministic and testable without any agent. |
| MCP server | Exposes the core as tools. |
| Agent (model) | Picks the tool, explains the result and recommends. It never invents or calculates a figure itself. |

Planned tools:

- `get_holdings()`
- `get_live_prices(tickers)`
- `compute_allocation_drift()`
- `compute_risk_exposure()`
- `suggest_rebalance(limits)`

Tools are called live when the user asks, and the user can see each call and its result.

## Scope

| Priority | Item |
| --- | --- |
| Must | Core and MCP server; agent that calls it live and recommends; real data with cited sources; before/after table; tests |
| Should | Minimal login, with portfolios isolated per user |
| Could | Import from one exchange using a read-only API key; a second agent that reviews the recommendation; latency benchmark |

## Measurement

**Before / after (required).** The same agent answers the same questions about 10–20 fixed test portfolios, first without tools and then with the MCP server. The expected values are computed independently of our code, and the test set is frozen before running.

| Setup | Correct answers | Mean error |
| --- | --- | --- |
| Agent without tools | _pending_ | _pending_ |
| Agent with MCP tools | _pending_ | _pending_ |

**Speed (optional).** Model time, MCP transport time and computation time measured separately (p50 / p95), plus requests per second, before and after caching prices.

## Security

- No secrets in the repository: they go in environment variables of the deployment service.
- The public demo uses sample data or CSV import. Do not enter a real exchange API key.
- If exchange import is built, it accepts read-only keys only, stored encrypted and never logged.

## Getting started

### Prerequisites

_TODO: List the tools and versions that the project needs._

### Installation

```bash
git clone git@github.com:GianfrancoBazzani/hackaton-hesperides-taller-ai.git
cd hackaton-hesperides-taller-ai
```

_TODO: Add the install steps._

### Usage

_TODO: Add the commands to run the project._

## Contributing

- `main` only changes through pull requests.
- One branch per task: `<type>/<short-description>-<name>`, for example `feature/mcp-server-gabriel` or `docs/readme-project-overview-francisco`.
- Commit messages say what changes, for example `feat: add allocation drift calculation`.
- Another team member reviews each pull request before it is merged.

## Project structure

_TODO: Describe the main folders and files._

## Team

| Name | GitHub |
| --- | --- |
| Gabriel Borrego Roldán | [@Gabriel31921](https://github.com/Gabriel31921) |
| Gianfranco Bazzani | [@GianfrancoBazzani](https://github.com/GianfrancoBazzani) |
| Pablo Valdés | [@pvalbla](https://github.com/pvalbla) |
| Francisco Rodríguez-Carretero Roldán | [@Flamyon](https://github.com/Flamyon) |

## License

_TODO: Choose a license._
