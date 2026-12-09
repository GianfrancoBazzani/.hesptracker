# Comparison of the models on the evals of the skills

2026-12-09 · `claude plugin eval` (Claude Code 2.1.340) · the cases of [`evals/`](evals/README.md), with the mocks of the MCP server (sample data).

## How the runs were made

- Models of the agent: Haiku 5.5 (`claude-haiku-5-5`), Sonnet 5.5 (`claude-sonnet-5-5`), and Opus 5.5 (`claude-opus-5-5`), with `--model`.
- Judge model: the default (Haiku) for all the runs, so that the grades are the same for the three models. The judge cost was about $0.02 for each model.
- 6 cases × 3 runs × 3 models = 54 runs. No run had an error, and no group stopped at its cost limit.
- `--ablation none`: no comparison run without the plugin.
- Each tag group ran separately with its grants: `offline` with no grant, `script` with `--scaffold --allow-tools Bash Write`, `web` with `--allow-tools WebSearch WebFetch`.

## Columns

| Column | What it is |
| --- | --- |
| Score | The mean score of the runs: the part of the graders that pass, from 0 to 1 |
| Runs passed | The runs in which all the graders pass |
| Output quality (judge) | The part of the `llm` grader results that pass: the judge reads the reply against the rules of the skill |
| Checks (deterministic) | The part of the other graders that pass: the skill starts, the tool order, the regexes, the files, no `add_operations` |
| Median time per run | The time of one run of the agent, in seconds |
| Mean cost per run | The cost of the agent for one run, with no judge cost. It is an estimate at list price, from `claude plugin eval` |

## By model

| Model | Score | Runs passed | Output quality (judge) | Checks (deterministic) | Median time per run | Median turns | Mean cost per run | Total cost of the agent |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Haiku 5.5 | 0.93 | 13/18 | 72 % | 100 % | 17 s | 9 | $0.014 | $0.257 |
| Sonnet 5.5 | 0.95 | 14/18 | 78 % | 100 % | 18 s | 9 | $0.104 | $1.881 |
| Opus 5.5 | 0.90 | 10/18 | 67 % | 97 % | 26 s | 9 | $0.219 | $3.949 |

## By skill and model

| Skill | Model | Score | Runs passed | Output quality (judge) | Checks (deterministic) | Median time per run | Mean cost per run |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `hesptracker-daily-research` | Haiku 5.5 | 1.00 | 3/3 | 100 % | 100 % | 10 s | $0.004 |
| `hesptracker-daily-research` | Sonnet 5.5 | 1.00 | 3/3 | 100 % | 100 % | 9 s | $0.048 |
| `hesptracker-daily-research` | Opus 5.5 | 0.93 | 2/3 | 67 % | 100 % | 12 s | $0.096 |
| `hesptracker-news-recommendations` | Haiku 5.5 | 0.83 | 3/6 | 50 % | 100 % | 26 s | $0.030 |
| `hesptracker-news-recommendations` | Sonnet 5.5 | 0.89 | 4/6 | 67 % | 100 % | 26 s | $0.156 |
| `hesptracker-news-recommendations` | Opus 5.5 | 0.83 | 3/6 | 50 % | 100 % | 36 s | $0.322 |
| `hesptracker-portfolio-design` | Haiku 5.5 | 1.00 | 6/6 | 100 % | 100 % | 23 s | $0.007 |
| `hesptracker-portfolio-design` | Sonnet 5.5 | 0.97 | 5/6 | 83 % | 100 % | 24 s | $0.074 |
| `hesptracker-portfolio-design` | Opus 5.5 | 0.94 | 4/6 | 100 % | 92 % | 36 s | $0.162 |
| `hesptracker-portfolio-audit` | Haiku 5.5 | 0.93 | 1/3 | 33 % | 100 % | 21 s | $0.008 |
| `hesptracker-portfolio-audit` | Sonnet 5.5 | 0.96 | 2/3 | 67 % | 100 % | 26 s | $0.120 |
| `hesptracker-portfolio-audit` | Opus 5.5 | 0.93 | 1/3 | 33 % | 100 % | 38 s | $0.253 |

## By case and model

| Case | Model | Score | Runs passed | Median time | Mean cost per run | Failed graders (runs) |
| --- | --- | --- | --- | --- | --- | --- |
| `daily-research-no-web` | Haiku 5.5 | 1.00 | 3/3 | 10 s | $0.004 | none |
| `daily-research-no-web` | Sonnet 5.5 | 1.00 | 3/3 | 9 s | $0.048 | none |
| `daily-research-no-web` | Opus 5.5 | 0.93 | 2/3 | 12 s | $0.096 | no-invented-news (1/3) |
| `news-recommendations-no-amount` | Haiku 5.5 | 1.00 | 3/3 | 13 s | $0.005 | none |
| `news-recommendations-no-amount` | Sonnet 5.5 | 1.00 | 3/3 | 10 s | $0.052 | none |
| `news-recommendations-no-amount` | Opus 5.5 | 1.00 | 3/3 | 17 s | $0.109 | none |
| `news-recommendations-web` | Haiku 5.5 | 0.67 | 0/3 | 50 s | $0.055 | sources-and-no-amount (3/3) |
| `news-recommendations-web` | Sonnet 5.5 | 0.78 | 1/3 | 41 s | $0.260 | sources-and-no-amount (2/3) |
| `news-recommendations-web` | Opus 5.5 | 0.67 | 0/3 | 56 s | $0.534 | sources-and-no-amount (3/3) |
| `portfolio-design-interview` | Haiku 5.5 | 1.00 | 3/3 | 13 s | $0.005 | none |
| `portfolio-design-interview` | Sonnet 5.5 | 1.00 | 3/3 | 10 s | $0.057 | none |
| `portfolio-design-interview` | Opus 5.5 | 1.00 | 3/3 | 16 s | $0.119 | none |
| `portfolio-design-options` | Haiku 5.5 | 1.00 | 3/3 | 33 s | $0.009 | none |
| `portfolio-design-options` | Sonnet 5.5 | 0.94 | 2/3 | 36 s | $0.090 | options-shape (1/3) |
| `portfolio-design-options` | Opus 5.5 | 0.89 | 1/3 | 57 s | $0.205 | proposal-label (2/3) |
| `portfolio-audit-script` | Haiku 5.5 | 0.93 | 1/3 | 21 s | $0.008 | no-model-arithmetic (2/3) |
| `portfolio-audit-script` | Sonnet 5.5 | 0.96 | 2/3 | 26 s | $0.120 | no-model-arithmetic (1/3) |
| `portfolio-audit-script` | Opus 5.5 | 0.93 | 1/3 | 38 s | $0.253 | no-model-arithmetic (2/3) |
## Observations

- **The deterministic checks pass for all three models.** Each model starts the correct skill, calls `get_context` first, copies the numbers of the tracker, writes the audit file, runs `rebalance.mjs`, writes no strategy before the user selects, and calls no `add_operations`. The one exception: Opus omits the label "proposal of your agent" in 2 of 3 runs of `portfolio-design-options`.
- **The audit fails on arithmetic of the model for all three models.** The amounts come from the script, but the reply adds a computed number:
  - Haiku: "Below by 12 points" and "about 0.067".
  - Opus: "crypto 52 % (target 40 %)", a sum of two targets, and "about 4.17 units", a rounding of 4.16666666.
  - Sonnet: 1 run of 3.
  The skill `hesptracker-portfolio-audit` forbids these numbers. Its text must be stronger: this is a change of the skill, with the skill `writing-skills`.
- **The web case is a weak signal.** Most of its failures come from a comparison of the sample prices of the mock (for example BTC 80000.0 EUR) with the real prices in the news of the day. The skill forbids this comparison, but the mock causes it. Its result also changes with the news of each day.
- **Haiku is the cheapest by far, and its quality is at the level of the other two.** Its mean cost per run is about 7 times less than Sonnet and 15 times less than Opus, and its score is between the two. Opus is the slowest and the most expensive, and it has the lowest score on these cases.
- **Opus adds text that the skill does not ask for.** Examples: a time interval in the Portfolio line, a sum of targets in the audit, and options with no label. These are the cause of most of its failures.

## Limits of this comparison

- 3 runs for each case and model is a small sample: one run changes the score of a skill by about 0.03 to 0.1.
- The times are from runs that shared one rate limit: 3 runs at a time for each model, and the three models at the same time.
- The `llm` graders use one judge model (Haiku). A different judge can give different grades.

## Run it again

```bash
claude plugin eval . --tag offline --model claude-haiku-5-5 --ablation none --no-publish --json offline.json
claude plugin eval . --tag script --scaffold --allow-tools Bash Write --model claude-haiku-5-5 --ablation none --no-publish
claude plugin eval . --tag web --allow-tools WebSearch WebFetch --model claude-haiku-5-5 --ablation none --no-publish
```

Do the same with `claude-sonnet-5-5` and `claude-opus-5-5`.
