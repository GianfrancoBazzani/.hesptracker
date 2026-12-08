import { beforeEach, describe, expect, it } from "vitest";
import { searchAssets } from "@/core";
import { resolveKrakenAsset } from "@/core/assets";
import { ensureDailyPrices } from "@/core/prices";
import { rawQuery } from "@/db/raw";
import { makeTestDeps, makeUser, seedPrice, type TestDeps } from "../helpers";

// The catalogue fills on demand, a MANUAL asset is visible to its owner only, and the stored
// prices come from the provider. The clock is at 2026-12-08T10:00:00Z.
describe("the asset catalogue and the stored prices", () => {
  let deps: TestDeps;

  beforeEach(async () => {
    deps = await makeTestDeps();
  });

  // The stored closes of an asset in a currency, by day.
  async function storedCloses(assetId: string, currency: string): Promise<Record<string, string>> {
    const rows = await rawQuery(deps.db, "SELECT date, close FROM price WHERE asset_id = ? AND currency = ? ORDER BY date", [
      assetId,
      currency,
    ]);
    return Object.fromEntries(rows.map((r) => [r.date, r.close]));
  }

  async function idOf(symbol: string): Promise<string> {
    const result = await resolveKrakenAsset(deps, symbol, "EUR");
    if (!("id" in result)) throw new Error(`${symbol} is not known`);
    return result.id;
  }

  it("resolves a KRAKEN symbol through the catalogue first, then through the provider", async () => {
    expect(await resolveKrakenAsset(deps, "btc", "EUR")).toEqual({ id: expect.any(String) });
    expect(await rawQuery(deps.db, "SELECT source, symbol, name, asset_class, owner_user_id FROM asset")).toEqual([
      { source: "KRAKEN", symbol: "BTC", name: "Bitcoin", asset_class: "CRYPTO", owner_user_id: null },
    ]);
    expect(await resolveKrakenAsset(deps, "NOPE", "EUR")).toEqual({ code: "UNKNOWN_SYMBOL" });

    deps.prices.failAll();
    const calls = deps.prices.calls.length;
    expect(await resolveKrakenAsset(deps, "BTC", "EUR")).toEqual({ id: expect.any(String) }); // in the catalogue: no call
    expect(deps.prices.calls.length).toBe(calls);
    // The core cannot know if the symbol is correct: an error, not UNKNOWN_SYMBOL.
    await expect(resolveKrakenAsset(deps, "ETH", "EUR")).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    expect(await rawQuery(deps.db, "SELECT symbol FROM asset WHERE symbol = 'ETH'")).toEqual([]);
  });

  it("stores the past daily closes and the current price, and logs a failure of the provider", async () => {
    const btcId = await idOf("BTC");
    const ethId = await idOf("ETH");

    // The fake gives also the current day: it is not a past day, thus it is not written as a close.
    deps.prices.daily("BTC", "EUR", { "2026-12-05": "47000", "2026-12-06": "48000", "2026-12-08": "1" });
    await ensureDailyPrices(deps, btcId, "EUR", "2026-12-05");
    expect(await storedCloses(btcId, "EUR")).toEqual({ "2026-12-05": "47000", "2026-12-06": "48000" });

    const n = deps.prices.calls.length;
    await ensureDailyPrices(deps, btcId, "EUR", "2026-12-06");
    expect(deps.prices.calls.length).toBe(n); // a stored row is on or before the day: no call

    deps.prices.current("BTC", "EUR", "50000");
    await ensureDailyPrices(deps, btcId, "EUR", "2026-12-08");
    expect((await storedCloses(btcId, "EUR"))["2026-12-08"]).toBe("50000"); // the current day gets the current price

    // The row of the current day is new: no call. After PRICE_MAX_AGE_MS (15 minutes) it is old.
    deps.prices.current("BTC", "EUR", "51000");
    deps.clock.set("2026-12-08T10:15:00.000Z");
    await ensureDailyPrices(deps, btcId, "EUR", "2026-12-08");
    expect((await storedCloses(btcId, "EUR"))["2026-12-08"]).toBe("50000");
    deps.clock.set("2026-12-08T10:15:00.001Z");
    await ensureDailyPrices(deps, btcId, "EUR", "2026-12-08");
    expect((await storedCloses(btcId, "EUR"))["2026-12-08"]).toBe("51000");

    // seedPrice writes a complete past day of the asset that it finds: one hour after the end of the day.
    await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date: "2026-12-03", close: "45000" });
    expect(await rawQuery(deps.db, "SELECT asset_id, fetched_at FROM price WHERE date = '2026-12-03'")).toEqual([
      { asset_id: btcId, fetched_at: "2026-12-04T01:00:00.000Z" },
    ]);

    deps.prices.failAll();
    await ensureDailyPrices(deps, ethId, "EUR", "2026-12-01"); // no throw
    expect(await storedCloses(ethId, "EUR")).toEqual({});
    expect(deps.logLines.map((line) => JSON.parse(line))).toContainEqual(
      expect.objectContaining({ level: "error", assetId: ethId, symbol: "ETH", currency: "EUR" }),
    );
  });

  it("searches the catalogue first, then the provider, and shows a MANUAL asset to its owner only", async () => {
    const userA = await makeUser(deps);
    const userB = await makeUser(deps);
    await rawQuery(
      deps.db,
      "INSERT INTO asset (id, source, symbol, name, asset_class, owner_user_id) VALUES ('acme', 'MANUAL', 'ACME', 'Acme Inc', 'STOCK', ?)",
      [userB.userId],
    );

    expect(await searchAssets(deps, userA.human, { query: "acme" })).toEqual([]); // the MANUAL asset ACME of user B is not visible
    expect(await searchAssets(deps, userB.human, { query: "acme" })).toMatchObject([{ source: "MANUAL", symbol: "ACME" }]);

    // BTC is in the catalogue and also a match of the provider: it is in the result one time.
    await idOf("BTC");
    await rawQuery(deps.db, "UPDATE asset SET name = 'Bitcoin (catalogue)' WHERE symbol = 'BTC'");
    expect(await searchAssets(deps, userA.human, { query: "btc" })).toEqual([
      { source: "KRAKEN", symbol: "BTC", name: "Bitcoin (catalogue)", assetClass: "CRYPTO" },
    ]);
    expect(await searchAssets(deps, userA.human, { query: "eth" })).toEqual([
      { source: "KRAKEN", symbol: "ETH", name: "Ethereum", assetClass: "CRYPTO" },
    ]);

    // A failure of the provider gives the matches of the catalogue only.
    deps.prices.failAll();
    expect(await searchAssets(deps, userA.human, { query: "t" })).toEqual([
      { source: "KRAKEN", symbol: "BTC", name: "Bitcoin (catalogue)", assetClass: "CRYPTO" },
    ]);
  });
});
