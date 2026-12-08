import type { ClosedOrder } from "@/connectors/exchange-connector";

// PROVISIONAL: plan 3 Task 4 adds addConnection, removeConnection, and listConnections to this file
// when the database and the write path of plan 1 are merged.

// The base currency of a new user (spec, section 6.4): the quote currency that occurs most frequently.
// With an equal count, the quote of the most recent order. With no order, null.
// An order on a pair that the connector does not know has no quote, and does not count.
export function detectBaseCurrency(orders: ClosedOrder[]): string | null {
  const byQuote = new Map<string, { count: number; latest: string }>();
  for (const o of orders) {
    if (!o.quote) continue;
    const seen = byQuote.get(o.quote);
    byQuote.set(o.quote, {
      count: (seen?.count ?? 0) + 1,
      latest: seen && seen.latest > o.closedAt ? seen.latest : o.closedAt, // UTC ISO strings sort as times
    });
  }
  let best: { quote: string; count: number; latest: string } | null = null;
  for (const [quote, s] of byQuote)
    if (!best || s.count > best.count || (s.count === best.count && s.latest > best.latest)) best = { quote, ...s };
  return best?.quote ?? null;
}
