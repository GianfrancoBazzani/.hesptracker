import { AuthenticationError, ExchangeError, ExchangeNotAvailable, type kraken } from "ccxt";
import { D, toAmount } from "@/core/decimal";
import { CoreError } from "@/core/errors";
import { withRetry } from "@/providers/retry";
import type { ClosedOrder, Credentials, ExchangeConnector } from "./exchange-connector";

// Kraken connector (spec, section 5.1). It reads closed orders through the private, read-only endpoint
// ClosedOrders. It places no order and calls no endpoint that changes the account.
// Each amount comes from the raw strings of the Kraken response, never from a parsed number of CCXT.

type RawOrder = {
  status: string; closetm: number; vol_exec: string; price: string; fee: string; oflags?: string;
  descr: { pair: string; type: "buy" | "sell"; leverage?: string };
};
type RawPage = { closed: Record<string, RawOrder>; cursor?: { next?: string | null } | null };

// The exclusive start of a window and, while it is being paged, its inclusive end and Kraken token.
type Checkpoint = { start?: number; pending?: { end: number; token: string; latestSecond?: number } };

function readCheckpoint(cursor: string | null): Checkpoint {
  if (cursor === null) return {};
  if (cursor.startsWith("{")) return JSON.parse(cursor) as Checkpoint;
  // Legacy cursors held a single order's close time. Replay its whole second so that every order
  // at the old page boundary is read, and let the core deduplicate already imported order IDs.
  return { start: Math.floor(Number(cursor)) - 1 };
}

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

// The filled orders of a raw page, the oldest first.
function readOrders(exchange: kraken, page: RawPage): ClosedOrder[] {
  return Object.entries(page.closed)
    .filter(([, raw]) => D(raw.vol_exec).gt(0))
    .sort(([, a], [, b]) => closeTimeOf(a).comparedTo(closeTimeOf(b)))
    .map(([id, raw]) => toClosedOrder(exchange, id, raw));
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
      if (!response.result?.closed) throw new ExchangeNotAvailable("no closed orders result");
      return response.result;
    });

  return {
    checkAndGetRecent(credentials, limit) {
      return withExchange(credentials, async (exchange) => {
        const page = await closedOrders(exchange, { closetime: "close" });
        return readOrders(exchange, page).reverse().slice(0, limit);
      });
    },

    // Kraken gives up to 50 orders per page, newest pages first. Follow its token through one
    // fixed window, then advance to the latest observed close with one second of overlap. The
    // local clock bounds the query without advancing past any orders Kraken has yet to show.
    getClosedOrdersAfter(credentials, cursor) {
      return withExchange(credentials, async (exchange) => {
        const { start, pending } = readCheckpoint(cursor);
        const end = pending?.end ?? Math.floor(Date.now() / 1000);
        if (start !== undefined && end <= start) return { orders: [], nextCursor: cursor, hasMore: false };

        const params: Record<string, string> = { closetime: "close", with_cursor: "true", end: String(end) };
        if (start !== undefined) params.start = String(start);
        if (pending) params.cursor = pending.token;
        const page = await closedOrders(exchange, params);
        let latestSecond = pending?.latestSecond;
        for (const raw of Object.values(page.closed)) {
          const second = Math.floor(raw.closetm);
          if (latestSecond === undefined || second > latestSecond) latestSecond = second;
        }

        const token = page.cursor?.next;
        const orders = readOrders(exchange, page);
        if (token) {
          const checkpoint: Checkpoint = { start, pending: { end, token, latestSecond } };
          return { orders, nextCursor: JSON.stringify(checkpoint), hasMore: true };
        }
        const confirmedStart = latestSecond === undefined ? start : Math.max(start ?? 0, latestSecond - 1);
        const nextCursor = latestSecond !== undefined || pending
          ? JSON.stringify({ start: confirmedStart } satisfies Checkpoint)
          : cursor;
        return { orders, nextCursor, hasMore: false };
      });
    },
  };
}
