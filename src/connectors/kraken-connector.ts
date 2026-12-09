import { AuthenticationError, ExchangeError, ExchangeNotAvailable, type kraken } from "ccxt";
import { D, toAmount } from "@/core/decimal";
import { CoreError } from "@/core/errors";
import { SYNC_PAGE_SIZE } from "@/core/sync-limits";
import { withRetry } from "@/providers/retry";
import type { ClosedOrder, Credentials, ExchangeConnector } from "./exchange-connector";

// Kraken connector (spec, section 5.1). It reads closed orders through the private, read-only endpoint
// ClosedOrders. It places no order and calls no endpoint that changes the account.
// Each amount comes from the raw strings of the Kraken response, never from a parsed number of CCXT.

type RawOrder = {
  status: string; closetm: number; vol_exec: string; price: string; fee: string; oflags?: string;
  descr: { pair: string; type: "buy" | "sell"; leverage?: string };
};
type RawPage = { closed: Record<string, RawOrder>; count: number };

// The flag that the tracker cannot record: fcib, the fee is in the base currency of the pair (BTC in BTC/EUR),
// not in the quote currency. The flag viqc (the volume of the request is in the quote currency) is
// recordable: the real answers give vol_exec in the base currency, with cost = price × vol_exec.
const UNSUPPORTED_FLAGS = ["fcib"];

// A margin order: Kraken gives descr.leverage "none" for a spot order, and the ratio (for example
// "5:1") for a margin order. The tracker has no model for a margin position: as a spot trade, such
// an order gives a wrong quantity and a wrong result. An absent leverage is a spot order.
const MARGIN_ORDER = "margin order";
const isMargin = (raw: RawOrder) => {
  const leverage = (raw.descr.leverage ?? "none").trim().toLowerCase();
  return leverage !== "" && leverage !== "none";
};

// The text of a Kraken or CCXT error never goes to the caller. It stays in `cause` (the standard
// property of an Error), for the log after `scrub`.
function wrapError(error: unknown): CoreError {
  if (error instanceof CoreError) return error;
  const wrapped =
    error instanceof AuthenticationError // also PermissionDenied and AccountSuspended
      ? new CoreError("CONNECTOR_AUTH", "Kraken did not accept the key.")
      : new CoreError("CONNECTOR_UNAVAILABLE", "Kraken did not answer. Try again later.");
  wrapped.cause = error;
  return wrapped;
}

const closeTimeOf = (order: RawOrder) => D(String(order.closetm));

function toClosedOrder(exchange: kraken, externalId: string, raw: RawOrder): ClosedOrder {
  const market = exchange.findMarketByAltnameOrId(raw.descr.pair);
  const flag = UNSUPPORTED_FLAGS.find((f) => (raw.oflags ?? "").split(",").includes(f));
  const known = Boolean(market?.base && market?.quote);
  const order: ClosedOrder = {
    externalId,
    base: known ? market.base : raw.descr.pair,
    quote: known ? market.quote : "",
    side: raw.descr.type === "sell" ? "SELL" : "BUY",
    quantity: toAmount(D(raw.vol_exec)),
    averagePrice: toAmount(D(raw.price)),
    fee: toAmount(D(raw.fee)),
    closedAt: new Date(closeTimeOf(raw).times(1000).floor().toNumber()).toISOString(),
  };
  const unsupported = !known ? "unknown pair" : (flag ?? (isMargin(raw) ? MARGIN_ORDER : undefined));
  return unsupported ? { ...order, unsupported } : order;
}

// The orders of a raw page, the oldest first. An order with no fill gives no record. The cursor is the
// closetm of the last raw order as a decimal text, also if that order has no fill.
function readPage(exchange: kraken, page: RawPage): { orders: ClosedOrder[]; lastCloseTime: string | null } {
  const entries = Object.entries(page.closed ?? {}).sort(([, a], [, b]) => closeTimeOf(a).comparedTo(closeTimeOf(b)));
  const orders = entries.filter(([, raw]) => D(raw.vol_exec).gt(0)).map(([id, raw]) => toClosedOrder(exchange, id, raw));
  return { orders, lastCloseTime: entries.length ? String(entries[entries.length - 1][1].closetm) : null };
}

// CCXT 4.5 does not throw for the `error` list of a Kraken answer with the status 200 (its handleErrors
// reads the body text as an object). Kraken reports most errors so, also a temporary one such as
// EService:Unavailable. Without this check, a failed AssetPairs call gives no market, and each order
// looks like an unknown pair. Each error is mapped with the exception table of CCXT.
function throwOnErrorList(exchange: kraken): void {
  const original = exchange.handleErrors.bind(exchange);
  exchange.handleErrors = ((code, reason, url, method, headers, body, response, requestHeaders, requestBody) => {
    const errors: string[] = Array.isArray(response?.error) ? response.error : [];
    for (const e of errors) {
      exchange.throwExactlyMatchedException(exchange.exceptions["exact"], e, e);
      exchange.throwBroadlyMatchedException(exchange.exceptions["broad"], e, e);
    }
    if (errors.length > 0) throw new ExchangeError(errors.join(", "));
    return original(code, reason, url, method, headers, body, response, requestHeaders, requestBody);
  }) as kraken["handleErrors"];
}

export function createKrakenConnector(makeExchange: (credentials: Credentials) => kraken): ExchangeConnector {
  async function withExchange<T>(credentials: Credentials, fn: (exchange: kraken) => Promise<T>): Promise<T> {
    try {
      const exchange = makeExchange(credentials);
      throwOnErrorList(exchange);
      // `reload`: after a failure, CCXT keeps the rejected promise, and a plain loadMarkets gives it again.
      await withRetry(() => exchange.loadMarkets(true));
      if (Object.keys(exchange.markets ?? {}).length === 0) throw new ExchangeNotAvailable("no market");
      return await fn(exchange);
    } catch (error) {
      throw wrapError(error);
    }
  }
  const closedOrders = (exchange: kraken, params: Record<string, string>) =>
    withRetry(async () => {
      const response = (await exchange.privatePostClosedOrders(params)) as { result?: RawPage };
      if (!response.result) throw new ExchangeNotAvailable("no result");
      return response.result;
    });

  return {
    checkAndGetRecent(credentials, limit) {
      return withExchange(credentials, async (exchange) => {
        const page = await closedOrders(exchange, { closetime: "close" });
        return readPage(exchange, page).orders.reverse().slice(0, limit);
      });
    },

    // Kraken gives the closed orders the most recent first, at most 50 for each call, with the total `count`.
    // A page asks for the orders that closed after the cursor and before a fixed end, reads `count`, and then
    // gets the oldest `limit` of them with `ofs = count - limit`.
    // `start` is the whole second of the cursor: Kraken documents it as an integer, and exclusive. Thus the
    // page also gives again the orders of that second, so that two orders with the same close time at the
    // limit of two pages are not lost. The core ignores an external id that it already has.
    getClosedOrdersAfter(credentials, cursor, limit) {
      return withExchange(credentials, async (exchange) => {
        const size = Math.max(1, Math.min(limit, SYNC_PAGE_SIZE));
        const params: Record<string, string> = { closetime: "close", end: String(Math.floor(Date.now() / 1000)) };
        if (cursor !== null) params.start = cursor.split(".")[0];
        let page = await closedOrders(exchange, params);
        const ofs = Math.max(0, page.count - size);
        if (ofs > 0) {
          page = await closedOrders(exchange, { ...params, ofs: String(ofs) });
          if (Object.keys(page.closed ?? {}).length === 0) throw new ExchangeNotAvailable("empty page"); // else the same cursor for ever
        }
        const { orders, lastCloseTime } = readPage(exchange, page);
        return { orders, nextCursor: lastCloseTime ?? cursor, hasMore: ofs > 0 };
      });
    },
  };
}
