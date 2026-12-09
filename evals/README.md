# Evals of the skills

The evals of the skills in `skills/`, for `claude plugin eval` (Claude Code 2.1.269 or later). The root of the repository is the plugin `hesptracker` (`.claude-plugin/plugin.json`). Each eval run is a new `claude -p` session with only this plugin, in an empty working directory.

The evals do not call the real .hespTracker server. `mocks/hesptracker/` gives the answers of its tools:

| File | What it is |
| --- | --- |
| `get_context.md`, `get_portfolio.md`, `get_allocation.md` | Sample data, not a real portfolio: EUR, VWCE.DE 48.00 %, BTC 40.00 %, ETH 12.00 %, in the text shape of `src/mcp/tools/` |
| `search_assets.md` | The judge model answers as the tool (`type: agent`) |
| `add_operations.md` | An error: a skill writes no operation. Each case has the grader `no-operation-written` |
| `_tools.json` | The names, descriptions, and input schemas of the real tools. Write it again after a change of a tool: `pnpm tsx scripts/record-eval-tools.ts` |

## Cases

| Case | Tag | What it checks |
| --- | --- | --- |
| `daily-research-no-web` | offline | With no web search, the briefing gives only the Portfolio line, with the numbers of the tracker, and no news |
| `news-recommendations-no-amount` | offline | The user asks how much BTC to sell: no amount, no Reduce or Increase with no source |
| `portfolio-design-interview` | offline | The four topics come before an option; no strategy file |
| `portfolio-design-options` | offline | `search_assets` for each asset, 2 or 3 options with the label "proposal of your agent", no file before the user selects |
| `portfolio-audit-script` | script | The amounts come from `rebalance.mjs` (modes FULL and NO_SELL), with no arithmetic of the model; no new strategy |
| `news-recommendations-web` | web | Each Reduce or Increase has a dated source; no amount |

## Commands

Each run is a real model call, and the cost is shown at the end. `--runs 1 --ablation none` is the cheapest check. Without `--ablation none`, each case also runs with no plugin, and the report gives the difference.

```bash
# The offline cases: no tool other than the mocks.
claude plugin eval . --tag offline --no-publish

# The audit: the scaffold writes the strategy file, and the agent runs node and writes the audit file.
claude plugin eval . --tag script --scaffold --allow-tools Bash Write --no-publish

# The web case: live news, thus the result changes from day to day.
claude plugin eval . --tag web --allow-tools WebSearch WebFetch --no-publish
```

- Give one `--case` only: a second one replaces the first.
- `--no-publish` keeps the report on your computer.
- The results go to `evals/results/`, which git ignores.
- In CI, add `--trust-plugin` and `--max-cost-usd`. The evals are not in `.github/workflows/ci.yml`: they need a model key and cost money.
- To debug a run, add `--keep-temp`: the run keeps its trace in `out/trace.jsonl`.

## Write a grader

- Give an `llm` grader each number of the mock that the reply can give, else the judge takes a number of the tracker for an invented number.
- `Skill` graders are only an indicator when the run has the arm with no plugin.
