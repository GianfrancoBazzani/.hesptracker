import { and, desc, eq, gte, inArray, lt, lte, sql } from "drizzle-orm";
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

// True if a price of the asset in the currency is stored for any day.
export async function hasPriceOfPair(db: Db, assetId: string, currency: string): Promise<boolean> {
  const rows = await db
    .select({ date: price.date })
    .from(price)
    .where(and(eq(price.assetId, assetId), eq(price.currency, currency)))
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

// The stored price of the most recent day on or before the day, or null.
export async function getLatestPriceRow(db: Db, assetId: string, currency: string, day: string): Promise<PriceRow | null> {
  const rows = await db
    .select()
    .from(price)
    .where(and(eq(price.assetId, assetId), eq(price.currency, currency), lte(price.date, day)))
    .orderBy(desc(price.date))
    .limit(1);
  return rows[0] ?? null;
}

// The stored prices of the assets in the currency from the day fromDay to the day toDay, both included.
export async function listPriceRowsInRange(
  db: Db,
  assetIds: string[],
  currency: string,
  fromDay: string,
  toDay: string,
): Promise<PriceRow[]> {
  if (assetIds.length === 0) return [];
  return db
    .select()
    .from(price)
    .where(and(inArray(price.assetId, assetIds), eq(price.currency, currency), gte(price.date, fromDay), lte(price.date, toDay)));
}

// The most recent complete day before the day, or null. A day is complete if its price was fetched
// after the end of that UTC day, thus it holds the close of the provider (spec 8.3). Each time is
// ISO 8601 UTC text, thus the text comparison is the time comparison.
export async function getLastCompletePriceDay(db: Db, assetId: string, currency: string, before: string): Promise<string | null> {
  const rows = await db
    .select({ date: price.date })
    .from(price)
    .where(
      and(
        eq(price.assetId, assetId),
        eq(price.currency, currency),
        lt(price.date, before),
        sql`${price.fetchedAt} >= strftime('%Y-%m-%dT00:00:00.000Z', ${price.date}, '+1 day')`,
      ),
    )
    .orderBy(desc(price.date))
    .limit(1);
  return rows[0]?.date ?? null;
}

// Writes the prices in one statement. A row of the same asset, currency, and day gets the new close
// and timestamps. Daily closes do not include an observation timestamp.
export async function upsertPrices(db: Db, rows: (typeof price.$inferInsert)[]): Promise<void> {
  if (rows.length === 0) return;
  await db
    .insert(price)
    .values(rows)
    .onConflictDoUpdate({
      target: [price.assetId, price.currency, price.date],
      set: { close: sql`excluded.close`, fetchedAt: sql`excluded.fetched_at`, observedAt: sql`excluded.observed_at` },
    });
}
