import { and, asc, eq, isNull, ne, or, sql } from "drizzle-orm";
import type { PriceSource } from "@/providers/price-provider";
import type { Db } from "../client";
import { asset } from "../schema";

// The catalogue (spec 6.2). An asset of a provider is global: it has no owner. A MANUAL asset
// belongs to one user, thus each query that can give a MANUAL asset has the user id.
export type AssetRow = typeof asset.$inferSelect;

// The asset with this id. It has no user filter: use it only for an id that the core resolved,
// never for an id of a tool input.
export async function getAssetById(db: Db, id: string): Promise<AssetRow | null> {
  const rows = await db.select().from(asset).where(eq(asset.id, id)).limit(1);
  return rows[0] ?? null;
}

// The global asset of a provider with this symbol.
export async function findProviderAsset(db: Db, source: PriceSource, symbol: string): Promise<AssetRow | null> {
  const rows = await db
    .select()
    .from(asset)
    .where(and(eq(asset.source, source), eq(asset.symbol, symbol), isNull(asset.ownerUserId)))
    .limit(1);
  return rows[0] ?? null;
}

// The MANUAL asset of the user with this symbol.
export async function findManualAssetRow(db: Db, userId: string, symbol: string): Promise<AssetRow | null> {
  const rows = await db
    .select()
    .from(asset)
    .where(and(eq(asset.source, "MANUAL"), eq(asset.symbol, symbol), eq(asset.ownerUserId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

// Inserts the asset if no asset has its unique key. If a different writer adds it first, the
// insert does nothing, and the caller reads the asset that exists.
export async function insertAssetIfAbsent(db: Db, row: AssetRow): Promise<void> {
  await db.insert(asset).values(row).onConflictDoNothing();
}

// The global assets, and the MANUAL assets of the user, whose symbol or name has the text
// (lowercase), by symbol, then by source.
export async function searchCatalogue(db: Db, userId: string, text: string): Promise<AssetRow[]> {
  return db
    .select()
    .from(asset)
    .where(
      and(
        or(
          and(isNull(asset.ownerUserId), ne(asset.source, "MANUAL")),
          and(eq(asset.source, "MANUAL"), eq(asset.ownerUserId, userId)),
        ),
        or(sql`instr(lower(${asset.symbol}), ${text}) > 0`, sql`instr(lower(${asset.name}), ${text}) > 0`),
      ),
    )
    .orderBy(asc(asset.symbol), asc(asset.source));
}

// The asset of the global catalogue with this source and symbol, or null. Never a MANUAL asset of a
// user (plan 3: the sync finds the asset of an order).
export async function findAsset(db: Db, source: AssetRow["source"], symbol: string): Promise<{ id: string } | null> {
  const rows = await db
    .select({ id: asset.id })
    .from(asset)
    .where(and(eq(asset.source, source), eq(asset.symbol, symbol), isNull(asset.ownerUserId)))
    .limit(1);
  return rows[0] ?? null;
}
