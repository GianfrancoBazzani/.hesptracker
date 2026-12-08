// The helpers of the tests of the sync: a fake exchange connector, an order of the exchange, the
// test deps with the connector and a key ring, and a connection. No helper calls Kraken.
import type { ClosedOrder, Credentials, ExchangeConnector } from "@/connectors/exchange-connector";
import { addConnection, CoreError, type Actor, type Amount } from "@/core";
import { parseKeyRing } from "@/core/secrets";
import type { SyncDeps } from "@/core/sync-deps";
import { rawQuery } from "@/db/raw";
import { makeTestDeps, type TestDeps } from "./helpers";

// An order of the exchange: price 100, fee 0. Without `at`, each call gives a later time, from
// 2026-11-01T00:00:00Z, one minute apart.
let nextMinute = 0;
export function k(
  externalId: string,
  base: string,
  quote: string,
  side: "BUY" | "SELL",
  quantity: Amount,
  at?: string,
): ClosedOrder {
  const closedAt = at
    ? new Date(at).toISOString()
    : new Date(Date.parse("2026-11-01T00:00:00Z") + nextMinute++ * 60_000).toISOString();
  return { externalId, base, quote, side, quantity, averagePrice: "100", fee: "0", closedAt };
}

// An exchange connector with no network. It gives pages of `limit` orders, the oldest first, in the
// sequence of setOrders. Its cursor is the external id of the last order of a page.
export class FakeConnector implements ExchangeConnector {
  // The calls of getClosedOrdersAfter.
  readonly calls: { cursor: string | null; nextCursor: string | null }[] = [];
  private orders: ClosedOrder[] = [];
  private checkError: Error | null = null;
  private readonly pageErrors = new Map<number, Error>();
  private afterPage: (() => void) | null = null;
  private pages = 0;

  setOrders(orders: ClosedOrder[]): void {
    this.orders = [...orders];
  }

  // The next call of checkAndGetRecent throws CONNECTOR_AUTH.
  rejectKey(): void {
    this.checkError = new CoreError("CONNECTOR_AUTH", "Kraken did not accept the key.");
  }

  // The next call of checkAndGetRecent throws this error.
  failCheck(error: Error): void {
    this.checkError = error;
  }

  // The n-th call of getClosedOrdersAfter throws this error one time.
  failOnPage(n: number, error: Error): void {
    this.pageErrors.set(n, error);
  }

  // Runs after each page, for example to move the clock.
  onPage(fn: () => void): void {
    this.afterPage = fn;
  }

  async checkAndGetRecent(_credentials: Credentials, limit: number): Promise<ClosedOrder[]> {
    const error = this.checkError;
    this.checkError = null;
    if (error) throw error;
    return [...this.orders].reverse().slice(0, limit);
  }

  async getClosedOrdersAfter(_credentials: Credentials, cursor: string | null, limit: number) {
    const n = ++this.pages;
    const error = this.pageErrors.get(n);
    if (error) {
      this.pageErrors.delete(n);
      throw error;
    }
    const start = cursor === null ? 0 : this.orders.findIndex((o) => o.externalId === cursor) + 1;
    const orders = this.orders.slice(start, start + limit);
    const nextCursor = orders.length ? orders[orders.length - 1].externalId : cursor;
    this.calls.push({ cursor, nextCursor });
    this.afterPage?.();
    return { orders, nextCursor, hasMore: start + limit < this.orders.length };
  }
}

export type SyncTestDeps = TestDeps & SyncDeps & { connector: FakeConnector };

// The test deps of makeTestDeps, with the fake connector for each platform slug and a key ring of
// one test key, version 1.
export async function makeSyncTestDeps(): Promise<SyncTestDeps> {
  const connector = new FakeConnector();
  return {
    ...(await makeTestDeps()),
    connectors: { get: () => connector },
    connector,
    keyRing: parseKeyRing(`1:${Buffer.alloc(32, 9).toString("base64")}`),
  };
}

// A connection of the human's user through addConnection, with the orders of the connector (if
// given) and the keys (test keys by default). Gives the connection id.
export async function makeConnection(
  deps: SyncTestDeps,
  human: Actor,
  orders?: ClosedOrder[],
  keys: Credentials = { apiKey: "TEST-KEY-123", apiSecret: "TEST-SECRET-456" },
): Promise<string> {
  if (orders) deps.connector.setOrders(orders);
  return (await addConnection(deps, human, keys)).id;
}

// Sets the stored cursor of the connection to null.
export async function resetCursor(deps: SyncTestDeps, connectionId: string): Promise<void> {
  await rawQuery(deps.db, "UPDATE exchange_connection SET cursor = NULL WHERE id = ?", [connectionId]);
}
