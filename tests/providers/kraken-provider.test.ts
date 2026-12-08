import { readFileSync } from "node:fs";
import { kraken } from "ccxt";
import { describe, expect, it } from "vitest";
import { createKrakenProvider } from "@/providers/kraken-provider";

// The provider reads the recorded public responses of Kraken (scripts/record-kraken-public.ts).
// No test calls Kraken: the method fetch of CCXT gives the fixture of each URL, and an unknown
// URL throws. The expected values come from the fixture files, read by hand.
const FIXTURES = new URL("../fixtures/kraken/", import.meta.url);
const meta = JSON.parse(readFileSync(new URL("public-meta.json", FIXTURES), "utf8")) as {
  recordedAt: string;
  responses: Record<string, string>; // file -> URL
};

// The time of the record: its UTC day (2026-12-08) is the current day of the fixtures.
const RECORDED_AT = "2026-12-08T17:43:27.665Z";

function replay() {
  // No rate limit: the replay has no server to protect, and the test stays fast.
  const exchange = new kraken({ enableRateLimit: false });
  const fileOf = new Map(Object.entries(meta.responses).map(([file, url]) => [url, file]));
  const urls: string[] = [];
  exchange.fetch = async (url: string) => {
    urls.push(url);
    const file = fileOf.get(url);
    if (file === undefined) throw new Error(`No recorded response for ${url}`);
    return JSON.parse(readFileSync(new URL(file, FIXTURES), "utf8"));
  };
  const provider = createKrakenProvider(exchange, { now: () => new Date(RECORDED_AT) });
  return { provider, urls };
}

describe("the Kraken price provider", () => {
  it("reads the fixtures of the time of the record", () => {
    expect(meta.recordedAt).toBe(RECORDED_AT);
  });

  it("finds the unified symbols, and gives the raw ticker price and the past daily closes as text", async () => {
    const { provider, urls } = replay();

    const found = await provider.searchAssets("btc", "EUR");
    expect(found).toContainEqual({ symbol: "BTC", name: expect.any(String), assetClass: "CRYPTO" });
    expect(found.map((a) => a.symbol)).not.toContain("XBT"); // the code of CCXT, not the id of Kraken
    // R38: Kraken gives no full names, thus a name finds nothing. The alternative codes of Kraken
    // (XBT, the altname of XXBT; XDG, the altname of XXDG) find the unified code.
    expect(await provider.searchAssets("bitcoin", "EUR")).toEqual([]);
    expect(await provider.searchAssets("xbt", "EUR")).toContainEqual({ symbol: "BTC", name: "BTC", assetClass: "CRYPTO" });
    expect((await provider.searchAssets("XXBT", "EUR")).map((a) => a.symbol)).toEqual(["BTC"]);
    expect((await provider.searchAssets("xdg", "EUR")).map((a) => a.symbol)).toContain("DOGE");

    // c[0] of the ticker of XXBTZEUR is "43093.20000"; an amount has no trailing zeros.
    expect(await provider.getCurrentPrice("BTC", "EUR")).toEqual({ price: "43093.2", at: RECORDED_AT });
    expect(await provider.getCurrentPrice("NOPE", "EUR")).toBeNull(); // no market: no call

    const daily = await provider.getDailyPrices("BTC", "EUR", "2026-12-01");
    // The OHLC row 1796083200 (2026-12-01) has the close "54910.0"; the row 1796601600 (2026-12-07) has "43610.5".
    expect(daily[0]).toEqual({ date: "2026-12-01", close: "54910" });
    expect(daily.at(-1)).toEqual({ date: "2026-12-07", close: "43610.5" });
    expect(daily).toHaveLength(7);
    // The row 1796688000 (2026-12-08) was the current day at the record: it is not a past day.
    expect(daily.some((d) => d.date === "2026-12-08")).toBe(false);

    expect(new Set(urls)).toEqual(new Set(Object.values(meta.responses)));
  });
});
