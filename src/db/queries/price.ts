import { and, eq, lte, sql } from "drizzle-orm";
import type { Db } from "../client";
import { price } from "../schema";

// The stored prices (spec 8.3): one row for each asset, currency, and UTC day. The table is global.
export type PriceRow = typeof price.$inferSelect;

// True if a price of the asset in the currency is stored for the day or for a day before it.
export async function hasPriceOnOrBefore(db: Db, assetId: string, currency: string, day: string): Promise<boolean> {
  const rows = await db
    .select({ date: price.date })
    .from(price)
    .where(and(eq(price.assetId, assetId), eq(price.currency, currency), lte(price.date, day)))
    .limit(1);
  return rows.length > 0;
}

// The stored price of one day, or null.
export async function getPriceRow(db: Db, assetId: string, currency: string, date: string): Promise<PriceRow | null> {
  const rows = await db
    .select()
    .from(price)
    .where(and(eq(price.assetId, assetId), eq(price.currency, currency), eq(price.date, date)))
    .limit(1);
  return rows[0] ?? null;
}

// Writes the prices in one statement. A row of the same asset, currency, and day gets the new close
// and the new fetch time.
export async function upsertPrices(db: Db, rows: PriceRow[]): Promise<void> {
  if (rows.length === 0) return;
  await db
    .insert(price)
    .values(rows)
    .onConflictDoUpdate({
      target: [price.assetId, price.currency, price.date],
      set: { close: sql`excluded.close`, fetchedAt: sql`excluded.fetched_at` },
    });
}
