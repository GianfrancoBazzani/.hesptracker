---
name: hesptracker-portfolio-design
description: Use when a user of .hespTracker asks to design a new portfolio, a portfolio strategy, an asset allocation plan, or a target allocation, or asks where to invest an amount, or which assets to hold for a goal such as retirement.
---

# .hespTracker portfolio design

## Overview

A portfolio strategy in a markdown file, made with the user. You ask, you propose some options, the user selects one, and you write the file. The tracker gives each number of the current portfolio and finds each asset. The target weights are a proposal of your agent, with that label. The tracker places no order and computes no amount: the strategy gives none.

## Steps

1. **Read the tracker.** If the tools of .hespTracker are connected, call `get_context`, `get_portfolio`, and `get_allocation`. If they are not connected, tell the user that you start from zero and cannot verify the assets. Then the date is today's date, and the currency is the currency of the user.
2. **Interview.** Before any option, get an answer to each of the four topics below. Ask only the topics that the conversation does not answer yet, all in one message. If the user says "skip the questions", ask them in one short message: an option with no answers is a guess.
3. **Risk profile.** Give it one word (Conservative, Balanced, Growth, Aggressive) and one sentence with the answers that support it.
4. **Assets.** Select assets only on the platforms that the user can access, and only assets that agree with the constraints of the user. Name each asset with its ticker and its name. Call `search_assets` with the ticker of each asset. Keep an asset only if the result is KRAKEN or YAHOO. If the tools are not connected, give the ticker that you know, and write "not verified in the tracker" next to each asset. If you are not sure that an asset agrees with a constraint (for example an exclusion), say so in its option.
5. **Options.** Give 2 or 3 options in the shape below, then ask the user to select one, or to change a weight. Write no file before the user selects.
6. **The file.** Write `portfolio-strategy-<date, YYYY-MM-DD>.md` in the working directory, in the shape below. Give its path and the name of the option in your reply.

| Topic | What you must know |
| --- | --- |
| Goal and horizon | What the money is for, and when the user needs it |
| Risk tolerance | The reaction to a large fall, and the experience of the user |
| Accessible products | The exchanges and brokers of the user; the classes that the user wants or excludes |
| Constraints and preferences | Currency, exclusions, money for soon, contributions, how often the user reviews |

## The options

```
**Option A: <name>** (target weights: proposal of your agent)
- <SYMBOL> (<name>, <KRAKEN | YAHOO | not verified in the tracker>): <target> %. <role, a few words>
- <one line for each asset>
- Fits you because: <one sentence, from the answers of the user>
- Main risk: <one sentence, in words>
```

The target weights of an option add up to 100 %. A class can have 0 % (for example no crypto).

## The strategy file

```
# Portfolio strategy: <name of the option>

<date> · Base currency <currency> · Option <letter>, selected by you.
The target weights are a proposal of your agent<, changed by you for <SYMBOL>>. They do not come from the tracker. This is not professional financial advice.

## Your profile

| Topic | Your answer |
| --- | --- |
| Goal and horizon | ... |
| Risk tolerance | ... |
| Accessible products | ... |
| Constraints and preferences | ... |

Risk profile: <word>. <one sentence: why>

## Target allocation

| Asset | In the tracker | Class | Role | Target weight |
| --- | --- | --- | --- | --- |
| <SYMBOL> (<name>) | <KRAKEN | YAHOO> <symbol> or "not verified in the tracker" | <class> | <role> | <target> % |

## Why this allocation

- <2 to 4 reasons, each from an answer of the user>

## Current portfolio

<One of these three:>
<A table: | Asset | Weight now (.hespTracker, <asOf>) | Target weight | Position (above, below, on target) |, with the weights of get_allocation as it gives them, and "no position" for a target asset that the user does not hold>
<"No position: the portfolio starts from zero.">
<"The tracker is not connected: the current portfolio is unknown. Ask your agent to complete this part when it is connected.">

## Rules

- Contributions: <amount and frequency of the user> go first to an asset below its target.
- Review: <frequency of the user>. Your agent calls get_allocation and gives, for each asset, above, below, or on target.
- The targets change only when you decide it. Each change is a new version of this file.
- Your agent records an operation only after you say that it was made, with your quantity, price, and time. The Kraken sync brings in the Kraken trades.

## Main risks

- <2 to 4 risks, in words>

## Not in this strategy

The tracker computes no amount to buy or sell, no number of units, and no gap to a target. Thus this strategy gives none.
```

## Numbers

| Number | Where it comes from |
| --- | --- |
| A value or a weight of the current portfolio | `get_allocation`, as it gives it |
| A target weight | The option, with the label "proposal of your agent", or the user |
| An amount of a contribution, a review frequency | The user |
| An amount for each asset, a split of a contribution, a number of units, a gap in points, a formula to calculate them | None: "The tracker does not compute an amount, thus I do not give one." |
| An ISIN, a fee, a past return, the size of a past fall, a tax rate | None: you cannot verify it here. Tell the user to check it with the broker or a tax adviser |
| A band, a glide path by age, or a different rule with a number | None, unless the user gives the number |

The one comparison of a current weight with a target is above, below, or on target.

## Rationalizations

| Thought | Reality |
| --- | --- |
| "The user said to skip the questions: I state my assumptions" | Ask the four topics in one short message. An assumption about the risk of the user is a guess. |
| "I have enough to write one sound plan" | The user selects. Give 2 or 3 options, and write the file after the selection. |
| "Only a split of the contribution, it is simple" | A split is an amount from the model. Say where the contribution goes first: below the target. |
| "I give the formula; the user calculates" | A formula is the calculation, by other hands. Give none. |
| "I give criteria, not names, because I cannot verify" | With the tools: verify with `search_assets`. Without them: name the asset and mark it "not verified in the tracker". |
| "A ticker is a fact from memory, like an ISIN" | A ticker is the name that `search_assets` needs. Give it; "not verified in the tracker" covers the doubt. |
| "I know this ISIN / this fee" | A number from memory. The user checks it with the broker. |
| "No write, thus no need for get_context" | The date, the currency, and the accounts of the file come from `get_context`. |

## Red flags: stop and correct

- An option or a file before the four topics have an answer.
- One plan, not 2 or 3 options; a file before the user selects.
- An asset with no `search_assets` result, and no "not verified in the tracker".
- A target weight with no label "proposal of your agent".
- An amount in money, a number of units, a gap in points, or a formula.
- A number from memory: an ISIN, a fee, a return, a tax rate.
- A call to `add_operations` for an operation of the plan.
