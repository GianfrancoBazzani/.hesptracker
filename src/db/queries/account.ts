// The queries of the table account. Each takes the user id.
import { asc, eq, sql } from "drizzle-orm";
import type { Db } from "../client";
import { account, platform } from "../schema";

// A row to insert. The user id is a separate argument of insertAccount.
export type NewAccountRow = Omit<typeof account.$inferInsert, "userId">;

// An account with its platform.
export type AccountRow = { id: string; name: string; platform: { id: string; name: string; slug: string } };

export async function insertAccount(db: Db, userId: string, row: NewAccountRow): Promise<void> {
  await db.insert(account).values({ ...row, userId });
}

// The accounts of the user, in the sequence of their creation: by time, then by rowid.
export async function listAccountRows(db: Db, userId: string): Promise<AccountRow[]> {
  return db
    .select({
      id: account.id,
      name: account.name,
      platform: { id: platform.id, name: platform.name, slug: platform.slug },
    })
    .from(account)
    .innerJoin(platform, eq(platform.id, account.platformId))
    .where(eq(account.userId, userId))
    .orderBy(asc(account.createdAt), asc(sql`${account}.rowid`));
}
