# .hespTracker: architecture of the core, the MCP server, the dashboard, and the sync

Date: 2026-12-08
Status: approved by the owner on 2026-12-08

Each decision in this document has one of two labels:

- **[Decided]** The owner of the product made this decision, in the design conversation or in `STYLE.md`.
- **[Proposal]** The author of this document made this decision. The owner did not confirm it one by one. The owner can change it.

`STYLE.md` defines the look of the dashboard. This document defines the pages, the data, the agents, and the MCP tools. If the two files disagree about the look, `STYLE.md` is correct.

## 1. Intent

.hespTracker is an agentic-first portfolio tracker.

**The problem.** A portfolio tracker is only useful if its data is current. If each update needs more than a few clicks, people stop the updates. The problem is worse for a person who uses many exchanges and brokers, because the operations are in many places.

**The solution.** MCP is the primary interface of the tracker. The user speaks to an AI agent. The agent reads and writes the portfolio data through MCP tools. A sync with the exchanges brings in the trades with no work from the user. A dashboard shows the result and the author of each change, and lets the human undo a change.

**The context.** This is a project for the Hespérides hackathon. The judges ask each team member to explain their part of the code. The questions of the judges are in `JUDGES_QUESTIONS.md`. Section 13 maps the design to those questions.

## 2. Goals, non-goals, anti-goals

### Goals of the first version

1. A user logs in with GitHub. The same identity is applicable to the dashboard and to the MCP server.
2. A user connects an AI agent to the MCP server and records an operation with one sentence.
3. A user connects a Kraken account with a read-only API key. The sync writes the trades into the tracker.
4. A user sees the value of the portfolio, its change through time, the positions, and the profit or loss.
5. Each change shows its author: the human, an agent, or the sync. The human can undo a change.
6. All the arithmetic is deterministic code with tests. The model does no arithmetic.

### Non-goals of the first version

- Exchanges other than Kraken, and stock brokers with an API.
- Parsers for export files on the server. If the user has a file, the agent reads it and writes the operations.
- More than one currency for each user (see 6.4).
- Operation types other than BUY and SELL. Dividends, interest, fees without a trade, deposits, withdrawals, and rewards come later.
- A cash balance for each account.
- Performance metrics such as time-weighted return, and a comparison with a benchmark.
- Target weights, drift, and a rebalancer.
- Tax reports.
- Forms in the dashboard to enter an operation.
- Agent modes, a pause of the agents, and an approval step in the dashboard (see 7.2).
- A model call on the server. The server holds no key of a model provider. Thus the dashboard cannot send a text to an agent (see 9.4).

### Anti-goals

The product fails, even if it operates, if one of these occurs:

- An agent changes the portfolio and the change does not show its author, or the human cannot undo it.
- One user can read or change the data of a different user.
- An exchange key goes through the conversation, appears in a tool result, or appears in a log.
- A number that the user sees comes from the model and not from the code.
- The team cannot explain a part of the code to the judges.

## 3. Constraints

- **[Decided]** The server is remote. An agent on any device can connect to it.
- **[Decided]** Authentication is GitHub OAuth through Better Auth, for the full application.
- **[Decided]** The OAuth consent is the authorization of an agent. An agent with a valid token reads and writes directly. There are no agent modes and no approval step.
- **[Decided]** An agent writes with one tool call. The human can undo the change in the dashboard.
- **[Decided]** The inputs are the conversation and the sync with the exchanges. The output is a dashboard.
- **[Decided]** The data model follows the model of Ghostfolio: platform, account, asset, operation, price.
- **[Decided]** The cost method is the average cost.
- **[Decided]** The code is our own. We do not fork Ghostfolio. Ghostfolio has the AGPL-3.0 license, thus we use its ideas and we copy none of its code.
- **[Decided]** One application. Drizzle for the database access.
- **[Decided]** SQLite is the permanent database. There is no plan to move to PostgreSQL.
- **[Decided]** Kraken is the exchange for the first version.
- **[Decided]** `STYLE.md` sets the frontend stack: Next.js 16, React 19, Tailwind CSS 4, TypeScript. It also sets these product rules:
  - A human and the agents are the two authors of the portfolio. The dashboard shows who did what.
  - Activity items are not deleted. An undo is a new item.
- **[Decided]** The deletion of a user account removes all the records of that user, the activity included (see 10). This is the only exception to the rule that activity items are not deleted.
- **[Decided]** The function `Ask an agent` of `STYLE.md` waits for a later version.

## 4. Approaches

### 4.1 Structure of the application

| Option | Description | Trade-off |
|---|---|---|
| **A. One application (selected)** | One Next.js application holds the MCP route, the dashboard, the auth routes, and the job routes. Each is a thin layer on the core. | One deploy and one domain. The login cookie and the MCP token come from the same server. But a scheduled job has a time limit for each run, thus the sync must work in small pages. |
| B. Three services | A monorepo with the core as a package, and three applications: an MCP and auth server, a dashboard, and a worker process. | The worker has no time limit. But there are three deploys, the login across two domains is more complex, and the setup is larger. |
| C. Edge platform with SQLite | One server on an edge runtime. | Removed. It is not sure that CCXT operates on an edge runtime. |

The owner selected option A. The core is a module with no web framework inside in the two options. Thus a later change from A to B moves only the thin layers.

### 4.2 How an agent writes

| Option | Description | Trade-off |
|---|---|---|
| **A. Direct write with undo (selected)** | One tool call validates and writes. The activity list shows the agent as the author. The human can undo. | The least friction and the fewest tools. A bad write is corrected after the fact. |
| B. Preview, then commit | Two tool calls. The agent shows a preview in the conversation and commits after the user accepts. | A check before the write. But two calls for each operation, and the server cannot prove that a person accepted. |
| C. Approve in the dashboard | The agent makes a proposal. The human always approves it in the dashboard. Each agent has a mode. | The strongest check. But the most friction, which is the problem that the product must solve. |

The owner selected option A. The reason: the user gave access to the agent in the OAuth consent, thus a second authorization layer is not necessary.

### 4.3 Other decisions

| Question | Options | Selected | Reason |
|---|---|---|---|
| Where does the MCP server operate? | Local with stdio, or remote with HTTP | Remote | A person records an operation at the moment of the trade, frequently away from the computer. |
| How do operations go in? | Conversation only, import on the server, sync with the exchanges | Conversation and sync | The conversation is the primary idea. The sync removes all the work for the supported exchanges. |
| Our own code or a fork of Ghostfolio? | Own code, or fork | Own code | The stack is small and it fits Better Auth. Each person can explain their part. |
| Which database? | SQLite permanently, PostgreSQL now, SQLite now and PostgreSQL later | SQLite permanently | One database type means one schema and no data move. The local setup is one file and the tests are fast. |
| Which cost method? | Average cost, or FIFO | Average cost | The arithmetic is simple, and Ghostfolio uses it. FIFO needs a record of each purchase lot. |

**Prior art.** Ghostfolio already has an MCP endpoint with OAuth and eight tools, which include `import-activities`, `search-asset-profiles`, and `get-portfolio`. Ghostfolio has no sync with exchanges. .hespTracker is different in two things: the sync, and the record of the author of each change with an undo.

## 5. Architecture

### 5.1 Components

```
 AI agent ──── MCP on HTTP ────┐
 Browser ───── pages ──────────┤
 Scheduler ─── job routes ─────┤
                               ▼
┌───────────────────── Next.js application ─────────────────────┐
│                                                               │
│  MCP layer     Dashboard     Auth routes      Job routes      │
│  /api/mcp      pages         /api/auth/*      /api/jobs/*     │
│      │             │         (Better Auth)        │           │
│      └─────────────┴──────────────┬───────────────┘           │
│                                   ▼                           │
│                                 Core                          │
│   agents · operations · positions · activity                  │
│   assets · prices · sync · secrets                            │
│          │                 │                  │               │
│          ▼                 ▼                  ▼               │
│     Database layer   Price provider     Exchange connector    │
│     (Drizzle)        interface          interface             │
└──────────┬─────────────────┬──────────────────┬───────────────┘
           ▼                 ▼                  ▼
     SQLite (libSQL)   Kraken public API   Kraken private API
                       (through CCXT)      (through CCXT)
```

| Component | Responsibility | It does not |
|---|---|---|
| **Core** | All the rules: validation, duplicates, positions, the value series, the activity record, the sync, the encryption of a key. Each function gets the actor as an explicit argument (see 5.2). | Import the web framework, read a cookie, or know that MCP exists. |
| **Database layer** | The Drizzle schema, the migrations, and the queries. Only this layer imports Drizzle. | Hold rules. |
| **MCP layer** | Declare the tools with their input schemas. Get the user and the agent from the token. Call one core function for each tool. Record the tool call. Format the result. | Hold rules or query the database directly. |
| **Dashboard** | Show the portfolio, the activity, and the agents. Let the human undo and set up. | Enter an operation. Hold rules. |
| **Auth** | Better Auth with the GitHub provider and the MCP plugin. It gives a session cookie to the browser and an OAuth token to the agent. | — |
| **Job routes** | Start the sync and the price update on a schedule. A secret protects them. | Hold rules. They call the core. |
| **Price provider** | An interface with three functions: search an asset, get the current price, get the daily prices. First implementation: Kraken public market data. | — |
| **Exchange connector** | An interface with two functions: make sure that the credentials are correct and give the most recent closed orders, and get the closed orders after a cursor. First implementation: Kraken. | Write to the database. It gives orders to the core, and the core writes. |

### 5.2 Actors

Each change has an actor. The core gets the actor from the entry point, and never from an input of a tool.

| Actor | Where it comes from | How the dashboard shows it |
|---|---|---|
| The human | The session cookie of the dashboard | `● You` |
| An agent | The OAuth token of the MCP call: the user and the client | `◆` and the callsign of the agent |
| The sync | A run of the sync. The schedule, the human, or an agent starts it. | `◆ SYNC`. The ledger shows its operations with the label `Broker` (see 9.2). |

**[Decided]** The sync is not an agent and has no agent record (see 7.2). The item of each run shows the actor sync. The data of the item holds who started the run: the schedule, the human, or the callsign of the agent. The `sync_now` call stays in the `tool_call` table, as a trace of the agent.

**One write path.** The agents, the human, and the sync change the portfolio through the same core functions. Thus the same validation, the same duplicate rules, and the same activity record apply to all. Section 8.2 lists the exceptions for the sync.

### 5.3 Division between the model and the code

| The model (in the agent of the user) | The code (on our server) |
|---|---|
| Change a sentence, a file, or a screenshot into structured operations. | Validate each field. Find possible duplicates. Compare the price with the market price. |
| Select the correct asset from the search results. | Search the catalogue and the price provider. |
| Write an optional note for an operation. | Write the record of the change and its author. |
| Explain the portfolio in words. | Calculate each number. |

The server makes no model call. The cost of the model is on the side of the user, in their agent.

### 5.4 Errors

Each error of the core has a stable code and a message. The MCP layer and the dashboard use the same codes.

- A tool error gives the code and a message that tells the agent the next step, for example which tool to call.
- The dashboard shows the message as the notice or the field error of `STYLE.md`.
- An error that is not in the list of codes gives a general message to the caller and the full detail to the log.

## 6. Data model

### 6.1 Tables

Better Auth owns its tables for users, sessions, linked accounts, and OAuth clients, tokens, and consents. Its command-line tool generates them. The tables below are ours.

**[Proposal]** The table of linked accounts of Better Auth has the default name `account`, which is also the name of our table. The configuration of Better Auth gives its table a different name, for example `auth_account`. In this document, "account" is our table, and "user account" is the login of a user.

| Table | Scope | Important fields | Rules |
|---|---|---|---|
| `platform` | Global | name, slug | An exchange or broker. A seed adds Kraken. A new platform is created on demand from its name. The slug is unique. |
| `account` | User | user id, platform id, name | An account of the user on a platform. |
| `asset` | Global, or user for the source `MANUAL` | source, symbol, name, asset class, owner user id | The catalogue. It fills on demand: the first operation for an asset creates the record. An asset from a provider has no owner, and its pair (source, symbol) is unique. A `MANUAL` asset has an owner, and its set (source, symbol, owner) is unique. |
| `operation` | User | user id, account id, asset id, type, quantity, unit price, fee, currency, executed at, origin, agent id, activity id, external id, note, voided at | Type is BUY or SELL. Origin is AGENT, SYNC, or MANUAL. MANUAL is for a later form in the dashboard. The agent id is present only for the origin AGENT. The pair (account id, external id) is unique when the external id is present. |
| `price` | Global | asset id, currency, date, close, fetched at | One price for each asset, currency, and day. The record of the current day holds the most recent price. A past day holds the close of the provider (see 8.3). |
| `agent` | User | user id, OAuth client id, callsign, name, last seen at, removed at | One record for each MCP client of a user (see 7.2). |
| `activity` | User | user id, actor, agent id, type, status, data, request id, reviewed at, created at | The record of each change. The agent id is present only when the actor is an agent. A record is not deleted and not changed, but for its review time. The pair (agent id, request id) is unique when the request id is present. |
| `tool_call` | User | user id, agent id, tool name, arguments, status, duration, activity id, created at | The trace of the MCP calls. |
| `exchange_connection` | User | user id, account id, encrypted key, encrypted secret, key version, cursor, lock time, last sync time, last error | One connection belongs to one account. The platform of that account selects the exchange connector. |
| `user_settings` | User | user id, base currency, time zone, locale | The base currency is empty until the tracker detects it or the user sets it (see 6.4). |

The owner decided the first five tables. The other tables are a **[Proposal]**. The rules of `STYLE.md`, the sync, and the base currency make them necessary.

Rules for all the tables:

- Each identifier is a random value, not a sequential number.
- The foreign keys are active in SQLite.
- The user tables have an index on the user id. The `operation` table also has an index on the user id with the execution time.
- A write of more than one record uses one transaction.

### 6.2 Assets, the Ghostfolio method

- **[Decided]** There is no fixed list of assets. The catalogue fills on demand.
- An asset has a source, which says where its price comes from. The first version has two sources:
  - `KRAKEN`: the price provider gives the price.
  - `MANUAL`: no provider knows the asset, for example a stock in the first version. The tracker shows its quantity and its cost, and no market value.
- A search looks in the catalogue first, then in the price provider. It gives the `MANUAL` assets of the user only.
- An operation refers to an asset with the pair (source, symbol) that the search gives.
  - For the source `KRAKEN`, the write creates the asset record if it is absent. The symbol must be one that the provider knows.
  - **[Proposal]** For the source `MANUAL`, the operation also gives the name and the asset class. The write creates the asset for that user. A `MANUAL` asset belongs to one user, so that a different user does not see it. Ghostfolio does the same.
- A later version adds a source, for example Yahoo Finance for stocks, as a new implementation of the price provider interface. No table changes.

### 6.3 Amounts

**[Proposal]** The tracker stores each quantity, price, and fee as an exact decimal. Ghostfolio uses floating-point numbers, which give small errors.

- SQLite has no decimal type. Thus the database holds each amount as a decimal string.
- The core does the arithmetic with a decimal library. It does not use the number type of JavaScript for an amount.
- A tool input gives each amount as a decimal string. A tool result and a page get each amount as a raw decimal string.
- Only the `<Num>` component of `STYLE.md` formats an amount for the screen.
- **[Decided]** A page changes a decimal string to a number only in the call of `<Num>`, for the display. A page does no arithmetic with it.
- **[Decided]** The one exception is the chart: it changes each value to a number to calculate the coordinates of its line, and no number of that geometry shows as text (the owner approved it on 2026-12-08).

### 6.4 Currency

**[Proposal]** In the first version each user has one base currency.

- **[Decided]** The tracker detects the base currency. The user does not need to set it first.
  - When the user connects Kraken, the core reads the most recent closed orders. The quote currency that occurs most frequently becomes the base currency.
  - **[Decided]** Only a fiat quote currency counts: EUR, USD, GBP, CHF, CAD, AUD, or JPY. A crypto quote, for example BTC or USDT, does not become the base currency from the orders of an exchange. If no order has a fiat quote, the base currency stays empty, and the user sets it in the settings. A sync with an empty base currency writes only the orders with a fiat quote: the first one sets the base currency.
  - If the user records an operation before that, the currency of the first written operation becomes the base currency.
- The settings page shows the base currency. The user can change it only while they have no operations.
- An operation is valid only if its currency is the base currency.
- The sync skips an order with a different quote currency. If the base currency is EUR, examples are a BTC/USD order and an ETH/BTC order. The sync result gives the count of the skipped orders and their pairs.
- Conversion between currencies comes in a later version. The `currency` fields are already in the tables for that.

### 6.5 Time

- The database holds each time in UTC.
- A tool input gives a time with its offset.
- The settings hold the time zone of the user. The browser gives it at the first login, and the user can change it.
- The time zone of the user sets the limits of a day for the duplicate check (see 7.3), for the adoption of the sync (see 8.2), and for the display.
- The days of the prices and of the value series are UTC days.

### 6.6 Positions

- **[Decided]** The tracker does not store positions. It calculates them from the operations on each request.
- **[Proposal]** There is one position for each asset of a user. It adds the operations of all the accounts of that user. The result also gives the quantity in each account.
- **[Decided]** The cost method is the average cost. The calculation reads the operations in the sequence of their execution time.
  - **[Proposal]** At the same execution time, a BUY comes before a SELL. The held-quantity check of 7.3 uses the same sequence.
  - A BUY increases the quantity and changes the average cost. The fee is part of the cost.
  - A SELL decreases the quantity and keeps the average cost. The realized result is the sale amount, minus the fee, minus the average cost of the sold quantity.
- A position gives: quantity, average cost, invested amount, current price and its time, market value, weight, change of the day, unrealized result, and realized result.
- A voided operation is not part of the calculation.

**A sale of more than the held quantity. [Proposal]** The held quantity is the quantity at the execution time of the sale, across all the accounts.

- In a write from an agent, such a sale is an error. This finds a mistake of the model. The message tells the agent to record the missing purchase first.
- **[Decided]** A write from an agent is also an error if one of its sales makes a later stored sale larger than the held quantity at the execution time of that stored sale. An example is a sale with an incorrect date, or a sale that the agent records twice.
- The sync writes such a sale. A real Kraken account can have them, because the first version gets no deposits and skips other currencies.
- A void can also cause such a sale later in the history. The void is permitted.
- Thus the calculation must accept this case. It sets a flag on the position: the history is incomplete. It calculates the realized result only for the quantity that the history covers. **[Decided]** After such a sale, the quantity is 0 and the average cost is 0. The next BUY starts a new average cost. The dashboard and `get_portfolio` show the flag and tell the user to record the missing purchase.

### 6.7 Value of the portfolio through time

**[Proposal]** `STYLE.md` puts a chart of the value at the top of the first page. Thus the first version calculates a value series.

- The value of a day is the sum, for each asset, of the held quantity at the end of that day times the close price of that day.
- The periods are one week, one month, the current year, one year, and all.
- The change of the day is the sum, for each asset, of the current quantity times the difference between the current price and the close price of the day before.
- **[Proposal]** A write can have an operation that is earlier than the first stored price of its asset. Then the core gets the daily prices of that asset from the provider, from the day of that operation. The core gets them before the checks of 7.3.
- If a day has no price for an asset, the series uses the most recent price before that day.
- The series is calculated on each request from the operations and the stored prices.
- The chart of the Position page is the same series for one asset.

**What is calculated before, and what on demand.** The prices are stored, and the price job gets them before (see 8.3). The positions, the totals, and the value series are calculated on each request.

## 7. Agents and the MCP server

### 7.1 Transport and identity

- The official TypeScript SDK for MCP, with the HTTP transport, on the route `/api/mcp`.
- The MCP plugin of Better Auth (`@better-auth/mcp`) makes our application the OAuth server for MCP clients. Its function `requireMcpAuth` protects the route.
- Each tool call gets the user and the OAuth client from the token. No tool has a user id or an agent id as an input.
- The server sends an `instructions` text to the agent. The text gives the sequence: get the context, search the asset, write the operations, and tell the user what the tracker wrote.

### 7.2 Agents

**[Decided]** The OAuth consent of the user is the authorization of an agent. An agent with a valid token can use all the tools. There are no modes, no pause, and no approval step.

**[Proposal]** The tracker keeps a record of each agent, because `STYLE.md` shows the author of each change.

- An agent is one MCP client of one user, for example Claude Code of that user.
- The first tool call of a new client creates the agent record.
- The core makes the callsign from the name of the client: 3 or 4 uppercase letters, unique for that user. The human can change the callsign and the name in the Agents page. **[Proposal]** The callsign `YOU` is reserved, because `● You` is the label of the human (see 5.2).
- **[Decided]** The sync is not an agent. It is a third actor with the fixed label `◆ SYNC` (see 5.2). It has no agent record. The callsign `SYNC` is reserved.
- **Remove an agent.** The human can remove an agent in the Agents page. This revokes the tokens and the consent of that client. The record stays, because old activity items refer to it. This is the control that stops an agent.
- **[Decided]** If the client of a removed agent gets a new consent, its first tool call clears the removal time of the record and adds a new-agent item. The callsign and the name stay.

### 7.3 How an agent writes

1. The agent calls `get_context`. It gets the current date and time, the time zone, the base currency, and the accounts.
2. The agent calls `search_assets` if it does not know the source and the symbol of the asset.
3. The agent calls `add_operations` with the operations and a request id.
4. The core validates all the operations.
   - If one operation has an error, the core writes nothing and gives all the errors.
   - If one operation has a warning, the core writes nothing and gives all the warnings. The agent tells the user. If the user accepts, the agent calls again with the same operations and the option to accept the warnings.
   - If not, the core writes all the operations and one activity item in one transaction.
5. The result gives the written operations with their identifiers.
6. The agent tells the user what the tracker wrote.

**Repeated calls.** An agent can repeat a call after a network error. The request id is a random text that the agent makes for each new write. A second call with the same request id from the same agent writes nothing and gives the first result. Only a call that writes records its request id. Thus the call that accepts the warnings can use the same request id. **[Decided]** If the second call has different operations, it is not a repeat: it writes nothing and gives the error `REQUEST_ID_REUSED`, which tells the agent to use a new request id.

**Operations of one call. [Proposal]** The checks treat the other operations of the same call as stored. Thus a BUY and a later SELL of the same asset can be in one call.

**Undo.** The human can undo an activity item in the dashboard. The undo adds a new activity item. **[Decided]** The undo of an item voids the operations that the item made active, and restores the operations that the item voided. The items of a sync run, an account, an agent, and a connection have no undo. An agent can also void and restore one operation with a tool.

Errors and warnings of a write:

| Check | Result |
|---|---|
| A field is absent or has an incorrect format | Error |
| The account does not exist, or the provider does not know the symbol | Error. The message tells the agent which tool to use. |
| A new `MANUAL` asset has no name or no asset class | Error |
| The currency is not the base currency | Error |
| A SELL is larger than the held quantity at its execution time, or makes a later stored SELL larger than the held quantity (see 6.6) | Error |
| The request id is the request id of a write with different operations | Error |
| The date is in the future | Error |
| The call has more operations than the limit | Error |
| An operation with the same account, asset, type, and quantity exists on the same day | Warning: possible duplicate |
| The unit price is far from the stored market price for that day | Warning: possible unit error. The limit is left to the builder. If the provider has no price for that day, there is no warning. |

**[Decided]** A warning stops the first call. A silent duplicate or a price with an incorrect unit is the most probable mistake of a model, and it makes each number of the portfolio incorrect. A write without a warning needs one call.

**[Decided]** The server does not make sure that a first call came before the call that accepts the warnings. Thus the activity item of a write holds the warnings that its call accepted, and the detail page of the item shows them to the human.

### 7.4 Tools

| Tool | Type | Purpose |
|---|---|---|
| `get_context` | Read | Give the current date and time, the time zone, the base currency, the accounts with their platform, and the callsign of the agent. |
| `search_assets` | Read | Find an asset from a symbol. Gives the matches with their source and symbol. **[Proposal]** Kraken gives no asset names, thus the search of the provider compares the symbol only, and the name of a `KRAKEN` asset is its symbol. A `MANUAL` asset of the user is also found from its name. |
| `create_account` | Write | Create an account on a platform. **[Decided]** If the user already has an account with the same name on the same platform, the tool gives that account, creates nothing, and adds no activity item. Thus an agent can repeat the call. |
| `add_operations` | Write | Validate and write one or more operations. |
| `list_operations` | Read | Give the operations, the most recent first, with filters for account, asset, and dates. It can include the voided operations. |
| `void_operation` | Write | Mark one operation as void. |
| `restore_operation` | Write | Remove the void mark from one operation. |
| `get_portfolio` | Read | Give the positions and the totals. |
| `sync_now` | Write | Start a sync of one connection and give the counts. |
| `get_sync_status` | Read | Give the last sync time and the last error of each connection. |

- No tool gets or gives an exchange key.
- A correction is a void and a new operation. There is no update tool in the first version.
- A void is a soft delete. Thus the sync does not write a voided order again.
- `list_operations` gives one page for each call, and a cursor for the next page.
- Each tool declares its type to the client with the standard MCP annotations.
- Each tool gives a structured result with raw decimal strings (see 6.3), and a short text.

### 7.5 Activity and provenance

- Each change adds one activity item: a write of operations, a void, a restore, an undo, a sync run, a new account, a new or removed connection, and a new or removed agent. **[Proposal]** A change of a callsign, a name, or a preference adds no item.
- An item holds the actor, the type, the status, and structured data with raw decimal strings (see 6.3). The dashboard makes the sentence from the data. The model does not write the sentence.
- An item is not deleted. An undo is a new item. The only exception is the deletion of a user account (see 10).
- The MCP layer records each tool call: the tool name, the arguments, the status, and the duration. The detail page of an item shows these calls as its trace.
- **Provenance mark.** An item of an MCP client stays "not reviewed" until the human opens it. While an operation of an asset has such an item, the row of that asset shows the mark `◆`. The items of the sync do not get the mark.

The provenance mark is the check of the human. The agent writes without a stop, and the dashboard shows the human each thing that they did not review.

## 8. Sync with the exchanges

### 8.1 Flow

1. In the settings page of the dashboard, the human enters a read-only API key of Kraken.
2. The core makes one call to Kraken to make sure that the key is correct. It detects the base currency if it is empty (see 6.4). Then it encrypts the key and stores the connection.
   - **[Decided]** The connection uses the account of the user on the platform Kraken. If the user has no such account, the core creates one with the name `Kraken`. If the user has more than one, the form asks which one.
3. A scheduled job, the button in the settings, or the tool `sync_now` starts a sync.
4. The core sets a lock on the connection. If a lock is active, the run stops and says that a sync already runs.
5. The connector gets one page of closed orders after the stored cursor. The first sync starts at the start of the account history.
6. The core changes each order into one operation and writes it through the common write path, with the origin SYNC and the order id of Kraken as the external id.
7. The core stores the new cursor.
8. If more pages remain and time remains in the run, the sync continues from step 5. If not, the next run continues from the cursor.
9. The run removes the lock and adds one activity item with the counts. A run adds one item, and not one item for each page. **[Decided]** The run sets the activity id of its operations to that item.

### 8.2 Rules

- **One sync at a time.** The lock has an expiry time, so that a run that stopped with an error does not block the connection permanently.
- **One operation for each order. [Proposal]** Kraken can fill one order in many parts. The connector gives one record for each closed order: the total filled quantity, the average price, and the total fee. An order with no filled quantity gives no record. How the connector gets this from Kraken is left to the builder.
- **Validation.** The sync uses the common write path, with five exceptions:
  - It can write a sale of more than the held quantity (see 6.6).
  - A warning does not stop it.
  - It skips an order in a different currency (see 6.4).
  - It skips an order that fails the validation (see Errors below).
  - **[Decided]** It skips a margin order (an order with leverage), with the reason `margin order`. The tracker has no model for a margin position: as a spot trade, such an order gives a wrong quantity and a wrong result.
  - It adds one activity item for each run, and no item for each write (see 8.1).
- **Idempotent.** A second sync of the same orders writes nothing, because the pair (account id, external id) is unique.
- **Resumable.** The cursor makes each run short. This is the answer to the time limit of a scheduled job.
- **Adoption of an operation from an agent. [Proposal]** A user can record a Kraken order by conversation before the sync gets it. If the sync finds an operation from an agent with the same account, asset, type, quantity, and day, it does not insert a new one. It sets the external id on that operation and takes the values of the exchange. The day is the day of the time zone of the user, as for the duplicate check (see 6.5).
- **Calls to Kraken.** Each call has a timeout. The connector uses the rate limit option of CCXT. A call that fails for a temporary reason is tried again a small number of times.
- **Errors. [Decided]** An order that fails the validation is skipped. The item of the run gives the count of the skipped orders and the reason for each. Only an error of the connector or of the database stops the run. A page that says that more orders remain, but does not move the cursor, is an error of the connector: the run cannot get the later orders. Such an error keeps the old cursor and stores the message in the connection. The run still adds its activity item, with the status `Failed`. The operations that the run wrote before the error get the id of that item. An error of the price provider for a new asset also stops the run, because a skip moves the cursor and loses the order. The owner approved this rule on 2026-12-08.
- **Scope.** The first version gets trades only. It does not get deposits, withdrawals, or rewards. Thus a position that came from a deposit needs an operation from the conversation.
- **Test data.** The owner will supply a read-only key of a real Kraken account. The builder uses it to record the responses for the tests of the connector.

### 8.3 Prices

- A scheduled job gets the current price of each asset with the source `KRAKEN` that has an open position for a minimum of one user.
- The job stores the price and the time in the `price` table.
- **[Decided]** The price update also gets the daily prices of the provider for each day after the last complete stored day. Thus a past day holds the close of the provider.
- **[Proposal]** A read of the portfolio also updates the prices of that user if the stored prices are older than a limit. The frequency of the scheduler depends on the plan of the host, and a crypto price changes quickly. The update uses the same core function as the job. The update of a read has a time limit, thus it skips an asset whose stored price is not older than the limit.
- The calls of the price provider follow the same rules as the calls of the connector: a timeout, the rate limit, and a small number of new tries.
- A price that is older than the limit after the update is stale. The result gives the time of each price, so that the dashboard can show a stale value as `STYLE.md` section 5.5 says.
- If a price is absent, the position shows its quantity and cost, and no market value. The totals say that they are incomplete.

## 9. Dashboard

### 9.1 Rules from `STYLE.md`

`STYLE.md` is mandatory for all the UI code. These rules change the structure of the pages:

- One centered column. A maximum of four blocks on a page, and a maximum of eight rows in a block. The rest is behind a `See all` link. The Activity page and the Holdings page show full lists, as `STYLE.md` section 12.3 says for the activity.
- All the styles come from the tokens of `src/app/globals.css`. There is no icon set, and no component library that brings its own styles.
- A number is formatted only by the `<Num>` component.
- A chart follows section 14 of `STYLE.md`: one line and no grid. Section 13.3 of `STYLE.md` also says: no pie and no donut.
- The checks of section 16.7 of `STYLE.md` run in CI.

### 9.2 Pages

The page names of `STYLE.md` are examples. **[Proposal]** The first version has these pages:

| Page | Blocks, in sequence |
|---|---|
| Sign-in | One button: log in with GitHub. |
| Consent | The OAuth consent of 7.2. The MCP plugin of Better Auth sends the user to this page. The name of the client, the host of its client id (the client chooses its name, but not this host), and two buttons: allow and deny. |
| Overview | 1. The hero: the value, the change of the day, the chart with its periods, and the stats. 2. The holdings, and the five most recent activity items. |
| Holdings | The full list of the holdings. The `See all` link of the Overview opens it. |
| Activity | 1. The filter: `All`, `Agents`, `You`. `Agents` shows the items of the MCP clients and of the sync. 2. The activity list. 3. The ledger of operations with their origin: `◆` and the callsign for AGENT, `Broker` for SYNC, and `Manual` for MANUAL. |
| Activity item | The actor, the status, the time, the trace of tool calls, and the changes. An `Undo` button for the types of items that have an undo (see 7.3). The open of this page marks the item as reviewed. |
| Agents | The list of agents with the callsign, the name, and the last use. The actions to change the callsign and the name, and to remove an agent. |
| Position | 1. The hero of the position. 2. Its chart. 3. Its operations. |
| Settings | 1. Connect an agent: the URL of the MCP server and short instructions. 2. Exchanges: a form to add a Kraken key, the status of each connection, a button to start a sync, and a button to remove a connection. 3. Preferences: the base currency, the time zone, the theme, and the locale. 4. Delete my user account and all my data (see 10). |

- **Stats of the hero. [Proposal]** Invested amount, unrealized result, and realized result. The examples of `STYLE.md` include cash and dividends, which the first version does not have.
- **Holdings.** The columns of `STYLE.md` section 13.2: asset, value, weight, and change of the day. The other values are in the Position page.
- **Footer.** It shows the count of the agents that are not removed.

### 9.3 Actions of the human

The dashboard has no form to enter an operation. The human does these actions, and each one calls a core function with the user id from the session:

- Undo an activity item.
- Change the callsign or the name of an agent. Remove an agent.
- Add or remove an exchange connection, and start a sync.
- Change the preferences.
- Delete the user account and all its records.

The exchange key goes in through the settings, and not through the conversation, so that the key does not go through the model.

A text that a model wrote, such as the note of an operation, is shown as plain text. The dashboard does not interpret markdown or HTML in it.

The pages read the data on the server through the core. How a page gets new data without a reload is left to the builder.

### 9.4 Parts of `STYLE.md` that the first version does not build

These patterns of `STYLE.md` need functions that are not in the first version:

| Pattern | Why not now | First version |
|---|---|---|
| The proposal with `Approve` and `Reject` | **[Decided]** An agent writes directly. No agent proposes a change in the first version. | The activity list, the provenance mark, and the undo. |
| The modes `Auto`, `Ask`, and `Off`, and the pause of all the agents | **[Decided]** The OAuth consent is the authorization. | The action to remove an agent. |
| `Ask an agent` and `@callsign` in the command palette, and the `◆ Ask why` button | **[Decided]** The agents are external MCP clients. Our server cannot send a text to them. This needs an agent that operates on our server with a model key. | The command palette has the groups `Symbols`, `Pages`, and `Commands`. |
| The status `Running` with a live trace | **[Decided]** A tool call is short. A sync run adds its item at the end (see 8.1). | Each item is `Done` or `Failed`. An item of an MCP client is always `Done`, because a call that fails adds no item. The trace of a failed call is only in the `tool_call` table. The settings page shows a sync in progress from the lock of the connection. |
| Allocation with a target and a drift | There is no rebalancer. | The weight column of the holdings. |
| Agent notes in the Position page | There is no tool for notes. | Not present. |
| The agent button `◆ Ask IMP to import from your broker` in the empty state | Our server cannot send a text to an agent. | One sentence and a link to the block `Connect an agent` of the settings. |
| The reason in the activity list and in the detail page of an item | No tool input holds a reason. | Not present. |
| `MCP connected` and `MCP offline` in the footer | The server is remote. It has no connection state for an agent. | The count of the agents that are not removed (see 9.2). |
| The ask button `◆ Ask an agent` in the header, and the placeholder of the palette | **[Decided]** The button cannot send a text to an agent in the first version. | A quiet button `Search` with the key hint `⌘K`, and no `◆`. It opens the command palette. The placeholder of the palette is `Find a symbol, a page, or a command`. On a phone the button is `Search`. |

## 10. Security

| Topic | Design |
|---|---|
| Identity | GitHub OAuth through Better Auth. PKCE is mandatory for the MCP clients. |
| Authorization of an agent | The OAuth consent of the user. The removal of an agent revokes its tokens and its consent. |
| Who can register | **[Proposal]** An allowlist of GitHub user names in an environment variable. A user who is not in the list cannot create a user account. **[Decided]** An empty or absent list lets no user register, so that a forgotten variable does not open the application. The entry `*` lets all users register. |
| Isolation | Each core function gets the actor as an argument, and each query on a user table filters on the user id. Tests make sure of this for each tool and each action. |
| Exchange keys | Encrypted with AES-256-GCM before the write. The encryption key is in an environment variable. Each encrypted value holds the version of its key, which permits a key rotation. The encryption binds each value to its user and its connection, so that a value does not decrypt in a different record. No tool, page, log, or trace gives a key back. The form tells the user to give only the permission to read trades. |
| Rate limits | A limit for each user and agent on the MCP route. A limit on the auth routes. The builder uses the rate limit of Better Auth where it is available. |
| Size limits | A maximum of operations in one write, a maximum length for a note, and a maximum page size. |
| Text from a model | Shown as plain text. |
| Job routes | They need a secret in a header. Without it they give a 401 status. |
| Public routes | Only the sign-in page, the auth routes, and the OAuth metadata routes. |
| Secrets | In environment variables of the host: GitHub client id and secret, Better Auth secret, database URL and token, encryption key, job secret, allowlist. The database token is not necessary for a local file. An empty allowlist lets no user register. None is in the repository. The application validates them at the start and stops with a clear message if one is absent. A `.env.example` file lists them. |
| Logs | Each log line has a request id. A log holds no secret, no token, and no exchange key. |
| Deletion | A user can delete their user account. The deletion removes all the records of that user, which include the exchange keys and the activity. |
| If a bot finds the link | It gets the sign-in page. The MCP route gives a 401 status without a valid token. If the allowlist does not hold the entry `*`, it stops a bot with a GitHub account. |

## 11. Tech stack

| Layer | Selection | Label |
|---|---|---|
| Language | TypeScript | Decided (`STYLE.md`) |
| Application | Next.js 16, App Router, React 19 | Decided (`STYLE.md`) |
| Styles | Tailwind CSS 4 with the tokens of `STYLE.md`. No icon set and no styled component library. | Decided (`STYLE.md`) |
| Authentication | Better Auth, GitHub provider, `@better-auth/mcp` plugin | Decided |
| MCP | Official TypeScript SDK, HTTP transport | Proposal |
| Database | SQLite through libSQL. A local file in development. A hosted Turso database in the deploy. | Decided: SQLite, permanently. Proposal: libSQL and Turso. |
| Database access | Drizzle, with its migrations | Decided |
| Validation | Zod, for the tool inputs, the forms, and the environment variables | Proposal |
| Exchange and prices | CCXT, for the Kraken private API and the Kraken public market data | Proposal |
| Decimal arithmetic | A decimal library | Proposal |
| Tests | Vitest. No browser test and no property test library (see 12). | Decided |
| CI | GitHub Actions | Proposal |
| Deploy | Vercel, with its scheduler for the job routes. A Docker image is a second way to run the application: one container, a SQLite file in a volume, and no scheduler. | Proposal |

**Why libSQL.** A serverless host does not keep a local SQLite file between requests. libSQL is SQLite with a network mode, thus the same code operates in development and in the deploy.

### Structure of the source

```
src/
  core/         rules; no import from the web framework or from the MCP SDK
  db/           Drizzle schema, client, migrations
  connectors/   exchange connector interface, Kraken implementation
  providers/    price provider interface, Kraken implementation
  mcp/          tool declarations; one core call for each tool
  app/          Next.js routes: pages, api/auth, api/mcp, api/jobs; globals.css
  components/   UI components of STYLE.md
  lib/          Better Auth configuration, environment validation
```

A lint rule makes sure that `core/` does not import from `app/`, from `components/`, from `mcp/`, or from the web framework.

### Files for the agents that write the code

`AGENTS.md` is almost empty at this time. Part 1 of the build writes it. It gives the commands to install, run, test, and lint, the structure of the source, the boundary rule of the core, and the links to `STYLE.md` and to this document.

## 12. Tests

**[Decided]** The first version has a minimum set of tests. A test is in the set only if it protects an anti-goal of section 2, the arithmetic, or a rule that an agent or the sync can break with no visible error.

- All the tests are Vitest tests. They call the core and the MCP tool functions with a test actor and a temporary SQLite database.
- There is no browser test and no property test.
- No test calls Kraken. The connector and the provider use recorded responses of Kraken.
- A check that depends more on Better Auth or on the host than on our code is a check by hand (see the list below).

| Area | What the tests make sure of |
|---|---|
| Positions | The quantity, the average cost, and the results are correct for fixed sequences of operations. The sequences include a partial sale, a full sale and a new purchase, fees, operations in two accounts, a BUY and a SELL with the same execution time, and a sale of more than the held quantity. The same operations, written in a different sequence, give the same result. Decimal arithmetic is exact, for example 0.1 + 0.2. |
| Value series | The value of each day is correct for a fixed set of operations and prices. A day without a price uses the price before. A position with no price gives no market value, and the totals say that they are incomplete. |
| Writes | Each error and each warning of the table in 7.3 occurs for its case. A write is all or nothing. A warning stops the first call and not the call that accepts it. A second call with the same request id writes nothing and gives the first result. The duplicate check uses the day of the time zone of the user. |
| Activity and undo | A change adds one item with the correct actor. The undo of a write voids its operations and adds an item. The undo of that undo restores them. The open of an item sets its review time. |
| Isolation | For each tool and each action, a second user gets and changes no data of the first user. After the deletion of a user account, no record of that user stays. |
| Sync | A second sync writes nothing. A run continues from the cursor. A run stops while a lock is active. An order with many fills gives one operation. An operation from an agent is adopted. An order in a different currency, or one that fails the validation, is skipped and counted. An error of the connector keeps the old cursor and adds a `Failed` item. |
| Secrets | A stored key is not the plain text, and it decrypts to the original. A value does not decrypt in a different record. No tool result and no trace contains a key. |
| Access | A call to the MCP route without a token gives a 401 status. A job route without the secret gives a 401 status. |
| Full loop | One test. A test agent calls `add_operations`. Then the read functions of the pages give the position, the author, the mark, and the trace of the call. Then an undo removes the operation from the position. |

**CI.** Each pull request runs the lint, the type check, the checks of `STYLE.md` section 16.7, and all the tests.

**Checks by hand.** The team does these checks on the deploy before the demo. They have no automated test.

1. The target agent logs in to the MCP route, and its first tool call creates the agent (see 14, first risk).
2. One sentence in the agent records an operation. The Overview shows it with its author and its mark. The `Undo` button of the Activity item page removes it from the position.
3. After the removal of an agent, a call with its old token gives a 401 status. After a new consent, the agent comes back with the same callsign.
4. A GitHub user who is not in the allowlist cannot create a user account.
5. A page that is not public gives no data without a session.
6. The application stops at the start if a necessary variable is absent.
7. A call above the rate limit gives the correct status.
8. A read of the portfolio updates old prices, and a past day holds the close of the provider.
9. A real read-only Kraken key connects, and a sync writes the trades.

**[Proposal]** The team also evaluates an agent by hand with a small set of sentences and their expected operations. The list of cases is left to the builder.

## 13. Answers to the questions of the judges

| Question | Where the design answers it |
|---|---|
| What problem does it solve, and for whom? | 1 |
| Which stack, and why? | 4 and 11 |
| What does the model do and what does the code do? Why not the reverse? | 5.3. The reverse lets the model give a number that the user sees, which is an anti-goal (2). |
| The data flow of a function: which data, which change, what does the user see? | 7.3 for a write from an agent, 8.1 for the sync, 9.2 for the pages. |
| If the product answers from documents, how do I know that the number is in the document? | The product does not answer from documents. An agent that reads a file writes operations through the checks of 7.3. Each number that the user sees comes from the code (5.3). |
| Where is the loop and who does the final check? | 7.3 and 7.5. The code validates and writes. The human reviews each change of an agent, and can undo it. |
| What is written in the repository for the agent? | The tool descriptions and the `instructions` text of the MCP server (7.1). `AGENTS.md` and `STYLE.md` for the agents that write the code. |
| If I break this line, what stops and how do you know? | The tests and the CI (12). |
| Which steps are fixed and which does the model decide? What does one run cost? | 5.3 and 7.3. The server makes no model call. |
| Where are the keys, and what if a bot finds the link? | 10 |
| What did you put around the model, and what did you remove from it? | Around: the validation, the warnings, the record of the author, the provenance mark, and the undo (7). Removed: the arithmetic and the exchange keys. |
| Show me the table of checks. | 7.3 and 12 |
| What is calculated before and what on demand? | 6.7 and 8.3 |
| In which step is a person necessary? | The OAuth consent (7.2), the entry of the Kraken key (8.1), and the review of a change (7.5). The agent asks the user to accept a warning (7.3), but the server cannot prove that a person accepted (4.2). |
| Where does it fall short, and what comes next? | The non-goals (2) and the later versions (16). |

## 14. Build sequence

The work has three parts. Each part has its own implementation plan.

1. **Core and MCP server.** The application, the validation of the environment, the CI, `AGENTS.md`, the auth with the allowlist, the Sign-in page and the Consent page, the database, the core for agents, activity, accounts, assets, operations, positions, and the value series, the price provider, the price job, the rate limits and the size limits, and the MCP tools without the sync tools.
2. **Dashboard.** The tokens and the components of `STYLE.md`, the other pages of 9.2 without the exchanges block, and the deletion of a user account.
3. **Sync.** The exchange connector, the encryption of the keys, the detection of the base currency from Kraken, the exchanges block of the settings, the sync job, and the sync tools.

**First risk to remove.** Before other work in part 1, make sure that the target agent can log in to a deployed MCP route through Better Auth, and that the token gives the OAuth client. The Better Auth documentation recommends client metadata documents, from the separate package `@better-auth/cimd`. Better Auth does not enable dynamic client registration by itself. If the target agent needs it, the builder enables it in the configuration.

**[Proposal]** The target agents for the tests are Claude Code and the custom connectors of Claude.

## 15. Left to the builder

- The exact names and types of the columns, the format of the identifiers, and the format of the dates in the database.
- The decimal library.
- The limit for the price warning, the maximum of operations in one write, the maximum length of a note, the page size, the rate limits, and the age limit of a stored price.
- The list of the error codes.
- How the core makes a callsign from the name of a client.
- How the removal of an agent revokes its tokens in Better Auth.
- How the Kraken connector gets the closed orders through CCXT, and the number of orders that the detection of the base currency reads.
- The size of a sync page, the life of a sync lock, the timeouts, the number of new tries, and the frequency of the two jobs.
- How a page gets new data without a reload.
- The package manager and the Node.js version.
- The exact text of the tool descriptions, of the `instructions`, and of the activity sentences.
- The list of cases for the evaluation of the agent.

## 16. Later versions

- An agent that operates on our server, for `Ask an agent` in the dashboard.
- Agents that propose a change, with the proposal pattern of `STYLE.md`.
- More exchanges through CCXT, and a price provider for stocks and funds.
- More operation types: dividend, interest, fee, deposit, withdrawal, reward.
- More than one currency, with conversion.
- Target weights, drift, and a rebalancer.
- Performance metrics.
