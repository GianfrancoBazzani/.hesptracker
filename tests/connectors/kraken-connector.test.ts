import { readFileSync } from "node:fs";
import { NetworkError } from "ccxt";
import { describe, expect, it } from "vitest";
import { createKrakenConnector } from "@/connectors/kraken-connector";
import type { Credentials } from "@/connectors/exchange-connector";
import { createKrakenExchange } from "@/providers/kraken-exchange";

// No test calls Kraken. The fake `fetch` gives the fixtures, which hold invented values only, through the
// real response path of CCXT (`handleRestResponse`, thus `parseJson` and `handleErrors`).
// Each private call is a POST to the same URL, thus the fake selects the fixture from the body (`ofs`, `start`).
const fixture = (name: string) => readFileSync(new URL(`../fixtures/kraken/${name}.json`, import.meta.url), "utf8");

const CURSOR_D = "1794472200.2507"; // closetm of OTEST4-DDDDD-DDDDDD
const CURSOR_F = "1795867201.7503"; // closetm of OTEST6-FFFFF-FFFFFF, the most recent order

type Fake = { privateRoute?: (body: URLSearchParams) => string; pairs?: string; failFirstPairs?: boolean; throwAll?: boolean };
const normal = (b: URLSearchParams) =>
  b.get("start") === "1794472200" ? fixture("private-closed-orders-start")
  : b.get("start") === "1795867201" ? fixture("private-closed-orders-last")
  : b.get("ofs") === "2" ? fixture("private-closed-orders-offset")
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
    const page = await connector.getClosedOrdersAfter(creds, null, 4);
    expect(page.orders.find((o) => o.externalId === "OTEST1-AAAAA-AAAAAA")).toEqual({
      externalId: "OTEST1-AAAAA-AAAAAA", base: "BTC", quote: "EUR", side: "BUY",
      quantity: "0.5", averagePrice: "61234.5", fee: "48.9876", closedAt: "2026-11-02T09:15:30.123Z" }); // three trades, one record
    expect(page.orders.some((o) => o.externalId === "OTEST2-BBBBB-BBBBBB")).toBe(false); // no fill
    expect(page.orders.find((o) => o.externalId === "OTEST3-CCCCC-CCCCCC")!.quantity).toBe("1.25"); // canceled, filled part
    expect(page.orders.find((o) => o.externalId === "OTEST4-DDDDD-DDDDDD")!.unsupported).toBe("fcib");
    expect(page.orders.map((o) => o.externalId)).toEqual(["OTEST1-AAAAA-AAAAAA", "OTEST3-CCCCC-CCCCCC", "OTEST4-DDDDD-DDDDDD"]);
    expect(page).toMatchObject({ nextCursor: CURSOR_D, hasMore: true }); // the closetm of the last order of the page
    expect(requests.map((r) => [r.get("closetime"), r.get("ofs"), r.get("start")])).toEqual([["close", null, null], ["close", "2", null]]);
    expect(requests[0].get("end")).toBe(requests[1].get("end")); // a fixed end for the two calls
  });

  it("asks from the whole second of the cursor, so that no order at the limit of two pages is lost", async () => {
    const { connector, requests } = connectorWith();
    const next = await connector.getClosedOrdersAfter(creds, CURSOR_D, 4);
    expect(requests[0].get("start")).toBe("1794472200"); // Kraken documents `start` as an integer, and exclusive
    expect(next.orders.map((o) => o.externalId)).toEqual(["OTEST4-DDDDD-DDDDDD", "OTEST5-EEEEE-EEEEEE", "OTEST6-FFFFF-FFFFFF"]); // D again: the core ignores it
    expect(next.orders[1]).toEqual({ externalId: "OTEST5-EEEEE-EEEEEE", base: "BTC", quote: "USD", side: "SELL",
      quantity: "0.1", averagePrice: "65000", fee: "16.25", closedAt: "2026-11-20T23:59:58.501Z" });
    // a market buy with the volume in the quote currency (viqc): Kraken still gives vol_exec in the base
    // currency, thus it is a normal record (confirmed with real answers, where cost = price × vol_exec)
    expect(next.orders[2]).toEqual({ externalId: "OTEST6-FFFFF-FFFFFF", base: "ETH", quote: "EUR", side: "BUY",
      quantity: "0.75", averagePrice: "3100", fee: "5.8125", closedAt: "2026-11-28T12:00:01.750Z" });
    expect(next).toMatchObject({ nextCursor: CURSOR_F, hasMore: false });
    // no new order: the page gives the last order again, and the same cursor
    expect(await connector.getClosedOrdersAfter(creds, CURSOR_F, 4)).toMatchObject({ nextCursor: CURSOR_F, hasMore: false });
    // an account with no closed order
    const empty = connectorWith({ privateRoute: () => fixture("private-closed-orders-empty") }).connector;
    expect(await empty.getClosedOrdersAfter(creds, null, 4)).toEqual({ orders: [], nextCursor: null, hasMore: false });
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
    const page = await connector.getClosedOrdersAfter(creds, null, 4);
    expect(page.orders.find((o) => o.externalId === "OTEST3-CCCCC-CCCCCC")!.unsupported).toBe("margin order");
    expect(page.orders.find((o) => o.externalId === "OTEST1-AAAAA-AAAAAA")!.unsupported).toBeUndefined();
  });

  it("stops with CONNECTOR_UNAVAILABLE, and marks no order unsupported, if Kraken gives an error list in a 200 answer", async () => {
    const err = await connectorWith({ pairs: "public-asset-pairs-error" }).connector.getClosedOrdersAfter(creds, null, 4).catch((e) => e);
    expect(err).toMatchObject({ code: "CONNECTOR_UNAVAILABLE", message: "Kraken did not answer. Try again later." });
  });

  it("stops with CONNECTOR_UNAVAILABLE if the call with an offset gives no order", async () => {
    const route = (b: URLSearchParams) => (b.get("ofs") ? JSON.stringify({ error: [], result: { closed: {}, count: 6 } }) : normal(b));
    const err = await connectorWith({ privateRoute: route }).connector.getClosedOrdersAfter(creds, null, 4).catch((e) => e);
    expect(err).toMatchObject({ code: "CONNECTOR_UNAVAILABLE" }); // not an endless loop with the same cursor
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
