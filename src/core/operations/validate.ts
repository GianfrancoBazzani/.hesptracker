// The checks of a write of operations (spec 7.3) that need no database: the format of each field,
// the currency, the held quantity of a sale, the duplicate, and the distance from the market price.
// write.ts reads the data that the checks need and calls them.
import { createHash } from "node:crypto";
import type { AssetSource } from "@/providers/price-provider";
import { D, parseAmount, type Amount } from "../decimal";
import type { ErrorCode } from "../errors";
import { MAX_NOTE_LENGTH, PRICE_WARNING_RATIO } from "../limits";
import { computePositions, sortForPositions, type PositionInput } from "../positions";
import { localDay, parseInstant } from "../time";

// An error or a warning of a write. The index is the position of the operation in the call; -1 is
// an issue of the call.
export type Issue = { index: number; code: ErrorCode; message: string };

// An operation whose fields have the correct format, in their normalized form: the symbol and the
// currency in uppercase, each amount with no trailing zeros, the time in UTC.
export type ParsedOperation = {
  accountId: string;
  asset: { source: AssetSource; symbol: string; name: string | null; assetClass: string | null };
  type: "BUY" | "SELL";
  quantity: Amount;
  unitPrice: Amount;
  fee: Amount;
  currency: string;
  executedAt: string;
  note: string | null;
};

// The fields that the duplicate check compares.
export type DuplicateKey = Pick<PositionInput, "accountId" | "assetId" | "type" | "quantity" | "executedAt">;

const CURRENCY_TEXT = /^[A-Za-z]{3,5}$/;
const SYMBOL_TEXT = /^\S+$/;

const AMOUNT_FORM = 'digits and an optional point, at most 18 decimals, with no sign, exponent, comma, or space, for example "0.5"';

// The earliest execution time of an operation: 1970-01-01T00:00:00Z (R37).
const EARLIEST_EXECUTED_AT_MS = 0;

const CALL_AGAIN = "If the user confirms that it is correct, call again with the same operations and acceptWarnings: true.";

// The operation in its normalized form, or the list of its field errors (with no index).
export function parseOperation(
  value: unknown,
): { operation: ParsedOperation } | { issues: Omit<Issue, "index">[] } {
  const issues: Omit<Issue, "index">[] = [];
  const invalid = (message: string) => issues.push({ code: "INVALID_FIELD", message });
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    invalid("Each operation must be an object with accountId, asset, type, quantity, unitPrice, currency, and executedAt.");
    return { issues };
  }
  const input = value as Record<string, unknown>;

  const accountId = typeof input.accountId === "string" && input.accountId !== "" ? input.accountId : null;
  if (accountId === null) invalid("The accountId is absent. Call get_context to get the accounts, or create_account.");

  const asset = parseAsset(input.asset);
  if (asset === null)
    invalid(
      "The asset must have a source (KRAKEN, YAHOO, or MANUAL) and a symbol with no space; a name and an assetClass, if present, must not be empty. Call search_assets to find the source and the symbol.",
    );

  const type = input.type === "BUY" || input.type === "SELL" ? input.type : null;
  if (type === null) invalid("The type must be BUY or SELL. The tracker records no other type.");

  const quantity = parseAmount(input.quantity, "positive");
  if (quantity === null) invalid(`The quantity must be a decimal text above 0: ${AMOUNT_FORM}.`);

  const unitPrice = parseAmount(input.unitPrice, "nonNegative");
  if (unitPrice === null) invalid(`The unitPrice must be a decimal text of 0 or more, the price of one unit: ${AMOUNT_FORM}.`);

  const fee = input.fee === undefined ? "0" : parseAmount(input.fee, "nonNegative");
  if (fee === null) invalid(`The fee must be a decimal text of 0 or more, or absent for 0: ${AMOUNT_FORM}.`);

  const currency = typeof input.currency === "string" && CURRENCY_TEXT.test(input.currency) ? input.currency.toUpperCase() : null;
  if (currency === null) invalid("The currency must be a code of 3 to 5 letters, for example EUR. Call get_context to get the base currency.");

  let executedAt = parseInstant(input.executedAt);
  if (executedAt === null)
    invalid(
      "The executedAt must be an ISO 8601 time with its offset, for example 2026-12-08T14:02:00+01:00. Call get_context to get the current time and the time zone.",
    );
  else if (Date.parse(executedAt) < EARLIEST_EXECUTED_AT_MS) {
    // A time before 1970 is a typo of the year; year 0000 with an offset has no UTC day (R37).
    invalid(`The executedAt ${String(input.executedAt)} is before 1970-01-01T00:00:00Z. Check the year of the operation.`);
    executedAt = null;
  }

  let note: string | null = null;
  if (input.note !== undefined && input.note !== null) {
    if (typeof input.note === "string" && [...input.note].length <= MAX_NOTE_LENGTH) note = input.note;
    else invalid(`The note must be a text of ${MAX_NOTE_LENGTH} characters or less.`);
  }

  if (
    accountId === null ||
    asset === null ||
    type === null ||
    quantity === null ||
    unitPrice === null ||
    fee === null ||
    currency === null ||
    executedAt === null ||
    issues.length > 0
  )
    return { issues };
  return { operation: { accountId, asset, type, quantity, unitPrice, fee, currency, executedAt, note } };
}

function parseAsset(value: unknown): ParsedOperation["asset"] | null {
  if (typeof value !== "object" || value === null) return null;
  const asset = value as Record<string, unknown>;
  if (asset.source !== "KRAKEN" && asset.source !== "YAHOO" && asset.source !== "MANUAL") return null;
  if (typeof asset.symbol !== "string" || !SYMBOL_TEXT.test(asset.symbol)) return null;
  const name = optionalText(asset.name);
  const assetClass = optionalText(asset.assetClass);
  if (name === undefined || assetClass === undefined) return null;
  return { source: asset.source, symbol: asset.symbol.toUpperCase(), name, assetClass };
}

// null if the text is absent, the trimmed text, or undefined if it is present and not a valid text.
function optionalText(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || value.trim() === "") return undefined;
  return value.trim();
}

// The currency check. If the user has no base currency, the currency of the first operation is the
// base currency for the others. Gives the currency of the call and the issues (CURRENCY_MISMATCH).
export function checkCurrencies(
  operations: { index: number; currency: string }[],
  baseCurrency: string | null,
): { currency: string | null; issues: Issue[] } {
  let currency = baseCurrency;
  const issues: Issue[] = [];
  for (const operation of operations) {
    if (currency === null) currency = operation.currency;
    else if (operation.currency !== currency)
      issues.push({
        index: operation.index,
        code: "CURRENCY_MISMATCH",
        message: `The currency ${operation.currency} is not the base currency ${currency}. Each user has one currency: record the operation in ${currency}.`,
      });
  }
  return { currency, issues };
}

// The quantity of the asset that the user holds, across all the accounts, just before the sale.
// `operations` holds the stored operations that are not void first, then the operations of the
// call, and the sale itself (found by identity, not by equal fields). The sequence is the one of
// the positions, thus the check and the calculation agree.
export function heldBeforeSale(sale: PositionInput, operations: PositionInput[]): Amount {
  const sorted = sortForPositions(operations.filter((operation) => operation.assetId === sale.assetId));
  const before = sorted.slice(0, sorted.indexOf(sale));
  return computePositions(before).find((position) => position.assetId === sale.assetId)?.quantity ?? "0";
}

// The message of SELL_EXCEEDS_HOLDING, or null if the held quantity covers the sale.
// The stored sales that the operations of a call make larger than the held quantity: `stored` covers
// such a sale, and `all` (the stored operations with the operations of the call) does not. A sale
// that `stored` already does not cover is not in the result.
export function salesMadeUncovered(stored: PositionInput[], all: PositionInput[]): PositionInput[] {
  const exceeds = (sale: PositionInput, operations: PositionInput[]) => D(sale.quantity).gt(D(heldBeforeSale(sale, operations)));
  return stored.filter((operation) => operation.type === "SELL" && !exceeds(operation, stored) && exceeds(operation, all));
}

export function uncoversLaterSaleMessage(sale: PositionInput, later: PositionInput): string {
  return `With this sale of ${sale.quantity} at ${sale.executedAt}, the stored sale of ${later.quantity} at ${later.executedAt} is larger than the held quantity. Check the date and the quantity of this sale, and list_operations to see if it is already recorded. If it is correct, record the missing purchase first.`;
}

// parseOperation constructs the normalized payload with a fixed key order for every operation.
export function operationRequestFingerprint(operations: ParsedOperation[]): string {
  return createHash("sha256").update(JSON.stringify(operations)).digest("hex");
}

// Older activity items have no fingerprint. Use their original values for fields the sync can
// change and the corresponding operation row for fields the item did not record.
export function sameAsSnapshots(
  inputs: ParsedOperation[],
  snapshots: { type: string; symbol: string; quantity: Amount; unitPrice: Amount; fee: Amount; currency: string; executedAt: string }[],
  rows: { accountId: string; asset: { source: string }; note: string | null }[],
): boolean {
  if (inputs.length !== snapshots.length || rows.length !== snapshots.length) return false;
  return inputs.every((a, index) => {
    const b = snapshots[index];
    const row = rows[index];
    return (
      a.accountId === row.accountId &&
      a.asset.source === row.asset.source &&
      a.note === row.note &&
      a.type === b.type &&
      a.asset.symbol === b.symbol &&
      a.quantity === b.quantity &&
      a.unitPrice === b.unitPrice &&
      a.fee === b.fee &&
      a.currency === b.currency &&
      a.executedAt === b.executedAt
    );
  });
}

export function sellExceedsHolding(sale: PositionInput, held: Amount): string | null {
  if (!D(sale.quantity).gt(D(held))) return null;
  return `At ${sale.executedAt} the user holds ${held} of this asset, less than the sale of ${sale.quantity}. Record the missing purchase first.`;
}

// True if the two operations have the same account, asset, type, and quantity (by value), on the
// same day of the time zone of the user (UTC if the user has none).
export function isPossibleDuplicate(a: DuplicateKey, b: DuplicateKey, timeZone: string | null): boolean {
  return (
    a.accountId === b.accountId &&
    a.assetId === b.assetId &&
    a.type === b.type &&
    D(a.quantity).eq(D(b.quantity)) &&
    localDay(a.executedAt, timeZone) === localDay(b.executedAt, timeZone)
  );
}

export function duplicateMessage(day: string): string {
  return `An operation with the same account, asset, type, and quantity exists on ${day}. Ask the user if this is a different operation. ${CALL_AGAIN}`;
}

// True if the unit price is more than PRICE_WARNING_RATIO times the close, or less than the close
// divided by it. A close of 0 gives no warning.
export function isFarFromMarket(unitPrice: Amount, close: Amount): boolean {
  const market = D(close);
  if (market.lte(0)) return false;
  const price = D(unitPrice);
  return price.gt(market.times(PRICE_WARNING_RATIO)) || price.lt(market.div(PRICE_WARNING_RATIO));
}

export function farFromMarketMessage(unitPrice: Amount, close: Amount, currency: string, day: string): string {
  return `The unit price ${unitPrice} ${currency} is far from the market close ${close} ${currency} of ${day}. Check that it is the price of one unit, not the total. ${CALL_AGAIN}`;
}

// The external id of an operation of the sync: the order id of the exchange (spec 8.1, step 6). A
// text that is not empty, or null. The pair (account, external id) makes a second sync write nothing.
export function parseExternalId(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}
