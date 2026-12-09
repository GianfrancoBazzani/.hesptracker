import { D, parseAmount, toAmount, type Amount } from "@/core/decimal";
import { PROVIDER_TIMEOUT_MS, PROVIDER_TRIES } from "@/core/limits";
import type { PriceProvider } from "./price-provider";

const BASE = "https://query1.finance.yahoo.com";
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; hespTracker/0.1)",
  Accept: "application/json",
};
const BACKOFF_MS = 250;

// Supported investable quote types from Yahoo Finance, mapped to tracker asset classes.
// Crypto stays on Kraken; indices, futures, currencies, and options are excluded from search.
const QUOTE_TYPE_CLASS: Record<string, string> = {
  EQUITY: "STOCK",
  ETF: "ETF",
  MUTUALFUND: "FUND",
};

type YahooSearchQuote = {
  symbol?: unknown;
  shortname?: unknown;
  longname?: unknown;
  quoteType?: unknown;
  isYahooFinance?: unknown;
};

type YahooSearchResponse = { quotes?: YahooSearchQuote[] };

type YahooChartMeta = {
  currency?: unknown;
  regularMarketPrice?: unknown;
  regularMarketTime?: unknown;
  longName?: unknown;
  shortName?: unknown;
  instrumentType?: unknown;
};

type YahooChartResponse = {
  chart?: {
    result?: {
      meta?: YahooChartMeta;
      timestamp?: unknown[];
      indicators?: { quote?: { close?: unknown[] }[] };
    }[] | null;
    error?: { code?: unknown; description?: unknown } | null;
  };
};

class RetryableHttpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RetryableHttpError";
  }
}

// The price provider of Yahoo Finance for stocks, ETFs, and mutual funds. No API key is needed.
// Each price is converted from the JSON number of Yahoo into an exact decimal string at this
// boundary, never held as a JavaScript number in the core. The single-currency rule is enforced
// by comparing meta.currency with the requested currency.
export function createYahooProvider(
  opts: { now?: () => Date; fetch?: typeof fetch; retryDelayMs?: number } = {},
): PriceProvider {
  const now = opts.now ?? (() => new Date());
  const fetchFn = opts.fetch ?? globalThis.fetch;
  const retryDelayMs = opts.retryDelayMs ?? BACKOFF_MS;

  async function fetchJson<T>(url: string, allow404: boolean): Promise<T | null> {
    for (let attempt = 1; ; attempt++) {
      try {
        const response = await fetchFn(url, {
          headers: HEADERS,
          signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
        });
        if (allow404 && response.status === 404) return null;
        if (response.status === 429 || response.status >= 500) {
          throw new RetryableHttpError(`Yahoo Finance gave HTTP ${response.status} for ${url}.`);
        }
        if (!response.ok) {
          throw new Error(`Yahoo Finance gave HTTP ${response.status} for ${url}.`);
        }
        return (await response.json()) as T;
      } catch (error) {
        const retryable =
          error instanceof RetryableHttpError ||
          error instanceof TypeError ||
          (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError"));
        if (!retryable || attempt >= PROVIDER_TRIES) throw error;
        if (retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs * attempt));
      }
    }
  }

  return {
    source: "YAHOO",

    async searchAssets(query) {
      const text = query.trim();
      if (text === "") return [];
      const url = `${BASE}/v1/finance/search?q=${encodeURIComponent(text)}&quotesCount=8&newsCount=0`;
      const data = await fetchJson<YahooSearchResponse>(url, false);
      const quotes = Array.isArray(data?.quotes) ? data.quotes : [];
      const seen = new Set<string>();
      const matches: { symbol: string; name: string; assetClass: string }[] = [];
      for (const quote of quotes) {
        if (quote.isYahooFinance === false) continue;
        if (typeof quote.symbol !== "string" || quote.symbol === "" || /\s/.test(quote.symbol)) continue;
        const assetClass = typeof quote.quoteType === "string" ? QUOTE_TYPE_CLASS[quote.quoteType] : undefined;
        if (assetClass === undefined) continue;
        const symbol = quote.symbol.toUpperCase();
        if (seen.has(symbol)) continue;
        seen.add(symbol);
        const name = firstText(quote.longname, quote.shortname) ?? symbol;
        matches.push({ symbol, name, assetClass });
      }
      return matches;
    },

    async getCurrentPrice(symbol, currency) {
      const url = `${BASE}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`;
      const data = await fetchJson<YahooChartResponse>(url, true);
      const entry = chartResultOf(data);
      if (entry === null) return null;
      const meta = entry.meta;
      if (typeof meta?.currency !== "string" || meta.currency.toUpperCase() !== currency.toUpperCase()) return null;
      const price = numberToAmount(meta.regularMarketPrice, `the current price of ${symbol}`);
      const marketTime = typeof meta.regularMarketTime === "number" ? meta.regularMarketTime : NaN;
      const observedAt = new Date(marketTime * 1000);
      if (marketTime <= 0 || !Number.isFinite(observedAt.getTime())) {
        throw new Error(`Yahoo Finance gave no valid market time for ${symbol}.`);
      }
      const name = firstText(meta.longName, meta.shortName) ?? symbol;
      const assetClass =
        (typeof meta.instrumentType === "string" ? QUOTE_TYPE_CLASS[meta.instrumentType] : undefined) ?? "STOCK";
      return { price, at: observedAt.toISOString(), name, assetClass };
    },

    async getDailyPrices(symbol, currency, fromDay) {
      const today = now().toISOString().slice(0, 10);
      const period1 = Math.floor(Date.parse(`${fromDay}T00:00:00.000Z`) / 1000);
      const period2 = Math.floor(Date.parse(`${today}T00:00:00.000Z`) / 1000);
      if (!Number.isFinite(period1) || !Number.isFinite(period2) || period1 >= period2) return [];
      const url = `${BASE}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&period1=${period1}&period2=${period2}`;
      const data = await fetchJson<YahooChartResponse>(url, true);
      const entry = chartResultOf(data);
      if (entry === null) return [];
      const meta = entry.meta;
      if (typeof meta?.currency !== "string" || meta.currency.toUpperCase() !== currency.toUpperCase()) return [];

      const timestamps = Array.isArray(entry.timestamp) ? entry.timestamp : [];
      const rawCloses = entry.indicators?.quote?.[0]?.close;
      const closes = Array.isArray(rawCloses) ? rawCloses : [];
      const byDay = new Map<string, Amount>();
      for (let i = 0; i < timestamps.length; i++) {
        const ts = timestamps[i];
        const rawClose = closes[i];
        if (typeof ts !== "number" || !Number.isFinite(ts) || rawClose === null || rawClose === undefined) continue;
        const date = new Date(ts * 1000).toISOString().slice(0, 10);
        if (date < fromDay || date >= today) continue;
        byDay.set(date, numberToAmount(rawClose, `the close of ${symbol} on ${date}`));
      }
      return [...byDay.entries()]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([date, close]) => ({ date, close }));
    },
  };
}

function chartResultOf(data: YahooChartResponse | null) {
  if (data === null) return null;
  if (data.chart?.error?.code === "Not Found") return null;
  const results = data.chart?.result;
  if (!Array.isArray(results) || results.length === 0 || results[0] === undefined) return null;
  return results[0];
}

function firstText(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return null;
}

// Converts a positive finite JSON number from Yahoo Finance into an exact decimal string without
// exponents or trailing zeros. Anything else throws: the provider never invents a price.
function numberToAmount(raw: unknown, what: string): Amount {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    throw new Error(`Yahoo Finance gave ${JSON.stringify(raw)} as ${what}, which is not a positive number.`);
  }
  const amount = parseAmount(toAmount(D(String(raw))), "positive");
  if (amount === null) {
    throw new Error(`Yahoo Finance gave ${JSON.stringify(raw)} as ${what}, which is not a valid positive decimal.`);
  }
  return amount;
}
