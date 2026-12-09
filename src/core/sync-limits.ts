// The limits of the sync (plan 3; spec, section 15). The calls to Kraken also use PROVIDER_TIMEOUT_MS
// and PROVIDER_TRIES of limits.ts.

// One page of Kraken ClosedOrders holds 50 orders: SYNC_PAGE_SIZE must be 50.
export const SYNC_PAGE_SIZE = 50;
// A lock older than this is the lock of a run that stopped: a new run can start.
export const SYNC_LOCK_MS = 5 * 60 * 1000;
// The time of one sync call (sync_now, the Settings page, or the job for all the connections).
export const SYNC_BUDGET_MS = 45 * 1000;
// The recent orders that the detection of the base currency reads when a connection is added.
export const BASE_CURRENCY_SAMPLE = 50;

// The quote currencies of the orders of an exchange that can become the base currency of a user
// (spec 6.4). A crypto quote, for example BTC or USDT, cannot: the base currency locks after the
// first operation, and the user would then see the value of the portfolio in that coin.
const FIAT_CURRENCIES = new Set(["EUR", "USD", "GBP", "CHF", "CAD", "AUD", "JPY"]);

export function isFiatCurrency(code: string): boolean {
  return FIAT_CURRENCIES.has(code.toUpperCase());
}
