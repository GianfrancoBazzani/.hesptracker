// The queries of the table exchange_connection (plan 3). Each takes the user id and filters on it,
// except listConnectionsOfAllUsers, the query of the sync job.
import { and, asc, eq, isNull, lte, or, sql } from "drizzle-orm";
import type { Db } from "../client";
import { account, exchangeConnection, platform } from "../schema";

// A row to insert. The user id is a separate argument of insertConnection.
export type NewConnectionRow = Omit<typeof exchangeConnection.$inferInsert, "userId">;

// A connection with the names of its account and platform, without the encrypted values and the cursor.
export type ConnectionSummaryRow = {
  id: string;
  accountId: string;
  accountName: string;
  platformName: string;
  platformSlug: string;
  lockedAt: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
};

// The summary, and what a run needs: the encrypted key and secret, and the cursor.
export type ConnectionRow = ConnectionSummaryRow & {
  encryptedKey: string;
  encryptedSecret: string;
  keyVersion: number;
  cursor: string | null;
};

const summaryColumns = {
  id: exchangeConnection.id,
  accountId: exchangeConnection.accountId,
  accountName: account.name,
  platformName: platform.name,
  platformSlug: platform.slug,
  lockedAt: exchangeConnection.lockedAt,
  lastSyncAt: exchangeConnection.lastSyncAt,
  lastError: exchangeConnection.lastError,
};

const ofUser = (userId: string, connectionId: string) =>
  and(eq(exchangeConnection.userId, userId), eq(exchangeConnection.id, connectionId));

export async function insertConnection(db: Db, userId: string, row: NewConnectionRow): Promise<void> {
  await db.insert(exchangeConnection).values({ ...row, userId });
}

// The connections of the user, in the sequence of their creation: by time, then by rowid.
export async function listConnectionRows(db: Db, userId: string): Promise<ConnectionSummaryRow[]> {
  return db
    .select(summaryColumns)
    .from(exchangeConnection)
    .innerJoin(account, eq(account.id, exchangeConnection.accountId))
    .innerJoin(platform, eq(platform.id, account.platformId))
    .where(eq(exchangeConnection.userId, userId))
    .orderBy(asc(exchangeConnection.createdAt), asc(sql`${exchangeConnection}.rowid`));
}

// The connection of the user with this id, or null.
export async function getConnectionRow(db: Db, userId: string, connectionId: string): Promise<ConnectionRow | null> {
  const rows = await db
    .select({
      ...summaryColumns,
      encryptedKey: exchangeConnection.encryptedKey,
      encryptedSecret: exchangeConnection.encryptedSecret,
      keyVersion: exchangeConnection.keyVersion,
      cursor: exchangeConnection.cursor,
    })
    .from(exchangeConnection)
    .innerJoin(account, eq(account.id, exchangeConnection.accountId))
    .innerJoin(platform, eq(platform.id, account.platformId))
    .where(ofUser(userId, connectionId))
    .limit(1);
  return rows[0] ?? null;
}

// True if the account of the user has a connection.
export async function hasConnectionOnAccount(db: Db, userId: string, accountId: string): Promise<boolean> {
  const rows = await db
    .select({ id: exchangeConnection.id })
    .from(exchangeConnection)
    .where(and(eq(exchangeConnection.userId, userId), eq(exchangeConnection.accountId, accountId)))
    .limit(1);
  return rows.length > 0;
}

// Deletes the connection of the user, thus its encrypted key. True if a row was deleted.
export async function deleteConnection(db: Db, userId: string, connectionId: string): Promise<boolean> {
  const deleted = await db
    .delete(exchangeConnection)
    .where(ofUser(userId, connectionId))
    .returning({ id: exchangeConnection.id });
  return deleted.length > 0;
}

// Takes the lock of a run in one conditional UPDATE: it sets locked_at to `now` only if it is null or
// `lockMs` or more before `now` (the lock of a run that stopped). True if this call took the lock. The
// times are ISO 8601 UTC text of toISOString, thus the text comparison is the time comparison.
export async function acquireLock(
  db: Db,
  userId: string,
  connectionId: string,
  now: string,
  lockMs: number,
): Promise<boolean> {
  const staleAt = new Date(Date.parse(now) - lockMs).toISOString();
  const locked = await db
    .update(exchangeConnection)
    .set({ lockedAt: now })
    .where(
      and(
        ofUser(userId, connectionId),
        or(isNull(exchangeConnection.lockedAt), lte(exchangeConnection.lockedAt, staleAt)),
      ),
    )
    .returning({ id: exchangeConnection.id });
  return locked.length > 0;
}

// Clears the lock only if it still has the value of this run: a later run that took a stale lock
// keeps its own.
export async function releaseLock(db: Db, userId: string, connectionId: string, lockedAt: string): Promise<void> {
  await db
    .update(exchangeConnection)
    .set({ lockedAt: null })
    .where(and(ofUser(userId, connectionId), eq(exchangeConnection.lockedAt, lockedAt)));
}

// Stores the cursor of the last complete page of a run. The type has no null: a run never replaces a
// cursor with null.
export async function setCursor(db: Db, userId: string, connectionId: string, cursor: string): Promise<void> {
  await db.update(exchangeConnection).set({ cursor }).where(ofUser(userId, connectionId));
}

// The end of a run: a run that is DONE sets last_sync_at and clears last_error; a run that FAILED
// sets last_error ("<code>: <message>") and keeps last_sync_at.
export async function setRunOutcome(
  db: Db,
  userId: string,
  connectionId: string,
  outcome: { status: "DONE"; at: string } | { status: "FAILED"; lastError: string },
): Promise<void> {
  await db
    .update(exchangeConnection)
    .set(outcome.status === "DONE" ? { lastSyncAt: outcome.at, lastError: null } : { lastError: outcome.lastError })
    .where(ofUser(userId, connectionId));
}

// THE ONE QUERY OF THE TABLE exchange_connection WITHOUT A USER FILTER (plan 3, Task 5). The id and the
// user of the connections of all the users: the oldest last sync first, a connection with no sync
// before all, then in the sequence of their creation. Only syncAllConnections calls it, for the sync
// job: the job runs the sync of each connection with the user of its row. Never use it for a read or
// a write of one user: use listConnectionRows or getConnectionRow.
export async function listConnectionsOfAllUsers(db: Db): Promise<{ id: string; userId: string }[]> {
  return db
    .select({ id: exchangeConnection.id, userId: exchangeConnection.userId })
    .from(exchangeConnection)
    .orderBy(
      asc(sql`${exchangeConnection.lastSyncAt} IS NOT NULL`),
      asc(exchangeConnection.lastSyncAt),
      asc(exchangeConnection.createdAt),
      asc(sql`${exchangeConnection}.rowid`),
    );
}
