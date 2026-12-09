#!/usr/bin/env bash
# Sample data for the evals: a strategy of hesptracker-portfolio-design, in the working directory of the run.
set -euo pipefail
cat > portfolio-strategy-2026-09-01.md <<'STRATEGY'
# Portfolio strategy: Global growth

2026-09-01 · Base currency EUR · Option B, selected by you.
The target weights are a proposal of your agent. They do not come from the tracker. This is not professional financial advice.

## Your profile

| Topic | Your answer |
| --- | --- |
| Goal and horizon | Retirement, in 25 years |
| Risk tolerance | Holds and keeps buying after a large fall; 5 years of experience |
| Accessible products | Kraken for crypto, a broker with European UCITS ETFs |
| Constraints and preferences | EUR only; 500 EUR each month; review each quarter |

Risk profile: Growth. A long horizon and a calm reaction to a fall.

## Target allocation

| Asset | In the tracker | Class | Role | Target weight |
| --- | --- | --- | --- | --- |
| VWCE.DE (Vanguard FTSE All-World UCITS ETF) | YAHOO VWCE.DE | ETF | Core, world equities | 60 % |
| BTC (Bitcoin) | KRAKEN BTC | CRYPTO | Growth | 30 % |
| ETH (Ethereum) | KRAKEN ETH | CRYPTO | Growth | 10 % |

## Rules

- Contributions: 500 EUR each month go first to an asset below its target.
- Review: each quarter.
- The targets change only when you decide it. Each change is a new version of this file.
STRATEGY
