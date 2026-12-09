import { readFileSync } from "node:fs";
import { NetworkError } from "ccxt";
import { describe, expect, it, vi } from "vitest";
import { createKrakenConnector } from "@/connectors/kraken-connector";
import type { Credentials } from "@/connectors/exchange-connector";
import { createKrakenExchange } from "@/providers/kraken-exchange";

// No test calls Kraken. The fake `fetch` gives the fixtures, which hold invented values only, through the
// real response path of CCXT (`handleRestResponse`, thus `parseJson` and `handleErrors`).
// Each private call is a POST to the same URL, thus the fake selects the fixture from the body.
const fixture = (name: string) => readFileSync(new URL(`../fixtures/kraken/${name}.json`, import.meta.url), "utf8");

const CURSOR_D = "1794472200.2507"; // closetm of OTEST4-DDDDD-DDDDDD
const CURSOR_F = "1795867201.7503"; // closetm of OTEST6-FFFFF-FFFFFF, the most recent order

type Fake = { privateRoute?: (body: URLSearchParams) => string; pairs?: string; failFirstPairs?: boolean; throwAll?: boolean };
const normal = (b: URLSearchParams) =>
  b.get("start") === "1794472199" ? fixture("private-closed-orders-start")
  : b.get("start") === "1795867200" ? fixture("private-closed-orders-last")
  : fixture("private-closed-orders-first");

function connectorWith(fake: Fake = {}) {
  const requests: URLSearchParams[] = [];
  let pairCalls = 0;
  const connector = createKrakenConnector((credentials) => {
    const exchange = createKrakenExchange(credentials);
    exchange.enableRateLimit = false;
    exchange.fetch = async (url: string, method = "GET", headers?: Record<string, string>, body?: string) => {
      if (fake.throwAll) throw new Error("InvalidNonce TEST-KEY-123");
      let text: string;
      if (url.includes("/public/AssetPairs")) {
        if (fake.failFirstPairs && pairCalls++ === 0) throw new NetworkError("kraken timeout");
        text = fixture(fake.pairs ?? "public-asset-pairs");
      } else if (url.includes("/public/Assets")) text = fixture("public-assets");
      else if (url.includes("/private/ClosedOrders")) {
        requests.push(new URLSearchParams(body));
        text = (fake.privateRoute ?? normal)(new URLSearchParams(body));
      } else throw new Error(`no fixture for ${url}`);
      return exchange.handleRestResponse(new Response(text, { status: 200, statusText: "OK" }), url, method, headers, body);
    };
    return exchange;
  });
  return { connector, requests };
}

const creds: Credentials = { apiKey: "TEST-KEY-123", apiSecret: Buffer.from("TEST-SECRET-456").toString("base64") };

describe("Kraken connector", () => {
  it("gives one record for each closed order with a fill, the oldest first, from the raw strings", async () => {
    const { connector, requests } = connectorWith();
    const page = await connector.getClosedOrdersAfter(creds, null);
    expect(page.orders.find((o) => o.externalId === "OTEST1-AAAAA-AAAAAA")).toEqual({
      externalId: "OTEST1-AAAAA-AAAAAA", base: "BTC", quote: "EUR", side: "BUY",
      quantity: "0.5", averagePrice: "61234.5", fee: "48.9876", closedAt: "2026-11-02T09:15:30.123Z" }); // three trades, one record
    expect(page.orders.some((o) => o.externalId === "OTEST2-BBBBB-BBBBBB")).toBe(false); // no fill
    expect(page.orders.find((o) => o.externalId === "OTEST3-CCCCC-CCCCCC")!.quantity).toBe("1.25"); // canceled, filled part
    expect(page.orders.find((o) => o.externalId === "OTEST4-DDDDD-DDDDDD")!.unsupported).toBe("fcib");
    expect(page.orders.map((o) => o.externalId)).toEqual([
      "OTEST1-AAAAA-AAAAAA", "OTEST3-CCCCC-CCCCCC", "OTEST4-DDDDD-DDDDDD", "OTEST5-EEEEE-EEEEEE", "OTEST6-FFFFF-FFFFFF",
    ]);
    expect(page.hasMore).toBe(false);
    expect(requests.map((r) => [r.get("closetime"), r.get("with_cursor"), r.get("ofs"), r.get("start")]))
      .toEqual([["close", "true", null, null]]);
  });

  it("resumes a legacy cursor with an overlapping time range", async () => {
    const { connector, requests } = connectorWith();
    const next = await connector.getClosedOrdersAfter(creds, CURSOR_D);
    expect(requests[0].get("start")).toBe("1794472199"); // Replay the whole second with an exclusive start.
    expect(next.orders.map((o) => o.externalId)).toEqual(["OTEST4-DDDDD-DDDDDD", "OTEST5-EEEEE-EEEEEE", "OTEST6-FFFFF-FFFFFF"]); // D again: the core ignores it
    expect(next.orders[1]).toEqual({ externalId: "OTEST5-EEEEE-EEEEEE", base: "BTC", quote: "USD", side: "SELL",
      quantity: "0.1", averagePrice: "65000", fee: "16.25", closedAt: "2026-11-20T23:59:58.501Z" });
    // a market buy with the volume in the quote currency (viqc): Kraken still gives vol_exec in the base
    // currency, thus it is a normal record (confirmed with real answers, where cost = price × vol_exec)
    expect(next.orders[2]).toEqual({ externalId: "OTEST6-FFFFF-FFFFFF", base: "ETH", quote: "EUR", side: "BUY",
      quantity: "0.75", averagePrice: "3100", fee: "5.8125", closedAt: "2026-11-28T12:00:01.750Z" });
    expect(next.hasMore).toBe(false);
    const last = await connector.getClosedOrdersAfter(creds, CURSOR_F);
    expect(last.orders.map((o) => o.externalId)).toEqual(["OTEST6-FFFFF-FFFFFF"]);
    expect(last.hasMore).toBe(false);
    // an account with no closed order
    const empty = connectorWith({ privateRoute: () => fixture("private-closed-orders-empty") }).connector;
    expect(await empty.getClosedOrdersAfter(creds, null)).toMatchObject({ orders: [], hasMore: false });
  });

  it("resumes a full same-second burst across runs and reads new orders after the fixed window", async () => {
    const raw = JSON.parse(fixture("private-closed-orders-first")).result.closed["OTEST1-AAAAA-AAAAAA"];
    const burstTime = 1796120000;
    const windowEnd = burstTime + 1;
    const entries = [
      ["LATER", { ...raw, closetm: windowEnd + 0.1 }],
      ["AT-END", { ...raw, closetm: windowEnd }],
      ...Array.from({ length: 50 }, (_, index) => [`BURST-${index}`, { ...raw, closetm: burstTime }]),
    ] as const;
    const next = "mock:next+=/page";
    const privateRoute = (body: URLSearchParams) => {
      const start = Number(body.get("start"));
      const end = Number(body.get("end"));
      const matches = entries.filter(([, order]) => start < order.closetm && order.closetm <= end);
      if (body.get("with_cursor") !== "true") {
        return JSON.stringify({ result: { closed: Object.fromEntries(matches.slice(0, 50)), count: 50 } });
      }
      const offset = body.get("cursor") === next ? 50 : 0;
      return JSON.stringify({ result: {
        closed: Object.fromEntries(matches.slice(offset, offset + 50)),
        count: 0,
        ...(matches.length > offset + 50 ? { cursor: { next } } : {}),
      } });
    };

    const clock = vi.spyOn(Date, "now").mockReturnValue(windowEnd * 1000);
    try {
      const firstRun = connectorWith({ privateRoute });
      const first = await firstRun.connector.getClosedOrdersAfter(creds, String(burstTime));
      expect(first.orders).toHaveLength(50);
      expect(first.hasMore).toBe(true);

      clock.mockReturnValue((windowEnd + 1) * 1000);
      const secondRun = connectorWith({ privateRoute });
      const second = await secondRun.connector.getClosedOrdersAfter(creds, first.nextCursor);
      expect(second.hasMore).toBe(false);
      expect(new Set([...first.orders, ...second.orders].map((order) => order.externalId))).toEqual(
        new Set(entries.slice(1).map(([id]) => id)),
      );
      expect(secondRun.requests[0].get("end")).toBe(String(windowEnd));
      expect(secondRun.requests[0].get("start")).toBe(String(burstTime - 1));
      expect(secondRun.requests[0].get("cursor")).toBe(next);

      const later = await secondRun.connector.getClosedOrdersAfter(creds, second.nextCursor);
      expect(later.orders.map((order) => order.externalId)).toEqual(["AT-END", "LATER"]);
      expect(later.hasMore).toBe(false);
      expect(secondRun.requests[1].get("start")).toBe(String(windowEnd - 1));
    } finally {
      clock.mockRestore();
    }
  });

  it("finds late-visible orders from the previous window even after an empty response", async () => {
    const raw = JSON.parse(fixture("private-closed-orders-first")).result.closed["OTEST1-AAAAA-AAAAAA"];
    const windowEnd = 1796120000;
    const lateOrder = { ...raw, closetm: windowEnd };
    const clock = vi.spyOn(Date, "now").mockReturnValue(windowEnd * 1000);
    try {
      let lateVisible = false;
      const { connector } = connectorWith({ privateRoute: (body) => {
        const start = Number(body.get("start"));
        const end = Number(body.get("end"));
        const closed = lateVisible && start < lateOrder.closetm && lateOrder.closetm <= end ? { LATE: lateOrder } : {};
        return JSON.stringify({ result: { closed, count: 0 } });
      } });
      const empty = await connector.getClosedOrdersAfter(creds, String(windowEnd));
      expect(empty).toEqual({ orders: [], nextCursor: String(windowEnd), hasMore: false });
      lateVisible = true;
      clock.mockReturnValue((windowEnd + 1) * 1000);
      const next = await connector.getClosedOrdersAfter(creds, empty.nextCursor);
      expect(next.orders.map((order) => order.externalId)).toEqual(["LATE"]);
    } finally {
      clock.mockRestore();
    }
  });

  it("checks the key and gives the recent orders, the most recent first", async () => {
    const { connector } = connectorWith();
    const recent = await connector.checkAndGetRecent(creds, 50);
    expect(recent.map((o) => o.externalId)).toEqual(["OTEST6-FFFFF-FFFFFF", "OTEST5-EEEEE-EEEEEE", "OTEST4-DDDDD-DDDDDD", "OTEST3-CCCCC-CCCCCC", "OTEST1-AAAAA-AAAAAA"]);
    expect((await connector.checkAndGetRecent(creds, 2)).map((o) => o.externalId)).toEqual(["OTEST6-FFFFF-FFFFFF", "OTEST5-EEEEE-EEEEEE"]);
  });

  it("tries the markets again after a temporary error", async () => {
    const { connector } = connectorWith({ failFirstPairs: true });
    expect(await connector.checkAndGetRecent(creds, 1)).toHaveLength(1);
  });

  // The tracker has no model for a margin position. A margin order as a spot trade gives a wrong
  // quantity and a wrong result, thus the connector marks it, and the sync skips and counts it.
  // Kraken gives descr.leverage: "none" for a spot order, and the ratio (for example "5:1") for a margin order.
  it("marks a margin order as unsupported, and not a spot order with the leverage none", async () => {
    const withLeverage = (b: URLSearchParams) => {
      const body = JSON.parse(normal(b));
      for (const [id, order] of Object.entries<{ descr: { leverage?: string } }>(body.result.closed)) {
        if (id === "OTEST3-CCCCC-CCCCCC") order.descr.leverage = "5:1";
        if (id === "OTEST1-AAAAA-AAAAAA") order.descr.leverage = "none";
      }
      return JSON.stringify(body);
    };
    const { connector } = connectorWith({ privateRoute: withLeverage });
    const page = await connector.getClosedOrdersAfter(creds, null);
    expect(page.orders.find((o) => o.externalId === "OTEST3-CCCCC-CCCCCC")!.unsupported).toBe("margin order");
    expect(page.orders.find((o) => o.externalId === "OTEST1-AAAAA-AAAAAA")!.unsupported).toBeUndefined();
  });

  it("stops with CONNECTOR_UNAVAILABLE, and marks no order unsupported, if Kraken gives an error list in a 200 answer", async () => {
    const err = await connectorWith({ pairs: "public-asset-pairs-error" }).connector.getClosedOrdersAfter(creds, null).catch((e) => e);
    expect(err).toMatchObject({ code: "CONNECTOR_UNAVAILABLE", message: "Kraken did not answer. Try again later." });
  });

  it("stops with CONNECTOR_UNAVAILABLE when a response has no closed-orders result", async () => {
    const { connector } = connectorWith({ privateRoute: () => JSON.stringify({ error: [], result: {} }) });
    await expect(connector.getClosedOrdersAfter(creds, null)).rejects.toMatchObject({ code: "CONNECTOR_UNAVAILABLE" });
  });

  it("wraps each error in a stable code, with no text of the original error", async () => {
    const err = await connectorWith({ privateRoute: () => fixture("private-closed-orders-bad-key") }).connector.checkAndGetRecent(creds, 50).catch((e) => e);
    expect(err).toMatchObject({ code: "CONNECTOR_AUTH", message: "Kraken did not accept the key." });
    expect(err.message).not.toMatch(/TEST-KEY-123|TEST-SECRET/);
    expect(err.cause).toBeInstanceOf(Error);

    const other = await connectorWith({ throwAll: true }).connector.checkAndGetRecent(creds, 50).catch((e) => e);
    expect(other).toMatchObject({ code: "CONNECTOR_UNAVAILABLE", message: "Kraken did not answer. Try again later." });
    expect(other.message).not.toContain("TEST-KEY-123");
    expect(String(other.cause)).toContain("InvalidNonce"); // the detail stays in the cause, for the log after scrub
  });
});
