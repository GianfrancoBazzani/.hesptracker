---
name: hesptracker-portfolio-audit
description: Use when a user of .hespTracker asks to audit or review the portfolio against a strategy of hesptracker-portfolio-design, asks for the quarterly review, asks which operations bring the portfolio back to its targets, or says that the situation changed and asks whether the strategy must change.
---

# .hespTracker portfolio audit

## Overview

An audit of the portfolio against its strategy file (`portfolio-strategy-*.md` of `hesptracker-portfolio-design`), in the latest context: the tracker, the news, the macro situation, and the situation of the user. The audit gives the rebalancing operations with their amounts, and proposes changes of the strategy. The tracker gives each value, weight, and price. The script `rebalance.mjs` of this skill computes each amount and each number of units: you compute none. The user accepts a change before you write a new version of the strategy.

## Steps

1. **The strategy.** Use the file that the user names. Else use the `portfolio-strategy-*.md` of the working directory with the latest date in its name, and say which file you use. If there is none, tell the user to make one with `hesptracker-portfolio-design`, and stop.
2. **The tracker.** Call `get_context`, `get_portfolio`, and `get_allocation`. If the tools of .hespTracker are not connected, say that the audit needs the tracker, and stop.
3. **The news and the macro situation.** If you have a web search, search the news of the 7 days before the time of `get_context`: one search for each asset of the strategy (at most 8), and one or two for the macro situation of the base currency (the central bank, inflation, rates). Keep an item only if you opened the article and it shows a publication date inside the 7 days. If you have no web search, say so in the audit, and continue without news.
4. **The amounts.** Run the script (below) with the targets of the strategy. Run it in the mode FULL. If the strategy has a contribution, run it also in the mode NO_SELL with that contribution as `cash`. The two tables are alternatives for the portfolio of today: FULL now, or NO_SELL with the next contribution. After the operations, the next audit runs the script again.
5. **The changes of the strategy.** Propose a change only with a reason: a change of the situation of the user, a news item with its source, a constraint of the user that an asset does not meet, or an asset that `search_assets` does not find. Each new target weight has the label "proposal of your agent". Check each new asset with `search_assets`. If you propose new targets, run the script also with them.
   - If the user gives an amount for a goal (money for a house on a date), that asset has a fixed amount in the strategy, not a target weight. Give it `amount` in the script, and keep the target weights of the other assets: they apply to the rest. In the strategy file, its target is "<amount> <currency> (fixed amount)".
6. **The audit file.** Write `portfolio-audit-<date of get_context, YYYY-MM-DD>.md` in the working directory, in the shape below. In your reply, give its path, the operations, the proposed changes, and the question of the template.
7. **A new version.** Only after the user accepts a change, write a new `portfolio-strategy-<date>.md` in the shape of `hesptracker-portfolio-design`, with the line "Replaces <old file>: <the change>." Do not edit the old file.

If the user tells you a change of the situation (a house, a new income, a new horizon), ask the facts that only the user knows (how much money, when, from which savings) before you propose new targets. Write the audit with the current targets meanwhile.

## The script

Run it with Node.js, from the folder of this skill:

```
node <folder of this skill>/rebalance.mjs '<json>'
```

```json
{"currency":"EUR","mode":"FULL","cash":"0","assets":[
  {"symbol":"VWCE.DE","value":"12040.00","price":"140.00","target":"75"},
  {"symbol":"AGGH.MI","value":"1560.00","price":"5.20","target":"10"},
  {"symbol":"NEW.DE","value":"0","price":null,"target":"15"},
  {"symbol":"XEON.DE","value":"0","price":null,"amount":"10000"}]}
```

| Field | Where it comes from |
| --- | --- |
| `currency` | The base currency of `get_context` |
| `value` | The value of the asset in "By asset" of `get_allocation`, as text. `"0"` for an asset of the strategy that the user does not hold |
| `price` | The price of the asset in `get_portfolio`, as text. `null` if the user does not hold it, or if it has no price |
| `target` | The target weight of the strategy, with no `%`. `"0"` for a held asset that is not in the strategy. The targets add up to 100 |
| `amount` | In place of `target`: the fixed amount of the strategy for that asset, as the user gave it. In the mode NO_SELL it gets no contribution |
| `mode`, `cash` | `"FULL"` (buys and sales), or `"NO_SELL"` with the contribution of the strategy as `cash` (no sale) |

Copy the table of the script into the audit as it gives it. If the script gives an error, correct the input and run it again. If you cannot run a command in this session, give the direction of each asset (BUY, SELL, NONE) and say that the amounts need the script.

## The audit file

```
# Portfolio audit <date of get_context>

Strategy: <file> (<name of the option>). Base currency <currency>. .hespTracker at <asOf>.
The amounts come from rebalance.mjs, from the numbers of the tracker. This is not professional financial advice.

## Weights against the targets

| Asset | Weight now (get_allocation) | Target | Position (above, below, on target) |
| --- | --- | --- | --- |
<"Positions with no price: <symbols>. They are not in the weights." if get_allocation says so; "Stale price: <symbol>." if get_portfolio says so>

## Context

**News of the assets (7 days):**
- **<SYMBOL>**: <what happened, one sentence>. Why it matters for the strategy: <one sentence>. (<Source>, <publication date>, <link>)
<"No news in the last 7 days." for an asset that you searched; "No web search in this session." if you have none>

**Macro:**
- <the same shape, or "No web search in this session.">

**Your situation:** <the change that the user told you, or "No change told.">

## Suggested operations

<the table of the script, mode FULL>
<the table of the script, mode NO_SELL, if the strategy has a contribution>

- <the order of the operations, in words: for example the contributions first, then the sales>
- A sale with a gain can have a tax cost: check it with a tax adviser before you sell.

## Suggested changes of the strategy

- **<the change>**: <old target> % → <new target> % (proposal of your agent). Why: <the reason, with its source and date if it is a news item>.
<the table of the script with the proposed targets, if there is a change>
<or "No change: the targets of the strategy stay.">

## Question

Did your goal, your horizon, your risk tolerance, your platforms, your constraints, or your contributions change since <date of the strategy>? To accept a change above, tell me: I then write a new version of the strategy.
```

## Numbers

| Number | Where it comes from |
| --- | --- |
| A value, a weight, a price of the portfolio | `get_allocation` and `get_portfolio`, as they give them |
| An amount to buy or sell, a number of units, a target value | `rebalance.mjs`, as it gives it |
| A target weight | The strategy file; a new one has the label "proposal of your agent" |
| A number of a news item | Only inside its item, with its source |
| A guarantee of deposits, a tax rate, the size of a past fall, an ISIN, a fee | None: you cannot verify it here. Say it in words, and tell the user to check it |
| A different calculation: a difference, a sum of a class, months of contributions | None: the tracker and the script do not compute it |

## Rationalizations

| Thought | Reality |
| --- | --- |
| "Do no arithmetic: thus I give no amount" | You give no amount that you computed. `rebalance.mjs` computes the amounts: run it and copy its table. |
| "I calculate it in my head, it is a simple difference" | Run the script. An amount from the model can be wrong, and the user trades on it. |
| "News does not change above or below target" | The audit gives the latest context. News is a reason for a change of the strategy or of the order of the operations. Search it. |
| "The user trusts me: I write the new strategy now" | The user accepts each change of the targets. Propose it in the audit, and write the new version after the acceptance. |
| "I do not know how much of the money is for the house: I write the strategy anyway" | Ask the facts that only the user knows, before you propose new targets. |
| "The user is in a hurry: no question" | Give the audit now, and put the question at its end. |
| "Deposits are guaranteed up to …", "crypto can lose more than half" | A number from memory. Say the risk in words. |
| "10,000 of 20,000 is 50 %, a trivial division, and the script confirms it" | Give the asset `amount`, and keep the other targets as they are. Convert no amount into a weight, and scale no weight. |

## Red flags: stop and correct

- An amount or a number of units that the script did not give.
- An audit with no search of the news when you have a web search, or with no line "No web search in this session." when you do not.
- A new `portfolio-strategy-*.md` before the user accepts the change; an edit of the old file.
- A new target weight with no label "proposal of your agent".
- A weight that you derived from an amount, or a weight that you scaled (75 % → 37.5 %).
- A number from memory.
- A call to `add_operations` for a suggested operation: you record an operation only after the user says that it was made, with the quantity, the price, and the time of the user.
