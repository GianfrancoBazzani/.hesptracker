// Each error of the core has a stable code and a message that tells the caller the next step
// (spec 5.4). The MCP layer and the dashboard use the same codes.
export const ERROR_CODES = [
  "INVALID_FIELD",
  "ACCOUNT_NOT_FOUND",
  "UNKNOWN_SYMBOL",
  "ASSET_DETAILS_REQUIRED",
  "CURRENCY_MISMATCH",
  "SELL_EXCEEDS_HOLDING",
  "DATE_IN_FUTURE",
  "TOO_MANY_OPERATIONS",
  "POSSIBLE_DUPLICATE",
  "PRICE_FAR_FROM_MARKET",
  "REQUEST_ID_REUSED",
  "NOT_FOUND",
  "ALREADY_VOIDED",
  "NOT_VOIDED",
  "NOT_UNDOABLE",
  "NOTHING_TO_UNDO",
  "CALLSIGN_INVALID",
  "CALLSIGN_TAKEN",
  "BASE_CURRENCY_LOCKED",
  "AGENT_REMOVED",
  "RATE_LIMITED",
  "PROVIDER_UNAVAILABLE",
  "NOT_ALLOWED",
  "INTERNAL",
  // The sync (plan 3).
  "CONNECTOR_AUTH",
  "CONNECTOR_UNAVAILABLE",
  "SYNC_ALREADY_RUNNING",
  "CONNECTION_EXISTS",
  "ACCOUNT_CHOICE_REQUIRED",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export class CoreError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "CoreError";
    this.code = code;
  }
}
