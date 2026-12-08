// The queries of the table platform.
import { eq } from "drizzle-orm";
import type { Db } from "../client";
import { platform } from "../schema";

// A platform is global: it has no user. Its slug is unique.
export type PlatformRow = typeof platform.$inferSelect;

export async function getPlatformBySlug(db: Db, slug: string): Promise<PlatformRow | null> {
  const rows = await db.select().from(platform).where(eq(platform.slug, slug)).limit(1);
  return rows[0] ?? null;
}

// Inserts the platform if no platform has its slug. A platform that exists keeps its name.
export async function insertPlatformIfAbsent(db: Db, row: PlatformRow): Promise<void> {
  await db.insert(platform).values(row).onConflictDoNothing({ target: platform.slug });
}
