import type { Amount } from "@/core/decimal";

// The connector reads an exchange and gives orders to the core. It does not write to the database.

export type Credentials = { apiKey: string; apiSecret: string };

export type ClosedOrder = {
  externalId: string;
  base: string; // unified code, for example BTC (not XXBT)
  quote: string;
  side: "BUY" | "SELL";
  quantity: Amount;
  averagePrice: Amount;
  fee: Amount;
  closedAt: string; // UTC ISO
  unsupported?: string; // a reason, if the tracker cannot record this order
};

export interface ExchangeConnector {
  // The most recent first. Throws CoreError CONNECTOR_AUTH if the key is not correct.
  checkAndGetRecent(credentials: Credentials, limit: number): Promise<ClosedOrder[]>;
  // The oldest first. A call with a cursor that is not null never gives a null nextCursor.
  // A page with no order gives the same cursor.
  getClosedOrdersAfter(
    credentials: Credentials,
    cursor: string | null,
    limit: number,
  ): Promise<{ orders: ClosedOrder[]; nextCursor: string | null; hasMore: boolean }>;
}
