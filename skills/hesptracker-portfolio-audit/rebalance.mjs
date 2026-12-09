// The rebalancing amounts of the skill hesptracker-portfolio-audit.
//
// The agent of the user runs it with the values of get_allocation, the prices of get_portfolio, and
// the target weights of the strategy:
//   node rebalance.mjs '{"currency":"EUR","mode":"FULL","cash":"0","assets":[{"symbol":"BTC","value":"4880.00","price":"80000","target":"10"}, ...]}'
// It prints, for each asset, the operation (BUY, SELL, NONE), the amount in money, and the units at the
// price of the tracker. The model computes none of these numbers: this function does (AGENTS.md, rule 1).
//
// An asset has a target weight ("target": "75") or a fixed amount ("amount": "10000"), for example money
// for a house on a firm date. An asset with a fixed amount gets that amount; the rest of the total is split
// by the target weights of the other assets, which add up to 100.
//
// Modes:
// - FULL: the buys and the sales that bring each asset to its target weight of (the values + cash).
// - NO_SELL: no sale. The new money (cash) goes only to the assets with a target weight that are below their
//   target, in proportion to the part that each one misses. The target weights apply to the values of those
//   assets + cash: a fixed amount is a reserve that a sale fills, and it gets no contribution. The rounded
//   buys add up to the cash exactly.
//
// The arithmetic is exact: each amount is a BigInt with 20 decimals. No dependency, so the script runs in
// the folder of the skill with Node.js only.

import { pathToFileURL } from "node:url";

const DECIMALS = 20n;
const SCALE = 10n ** DECIMALS;
const HUNDRED = 100n * SCALE;
const DECIMAL = /^\d+(\.\d+)?$/;

// "12.5" → 12.5 × 10^20, as a BigInt. Only a non-negative decimal string: no number, no exponent.
function parse(text, field) {
  if (typeof text !== "string" || !DECIMAL.test(text)) {
    throw new Error(`${field} must be a decimal string, for example "12.50", not ${JSON.stringify(text)}.`);
  }
  const [whole, fraction = ""] = text.split(".");
  if (BigInt(fraction.length) > DECIMALS) throw new Error(`${field} has more than ${DECIMALS} decimals.`);
  return BigInt(whole) * SCALE + BigInt(fraction.padEnd(Number(DECIMALS), "0"));
}

const mul = (a, b) => (a * b) / SCALE;
const div = (a, b) => (a * SCALE) / b;
const abs = (a) => (a < 0n ? -a : a);

// A non-negative scaled value, rounded to `places` decimals: HALF_UP for money and weights, DOWN for units
// (an order never buys more units than the amount pays for).
function round(value, places, mode) {
  const unit = 10n ** (DECIMALS - BigInt(places));
  let q = value / unit;
  if (mode === "HALF_UP" && (value % unit) * 2n >= unit) q += 1n;
  return q * unit;
}

// A scaled value as text with `places` decimals.
function format(value, places) {
  const unit = 10n ** (DECIMALS - BigInt(places));
  const digits = (value / unit).toString().padStart(places + 1, "0");
  return places === 0 ? digits : `${digits.slice(0, -places)}.${digits.slice(-places)}`;
}

// Units with at most 8 decimals, without the zeros at the end: "0.03600000" → "0.036".
function formatUnits(value) {
  return format(round(value, 8, "DOWN"), 8).replace(/\.?0+$/, "") || "0";
}

export function rebalance(input) {
  const { currency, assets } = input ?? {};
  const mode = input?.mode ?? "FULL";
  if (typeof currency !== "string" || currency === "") throw new Error("currency must be the base currency of get_context.");
  if (mode !== "FULL" && mode !== "NO_SELL") throw new Error('mode must be "FULL" or "NO_SELL".');
  if (!Array.isArray(assets) || assets.length === 0) throw new Error("assets must list each asset of the strategy and each held asset.");
  const cash = parse(input.cash ?? "0", "cash");

  const rows = assets.map((a, i) => {
    const name = typeof a?.symbol === "string" && a.symbol ? a.symbol : `assets[${i}]`;
    const price = a.price === null || a.price === undefined ? null : parse(a.price, `${name}.price`);
    if (price === 0n) throw new Error(`${name}.price must be more than 0, or null if the tracker gives no price.`);
    const hasTarget = a.target !== undefined && a.target !== null;
    const hasAmount = a.amount !== undefined && a.amount !== null;
    if (hasTarget === hasAmount) throw new Error(`${name} must have a target or an amount, not both and not none.`);
    return {
      symbol: name,
      value: parse(a.value, `${name}.value`),
      price,
      target: hasTarget ? parse(a.target, `${name}.target`) : null,
      fixed: hasAmount ? parse(a.amount, `${name}.amount`) : null,
    };
  });
  const symbols = new Set(rows.map((r) => r.symbol));
  if (symbols.size !== rows.length) throw new Error("Each symbol must be in assets once.");

  const targets = rows.reduce((sum, r) => sum + (r.target ?? 0n), 0n);
  if (targets !== HUNDRED) {
    throw new Error(
      `The target weights add up to ${format(targets, 2)}, not 100. Give a target of "0" for a held asset that is not in the strategy. An asset with a fixed amount has no target weight.`,
    );
  }

  const held = rows.reduce((sum, r) => sum + r.value, 0n);
  const total = held + cash;
  if (total === 0n) throw new Error("The values and the cash are all 0: there is nothing to rebalance.");

  const fixed = rows.reduce((sum, r) => sum + (r.fixed ?? 0n), 0n);
  if (mode === "FULL" && fixed > total) {
    throw new Error(`The fixed amounts (${format(round(fixed, 2, "HALF_UP"), 2)}) are more than the total (${format(round(total, 2, "HALF_UP"), 2)}).`);
  }
  // The money that the target weights split: in FULL, the total less the fixed amounts; in NO_SELL, the
  // values of the assets with a target weight + cash.
  const weighted = rows.reduce((sum, r) => sum + (r.fixed === null ? r.value : 0n), 0n);
  const rest = mode === "FULL" ? total - fixed : weighted + cash;
  const planned = rows.map((r) => ({ ...r, targetValue: r.fixed ?? div(mul(rest, r.target), HUNDRED) }));
  const amounts = mode === "FULL" ? fullAmounts(planned) : noSellAmounts(planned, cash);

  return {
    currency,
    mode,
    cash: format(cash, 2),
    total: format(round(total, 2, "HALF_UP"), 2),
    rows: planned.map((r, i) => {
      const { operation, amount } = amounts[i];
      return {
        symbol: r.symbol,
        value: format(round(r.value, 2, "HALF_UP"), 2),
        weightNow: held === 0n ? "0.00" : format(round(div(r.value * 100n, held), 2, "HALF_UP"), 2),
        target: r.target === null ? null : format(r.target, 2).replace(/\.00$/, ""),
        fixedAmount: r.fixed === null ? null : format(round(r.fixed, 2, "HALF_UP"), 2),
        targetValue: format(round(r.targetValue, 2, "HALF_UP"), 2),
        operation,
        amount: format(amount, 2),
        units: r.price === null ? null : formatUnits(div(amount, r.price)),
      };
    }),
  };
}

// FULL: each asset moves to its target value. A difference that rounds to 0.00 is no operation.
function fullAmounts(rows) {
  return rows.map((r) => {
    const delta = r.targetValue - r.value;
    const amount = round(abs(delta), 2, "HALF_UP");
    if (amount === 0n) return { operation: "NONE", amount: 0n };
    return { operation: delta > 0n ? "BUY" : "SELL", amount };
  });
}

// NO_SELL: the cash goes to the assets below their target, each in proportion to the part that it misses.
// The rounding difference goes to the asset that misses the most, so that the buys add up to the cash.
function noSellAmounts(rows, cash) {
  const missing = rows.map((r) => (r.fixed === null && r.targetValue > r.value ? r.targetValue - r.value : 0n));
  const allMissing = missing.reduce((sum, m) => sum + m, 0n);
  if (cash === 0n || allMissing === 0n) return rows.map(() => ({ operation: "NONE", amount: 0n }));

  const buys = missing.map((m) => round(div(mul(cash, m), allMissing), 2, "HALF_UP"));
  const largest = missing.indexOf(missing.reduce((a, b) => (b > a ? b : a)));
  buys[largest] += round(cash, 2, "HALF_UP") - buys.reduce((sum, b) => sum + b, 0n);
  return buys.map((amount) => ({ operation: amount > 0n ? "BUY" : "NONE", amount }));
}

// The text that the agent copies into the audit, as the script gives it.
function table(result) {
  const modeText = result.mode === "FULL" ? "FULL (buys and sales)" : `NO_SELL (new money ${result.cash} ${result.currency} only, no sale)`;
  const lines = [
    `Rebalance in ${result.currency}. Mode: ${modeText}. Total with the new money: ${result.total}.`,
    "",
    "| Asset | Value now | Weight now | Target | Target value | Operation | Amount | Units at the price of the tracker |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...result.rows.map(
      (r) =>
        `| ${r.symbol} | ${r.value} | ${r.weightNow} % | ${r.target === null ? `${r.fixedAmount} (fixed amount)` : `${r.target} %`} | ${r.targetValue} | ${r.operation} | ${r.amount} | ${r.units ?? "unknown: no price in the tracker"} |`,
    ),
    "",
    "Computed by rebalance.mjs from the values of get_allocation and the prices of get_portfolio. The units are at the price of the tracker: the price of the order will be different.",
  ];
  return lines.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(table(rebalance(JSON.parse(process.argv[2] ?? ""))));
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}
