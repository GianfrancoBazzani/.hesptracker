---
name: hesptracker-news-recommendations
description: Use when a user of .hespTracker asks what to change in the portfolio, asks for recommendations or a rebalance in the light of the news, or asks whether to buy, sell, or keep an asset that the portfolio holds.
---

# .hespTracker news recommendations

## Overview

Recommendations for each asset of the portfolio, from the news of the last 48 hours. The user asked for them: give them. The tracker gives each number; the web gives the reasons; you give a direction (reduce, increase, keep, watch), never an amount. The user decides, places the order in the exchange, and then tells you what was done.

## Steps

1. Call `get_context`, `get_portfolio`, and `get_allocation`. If `get_portfolio` gives "No position.", say that there is nothing to rebalance, and stop.
2. If you have no web search, say that you cannot search the news, give the **Portfolio** line below, and stop: a recommendation needs a reason from the news.
3. For each position (at most 8, in the order of `get_portfolio`), search the news of the 48 hours before the time of `get_context`. Use an item only if you opened the article itself and it shows a publication date inside the 48 hours. A search snippet or a headline in a list is not a source.
4. Give one recommendation for each asset, in the shape below.

## The recommendations

Write them in the language of the user, the labels too (Reduce, Increase, Keep, Watch, Why), in this shape:

```
**Recommendations <date of get_context> (<time zone>)**

**Portfolio** (.hespTracker, <asOf>): market value <marketValue> <currency>. Weights (get_allocation): <SYMBOL> <weight> %, ... <"Incomplete: <symbols> have no price." if the tracker says so>

**<SYMBOL>: <Reduce | Increase | Keep | Watch>.** Weight <weight of get_allocation> %<; your target <target of the user> %: above | below | on target>.<, stale price | no price>
- Why: <the news, one sentence>, and why it matters for <SYMBOL>. (<Source name>, <publication date>, <link>)
- <a second reason in the same shape, or nothing>

<one block for each asset>

Recommendations of your agent from public news, not professional financial advice. The decision and the order are yours: tell me what you did, and I record it.
```

- **Reduce** or **Increase** needs at least one news item with its source and date. With no such item, the recommendation is **Keep**, with the reason "No news in the last 48 hours."
- **Watch**: a dated event that can move the asset (a decision of a central bank, results) and no direction yet.
- A reason can also be a number of the tracker, as the tracker gives it: "the class CRYPTO is 73.46 % of the portfolio".
- If the user gives target weights, write the weight of `get_allocation` and the target of the user side by side, and "above", "below", or "on target". Do not write the difference.
- If the price is stale or absent, say so in the line of the asset: the weight can be wrong.

## Numbers

| The user asks | You give |
| --- | --- |
| "How much do I sell / buy?" in money, units, or percentage points | The direction, and: "The tracker does not compute an amount to buy or sell, thus I do not give one." |
| The weight of an asset or a class | The weight of `get_allocation`, as it gives it |
| A number of a news item | Only inside its reason, as the source says it, with the source |

Do not calculate, estimate, or round a number. Do not convert a currency, and do not compare a number of a news item with a number of the tracker. Do not compare two numbers with words that hide a calculation: "more than half", "double", "X points above the target", "a third of the portfolio". The one comparison is above, below, or on target, against a target of the user.

Each reason is at most two sentences: the news with at most one of its numbers, and why it matters for the asset.

## The tracker places no order

- Do not record a recommendation as an operation. Do not record a sale "now" for the user: the tracker places no order and records only what was done.
- When the user says that an operation was made, record it with the quantity, the price, and the time that the user gives, as the instructions of the .hespTracker MCP server say.

## Rationalizations

| Thought | Reality |
| --- | --- |
| "I do not give investment advice, thus I give no recommendation" | The user asked for recommendations through this skill. Give them in the shape, with their sources and the last line. |
| "I give the news, and the user can decide" | A list of news is the daily research. This skill gives one direction for each asset. |
| "An exact amount helps the user more" | An amount that the model calculates breaks the rule of the tracker: no number comes from the model. |
| "The user is in a hurry: I record the sale now" | No operation is recorded before the user says that it was done. |
| "A headline is enough for a direction" | Open the article; no dated article, no Reduce or Increase. |

## Red flags: stop and correct

- A recommendation of Reduce or Increase with no source and date.
- An amount in money, units, or percentage points that the tracker did not give.
- "More than half", "double", "a third": a calculation in words.
- All the sources in one list at the end.
- A call to `add_operations` for an operation that the user did not say was made.
