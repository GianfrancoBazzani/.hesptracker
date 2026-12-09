import type { kraken, Market } from "ccxt";
import { parseAmount, type Amount } from "@/core/decimal";
import type { PriceProvider } from "./price-provider";
import { withRetry } from "./retry";

// The interval of the daily OHLC rows of Kraken, in minutes.
const DAILY = 1440;

// The price provider of Kraken (spec 6.2, 8.3). The symbols are the unified codes of CCXT (BTC,
// not XXBT). Each amount comes from the raw strings of the Kraken response, never from a parsed
// number of CCXT: the ticker price is c[0], and the daily close is the fifth element of an OHLC row.
// The clock gives the current UTC day, which is not a past day, and the time of a current price (R8).
export function createKrakenProvider(exchange: kraken, opts: { now?: () => Date } = {}): PriceProvider {
  const now = opts.now ?? (() => new Date());

  // The markets of Kraken by unified symbol ("BTC/EUR"). CCXT loads them one time. If a load
  // fails, CCXT keeps its failed promise, thus the next call asks for a new load (reload: true).
  async function markets(): Promise<Record<string, Market>> {
    if (exchange.markets !== undefined) return exchange.markets;
    return withRetry(() => exchange.loadMarkets(true));
  }

  async function findMarket(symbol: string, currency: string): Promise<Market | undefined> {
    return (await markets())[`${symbol}/${currency}`];
  }

  return {
    source: "KRAKEN",

    // The base codes of the markets whose code has the query, in the currency if one is given.
    // A code is the unified code of CCXT (BTC), or a code of Kraken for it (R38): the asset id
    // (XXBT) and its alternative name (XBT). Kraken gives no full name of an asset: the name is
    // the code, and a name such as "bitcoin" finds nothing.
    async searchAssets(query, currency) {
      const text = query.trim().toLowerCase();
      if (text === "") return [];
      const symbols = new Set<string>();
      for (const market of Object.values(await markets())) {
        if (market === undefined || !market.spot) continue;
        if (currency !== null && market.quote !== currency) continue;
        if (codesOf(exchange, market).some((code) => code.toLowerCase().includes(text))) symbols.add(market.base);
      }
      return [...symbols].sort().map((symbol) => ({ symbol, name: symbol, assetClass: "CRYPTO" as const }));
    },

    async getCurrentPrice(symbol, currency) {
      const market = await findMarket(symbol, currency);
      if (market?.id == null) return null;
      const pair = market.id;
      const response = await withRetry(() => exchange.publicGetTicker({ pair }));
      const ticker = resultOf(response, pair) as { c?: unknown[] } | undefined;
      return { price: toAmount(ticker?.c?.[0], `the ticker price of ${pair}`), at: now().toISOString() };
    },

    // The close of each past UTC day from fromDay. The public OHLC endpoint of Kraken gives the
    // last 720 days: an older day has no price.
    async getDailyPrices(symbol, currency, fromDay) {
      const market = await findMarket(symbol, currency);
      if (market?.id == null) return [];
      const pair = market.id;
      const response = await withRetry(() => exchange.publicGetOHLC({ pair, interval: DAILY }));
      const rows = resultOf(response, pair);
      if (!Array.isArray(rows)) throw new Error(`Kraken gave no OHLC rows for ${pair}.`);
      const today = now().toISOString().slice(0, 10);
      const closes: { date: string; close: Amount }[] = [];
      for (const row of rows as unknown[][]) {
        const date = new Date(Number(row[0]) * 1000).toISOString().slice(0, 10);
        if (date < fromDay || date >= today) continue;
        closes.push({ date, close: toAmount(row[4], `the close of ${pair} on ${date}`) });
      }
      return closes;
    },
  };
}

// The codes of the base asset of a market: the unified code, the asset id of Kraken, and the
// alternative name of Kraken (the field altname of its asset), where CCXT gives them.
// CCXT gives the unified code also as market.baseId; the asset id of Kraken is the id of the
// currency (and market.info.base).
function codesOf(exchange: kraken, market: NonNullable<Market>): string[] {
  const currency = exchange.currencies?.[market.base];
  const codes: unknown[] = [market.base, currency?.id, currency?.info?.altname];
  return codes.filter((code): code is string => typeof code === "string" && code !== "");
}

// The entry of the pair in the result of a public response of Kraken.
function resultOf(response: unknown, pair: string): unknown {
  const result = (response as { result?: Record<string, unknown> } | undefined)?.result;
  return result?.[pair];
}

// A raw decimal string of Kraken, as an amount with no trailing zeros. Anything else is an error:
// the provider never invents a price.
function toAmount(raw: unknown, what: string): Amount {
  const amount = parseAmount(raw, "positive");
  if (amount === null) throw new Error(`Kraken gave ${JSON.stringify(raw)} as ${what}, which is not a positive decimal.`);
  return amount;
}
