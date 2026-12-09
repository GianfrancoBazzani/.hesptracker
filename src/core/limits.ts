// The limits of the first version (spec, section 15).

// The operations of one add_operations call.
export const MAX_OPERATIONS_PER_WRITE = 100;
// The characters of the note of an operation.
export const MAX_NOTE_LENGTH = 500;
// The items of one page of a list.
export const PAGE_SIZE_DEFAULT = 50;
export const PAGE_SIZE_MAX = 100;
// A current price older than this is stale.
export const PRICE_MAX_AGE_MS = 15 * 60 * 1000;
// A unit price more than this ratio above or below the stored market price of its day gives a warning.
export const PRICE_WARNING_RATIO = 2;
// The MCP calls in MCP_RATE_WINDOW_MS for each user and agent.
export const MCP_RATE_LIMIT = 60;
export const MCP_RATE_WINDOW_MS = 60 * 1000;
// The total time of the price update of a read (getPortfolio, getPosition). The pairs that it does
// not update in this time keep their stored prices, which the read shows as stale (R36). The price
// job has no budget.
export const READ_REFRESH_BUDGET_MS = 3000;
// One call to the price provider, and the tries of a call that fails with a network error.
export const PROVIDER_TIMEOUT_MS = 10000;
export const PROVIDER_TRIES = 3;

// The rows of one list of the allocation that a block shows. A longer list also gives the row
// `Other`: the sum of the rows after row ALLOCATION_ROWS - 1.
export const ALLOCATION_ROWS = 8;
