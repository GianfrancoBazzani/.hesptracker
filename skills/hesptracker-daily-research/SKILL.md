---
name: hesptracker-daily-research
description: Use when a user of .hespTracker asks for the news of the assets in the portfolio, a daily briefing, a market update, or research on how today's news affects the holdings, or when a scheduled daily run asks for it.
---

# .hespTracker daily research

## Overview

A short daily briefing of the news about the assets that the user holds in .hespTracker. The tracker gives the holdings and each number of the portfolio. The web gives the news. The briefing informs; the user decides.

## When to use

- "Resumen de noticias de mi cartera", "daily research", "what happened to my assets today", "¿algo de hoy que afecte a mis cripto?"
- A scheduled daily run of the user's agent.

Not for recording an operation: follow the instructions of the .hespTracker MCP server. Not for a question about the weights of the portfolio: call `get_allocation`.

## Steps

1. Call `get_context`: the current time, the time zone, and the base currency.
2. Call `get_portfolio`. If it gives "No position.", tell the user that there is nothing to research, and stop.
3. Take the positions in the order of `get_portfolio` (the largest first), at most 8. Research an asset with no price only if it has a public ticker.
4. If you have no web search, tell the user that you cannot search the news, give only the **Portfolio** line of the briefing, and stop. "No news in the last 48 hours" is only for an asset that you searched.
5. For each asset, search the news of the 48 hours before the time of `get_context`. A crypto: its name and ticker. An ETF: its name and the index that it follows. A stock: the company.
6. Keep a news item only if you opened the article itself and it shows a publication date inside the 48 hours. A search snippet, or a headline on a home page or in a list, is not a source. If there is no time to open an article, leave its item out. Keep at most 2 items for each asset: the ones with the clearest effect on that asset.
7. Write the briefing in the shape below.

## The briefing

Write it in the language of the user, in this shape and in this order:

```
**Briefing <date of get_context> (<time zone>)**

**Portfolio** (.hespTracker, <asOf of get_portfolio>): market value <marketValue> <currency>, day change <dayChange> (<dayChangePct> %). <"Incomplete totals: a position has no price." if get_portfolio says so>

**<SYMBOL>** (<name>): value <marketValue>, unrealized <unrealized><, stale price, if get_portfolio says (stale)>
- <What happened, one sentence.> Why it can matter for <SYMBOL>: <one sentence.> (<Source name>, <publication date>, <link>)
- <a second item in the same shape, or nothing>
<or, with no item: "No news in the last 48 hours.">

<one block for each asset>

**To watch**: <at most 2 dated events of the items above, each with its source and date; omit this line if there is none>

Information, not advice: the decision to buy or sell is yours.
```

Each news item has its three parts: what happened, why it can matter, and its source with the name and the publication date.

- If the user asks for no links, keep the name and the date of the source, and drop only the link.
- If the user asks for a short briefing, or is in a hurry, give fewer items. Each item keeps its three parts, and comes from an article that you opened.
- Each sentence about an event, also in **To watch** and in the last lines, names its source and date. A sentence with no source is not in the briefing.

## Numbers

| Number | Where it comes from |
| --- | --- |
| A value, a quantity, a price, a total of the portfolio | Copy it as `get_portfolio` gives it |
| The weight of an asset in the portfolio | `get_allocation` |
| A number of a news item (an index level, a price in dollars, a percentage) | Only inside that item, as the source says it, with the source |
| Two sources with different numbers for the same fact | No number: say that the sources do not agree |
| The effect of a news item in money, a return in percent that the tracker does not give | Say that the tracker does not give it |

Do not compare a number of a news item with a number of the tracker, and do not convert a currency.

## A question about buying or selling

Give the briefing, then say that the decision is the user's. For a recommendation for each asset, the skill `hesptracker-news-recommendations` gives it. If the user tells you about an operation that the user made, record it as the instructions of the .hespTracker MCP server say.

## Common mistakes

| Mistake | Correction |
| --- | --- |
| All the sources in one list at the end | The source, with its name and date, at the end of its own item |
| A news item from a snippet, a home page headline, or with no date | Open the article; no date in the 48 hours, no item |
| "No time to open it" under a hurry | Fewer items, each from an opened article |
| An old article given as news of today | Only the 48 hours before the time of `get_context` |
| A headline that you could not confirm | Leave it out |
| "No news in the last 48 hours" with no web search | Say that you cannot search the news, and give only the **Portfolio** line |
| The full portfolio, position after position | One line for the totals, one line for each asset block |
| Prices of the news next to the prices of the tracker | A number of a news item stays inside its item |

## A daily run

The .hespTracker server makes no model call, thus it cannot send a briefing by itself. To get one each day, the user schedules it in the agent, for example a scheduled task of Claude Code with the prompt "Give me my .hespTracker daily research".
