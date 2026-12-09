import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createYahooProvider } from "@/providers/yahoo-provider";

// The provider reads the recorded public responses of Yahoo Finance (scripts/record-yahoo-public.ts).
// No test calls Yahoo Finance: the injected fetch gives the fixture of each URL, and an unknown URL
// throws. The expected values come from the fixture files, read by hand.
const FIXTURES = new URL("../fixtures/yahoo/", import.meta.url);
const meta = JSON.parse(readFileSync(new URL("public-meta.json", FIXTURES), "utf8")) as {
  recordedAt: string;
  responses: Record<string, { url: string; status: number }>;
};

const RECORDED_AT = "2026-12-09T11:55:28.323Z";

function replay() {
  const entryOf = new Map(Object.entries(meta.responses).map(([file, entry]) => [entry.url, { file, status: entry.status }]));
  const urls: string[] = [];
  const fakeFetch: typeof fetch = async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    urls.push(url);
    const entry = entryOf.get(url);
    if (entry === undefined) throw new Error(`No recorded response for ${url}`);
    const body = readFileSync(new URL(entry.file, FIXTURES), "utf8");
    return new Response(body, { status: entry.status, headers: { "content-type": "application/json" } });
  };
  const provider = createYahooProvider({ now: () => new Date(RECORDED_AT), fetch: fakeFetch, retryDelayMs: 0 });
  return { provider, urls };
}

describe("the Yahoo Finance price provider", () => {
  it("reads the fixtures of the time of the record", () => {
    expect(meta.recordedAt).toBe(RECORDED_AT);
  });

  it("searches investable ETFs and stocks, filters out crypto and futures, and returns current and daily prices as exact text", async () => {
    const { provider, urls } = replay();

    const vooMatches = await provider.searchAssets("VOO", "USD");
    expect(vooMatches[0]).toEqual({ symbol: "VOO", name: "Vanguard S&P 500 ETF", assetClass: "ETF" });
    expect(vooMatches.every((m) => m.assetClass === "ETF" || m.assetClass === "STOCK" || m.assetClass === "FUND")).toBe(true);

    // Search for BTC on Yahoo excludes CRYPTOCURRENCY (BTC-USD) and FUTURE (BTC=F), keeping ETFs/equities.
    const btcMatches = await provider.searchAssets("BTC", "USD");
    expect(btcMatches.map((m) => m.symbol)).not.toContain("BTC-USD");
    expect(btcMatches.map((m) => m.symbol)).not.toContain("BTC=F");
    expect(btcMatches).toContainEqual({ symbol: "GBTC", name: "Grayscale Bitcoin Trust ETF", assetClass: "ETF" });
    expect(btcMatches).toContainEqual({ symbol: "BTCC-U.TO", name: "Purpose Bitcoin ETF", assetClass: "STOCK" });

    // The response was fetched the next morning, but regularMarketTime is the previous close.
    expect(await provider.getCurrentPrice("VOO", "USD")).toEqual({
      price: "665.88",
      at: "2026-12-08T21:00:00.000Z",
      name: "Vanguard S&P 500 ETF",
      assetClass: "ETF",
    });

    // Single-currency guard: VOO trades in USD, so asking in EUR gives null.
    expect(await provider.getCurrentPrice("VOO", "EUR")).toBeNull();

    // Unknown symbol (HTTP 404 Not Found): gives null, does not throw.
    expect(await provider.getCurrentPrice("NOPE999999", "USD")).toBeNull();

    // Daily closes of GLD from 2026-12-01 to 2026-12-09 (6 trading days; Dec 5-6 weekend omitted, Dec 9 is today).
    const daily = await provider.getDailyPrices("GLD", "USD", "2026-12-01");
    expect(daily).toHaveLength(6);
    expect(daily[0]).toEqual({ date: "2026-12-01", close: "330.6199951171875" });
    expect(daily.at(-1)).toEqual({ date: "2026-12-08", close: "344.6099853515625" });
    expect(daily.some((d) => d.date === "2026-12-09")).toBe(false);

    // Currency mismatch on daily prices gives empty list.
    expect(await provider.getDailyPrices("GLD", "EUR", "2026-12-01")).toEqual([]);

    expect(new Set(urls)).toEqual(new Set(Object.values(meta.responses).map((r) => r.url)));
  });

  it("fails when a quote has no valid market timestamp", async () => {
    const body = JSON.parse(readFileSync(new URL("public-chart-voo-1d.json", FIXTURES), "utf8"));
    delete body.chart.result[0].meta.regularMarketTime;
    const provider = createYahooProvider({
      fetch: async () => Response.json(body),
    });

    await expect(provider.getCurrentPrice("VOO", "USD")).rejects.toThrow("market time");
  });

  it("retries transient HTTP 429/503 and network errors, but does not retry 404", async () => {
    const validBody = readFileSync(new URL("public-chart-voo-1d.json", FIXTURES), "utf8");
    let attempts = 0;
    const flakyFetch: typeof fetch = async () => {
      attempts += 1;
      if (attempts === 1) throw new TypeError("fetch failed");
      if (attempts === 2) return new Response("rate limited", { status: 429 });
      return new Response(validBody, { status: 200, headers: { "content-type": "application/json" } });
    };
    const provider = createYahooProvider({ now: () => new Date(RECORDED_AT), fetch: flakyFetch, retryDelayMs: 0 });
    expect(await provider.getCurrentPrice("VOO", "USD")).toMatchObject({ price: "665.88" });
    expect(attempts).toBe(3);

    // 404 is returned immediately on attempt 1 as null.
    let notFoundAttempts = 0;
    const missingFetch: typeof fetch = async () => {
      notFoundAttempts += 1;
      return new Response('{"chart":{"result":null,"error":{"code":"Not Found"}}}', { status: 404 });
    };
    const missingProvider = createYahooProvider({ now: () => new Date(RECORDED_AT), fetch: missingFetch, retryDelayMs: 0 });
    expect(await missingProvider.getCurrentPrice("NOPE", "USD")).toBeNull();
    expect(notFoundAttempts).toBe(1);
  });
});
