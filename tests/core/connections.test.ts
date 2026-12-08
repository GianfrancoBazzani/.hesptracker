import { describe, expect, it } from "vitest";
import { detectBaseCurrency } from "@/core/connections";
import { k } from "../sync-helpers";

// PROVISIONAL: plan 3 Task 4 adds the tests of addConnection, removeConnection, and listConnections
// to this file when the database and the write path of plan 1 are merged.
describe("detection of the base currency", () => {
  it("gives the most frequent quote currency; with an equal count, the quote of the most recent order", () => {
    expect(detectBaseCurrency([k("a", "BTC", "EUR", "BUY", "1"), k("b", "BTC", "USD", "BUY", "1"), k("c", "ETH", "EUR", "BUY", "1")])).toBe("EUR");
    expect(detectBaseCurrency([k("a", "BTC", "EUR", "BUY", "1", "2026-12-01T00:00:00Z"), k("b", "BTC", "USDT", "BUY", "1", "2026-12-02T00:00:00Z")])).toBe("USDT");
    expect(detectBaseCurrency([k("b", "BTC", "USDT", "BUY", "1", "2026-12-02T00:00:00Z"), k("a", "BTC", "EUR", "BUY", "1", "2026-12-01T00:00:00Z")])).toBe("USDT"); // not the sequence of the list
    expect(detectBaseCurrency([])).toBeNull();
    // an order on a pair that the connector does not know has no quote: it does not count
    const unknown = { ...k("u", "XBTGBP", "", "BUY", "1"), unsupported: "unknown pair" };
    expect(detectBaseCurrency([k("a", "BTC", "EUR", "BUY", "1"), unknown, { ...unknown, externalId: "v" }])).toBe("EUR");
    expect(detectBaseCurrency([unknown])).toBeNull();
  });
});
