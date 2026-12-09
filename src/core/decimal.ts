import Decimal from "decimal.js";

// An exact decimal as text, for example "0.5" or "41000.25": in the database, in the tool inputs,
// and in the results. Never an exponent. The number type of JavaScript never holds an amount.
export type Amount = string;

export type { Decimal };

// The maximum number of decimals of an amount in a result and in an input.
const AMOUNT_DECIMALS = 18;

// The core does all the arithmetic with this constructor: 40 significant digits keep each step
// exact enough for 18 decimals in the result.
const Dec = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

// An input amount: digits, and an optional point with digits. No sign, no exponent, no space, no comma.
const AMOUNT_TEXT = /^\d{1,18}(\.\d{1,18})?$/;

export function D(value: Amount): Decimal {
  return new Dec(value);
}

// The text of a result: 18 decimals at most, rounded half up, with no trailing zeros and no exponent.
export function toAmount(d: Decimal): Amount {
  const text = d.toFixed(AMOUNT_DECIMALS, Decimal.ROUND_HALF_UP).replace(/\.?0+$/, "");
  return text === "-0" ? "0" : text;
}

// Gives the normalized amount, or null if the input is not a valid amount for the rule.
// "positive" refuses zero (a quantity); "nonNegative" accepts it (a unit price, a fee).
export function parseAmount(text: unknown, rule: "positive" | "nonNegative"): Amount | null {
  if (typeof text !== "string" || !AMOUNT_TEXT.test(text)) return null;
  const value = D(text);
  if (rule === "positive" && value.isZero()) return null;
  return toAmount(value);
}

// An amount for the text of a tool, which an agent reads to the user: rounded half up to `decimals`
// decimals, so that the agent does not round. A structured result always holds the exact amount.
export function roundAmount(amount: Amount, decimals: number): Amount {
  return toAmount(D(amount).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP));
}
