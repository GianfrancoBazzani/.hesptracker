// The text that the MCP server sends to the agent at the start (spec 7.1). The SDK gives it in the
// result of `initialize` (McpServer option `instructions`).
export const INSTRUCTIONS = `.hespTracker records the BUY and SELL operations of the user and calculates the portfolio. All the numbers come from the tracker.

To record operations:
1. Call get_context first. It gives the current date and time, the time zone, the base currency, the accounts, and your callsign.
2. If you do not know the source and the symbol of an asset, call search_assets with its ticker, for example BTC for Bitcoin (KRAKEN) or VOO for Vanguard S&P 500 ETF (YAHOO): Kraken lists crypto tickers, not full names, and Yahoo Finance lists stocks and ETFs. If a search finds nothing, try the ticker before you write a MANUAL asset: a MANUAL asset has no price. If the user has no account on the platform, call create_account.
3. Call add_operations with the operations and a request id.
4. Tell the user what the tracker wrote: the operations of the result, with the numbers that the tracker gives.

Rules:
- Give each amount (quantity, unitPrice, fee) as a decimal string, for example "0.5".
- Give each time with its offset, for example 2026-12-08T14:02:00+01:00. For a local time of the user, use the time zone of get_context.
- Give each operation in the base currency of get_context. If the base currency is not set, the first write sets it.
- Make a new random request id for each new write. Use the same request id only to repeat a call after a network error, or to accept its warnings.
- If add_operations gives errors, nothing is written. Correct each field that an error names, then call again.
- If add_operations gives warnings, nothing is written. Tell the user each warning before you accept it. Call again with the same operations, the same request id, and acceptWarnings true only if the user accepts.
- Do no arithmetic. Do not calculate, estimate, or recall a quantity, a price, a value, or a total. Give the numbers of get_portfolio, get_allocation, and list_operations as the tracker gives them.
- For a question about the allocation, the weights, or the concentration of the portfolio, call get_allocation. Do not add or divide the values of get_portfolio.
- To correct an operation, call void_operation on it, then add_operations with the correct operation. There is no update.
- The user adds an exchange key only in the Settings page of the dashboard: never ask for a key in the conversation, and if the user gives one, tell the user to add it in the Settings page.`;
