// The queries of the table operation. Each takes the user id, but for one query of the price job:
// listKrakenOperationsOfAllUsers.
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { Db } from "../client";
import { account, agent, asset, operation, userSettings } from "../schema";

type OperationRecord = typeof operation.$inferSelect;

// A row to insert. The user id is a separate argument of insertOperations.
export type NewOperationRow = Omit<OperationRecord, "userId">;

// An operation with its account name, its asset, the current callsign of its agent (null for a
// human or the sync), and the SQLite rowid, which is the second sort key of the list.
export type OperationRow = {
  id: string;
  accountId: string;
  accountName: string;
  asset: { id: string; source: "KRAKEN" | "MANUAL"; symbol: string; name: string; assetClass: string };
  type: "BUY" | "SELL";
  quantity: string;
  unitPrice: string;
  fee: string;
  currency: string;
  executedAt: string;
  origin: "AGENT" | "SYNC" | "MANUAL";
  agentCallsign: string | null;
  activityId: string | null;
  note: string | null;
  voidedAt: string | null;
  rowid: number;
};

// The fields of an operation that the checks of a write and the positions need.
export type ActiveOperationRow = Pick<
  OperationRecord,
  "id" | "accountId" | "assetId" | "type" | "quantity" | "unitPrice" | "fee" | "executedAt"
>;

// An operation that is not void, with its asset, for the positions of a read.
export type ActiveOperationWithAsset = ActiveOperationRow & { asset: AssetOfOperation };

type AssetOfOperation = { id: string; source: "KRAKEN" | "MANUAL"; symbol: string; name: string; assetClass: string };

// An operation of a KRAKEN asset that is not void, with its user, the base currency of that user,
// and the symbol, for the price update.
export type KrakenOperationRow = ActiveOperationRow & { userId: string; baseCurrency: string | null; symbol: string };

// The position in the list after which the next page starts: the time and the rowid of the last row.
export type OperationPosition = { executedAt: string; rowid: number };

const rowid = sql<number>`${operation}.rowid`;

function selectRows(db: Db, userId: string) {
  return db
    .select({
      id: operation.id,
      accountId: operation.accountId,
      accountName: account.name,
      asset: { id: asset.id, source: asset.source, symbol: asset.symbol, name: asset.name, assetClass: asset.assetClass },
      type: operation.type,
      quantity: operation.quantity,
      unitPrice: operation.unitPrice,
      fee: operation.fee,
      currency: operation.currency,
      executedAt: operation.executedAt,
      origin: operation.origin,
      agentCallsign: agent.callsign,
      activityId: operation.activityId,
      note: operation.note,
      voidedAt: operation.voidedAt,
      rowid,
    })
    .from(operation)
    .innerJoin(account, and(eq(account.id, operation.accountId), eq(account.userId, userId)))
    .innerJoin(asset, eq(asset.id, operation.assetId))
    .leftJoin(agent, and(eq(agent.id, operation.agentId), eq(agent.userId, userId)));
}

// Inserts the operations in the sequence of the list, thus their rowids keep that sequence.
export async function insertOperations(db: Db, userId: string, rows: NewOperationRow[]): Promise<void> {
  if (rows.length === 0) return;
  await db.insert(operation).values(rows.map((row) => ({ ...row, userId })));
}

// True if the user has an operation, void or not. Such a user cannot change the base currency.
export async function hasOperation(db: Db, userId: string): Promise<boolean> {
  const rows = await db.select({ id: operation.id }).from(operation).where(eq(operation.userId, userId)).limit(1);
  return rows.length > 0;
}

// The operations of the user that are not void, for the assets, in the sequence of their creation.
export async function listActiveOperationsOfAssets(db: Db, userId: string, assetIds: string[]): Promise<ActiveOperationRow[]> {
  if (assetIds.length === 0) return [];
  return db
    .select({
      id: operation.id,
      accountId: operation.accountId,
      assetId: operation.assetId,
      type: operation.type,
      quantity: operation.quantity,
      unitPrice: operation.unitPrice,
      fee: operation.fee,
      executedAt: operation.executedAt,
    })
    .from(operation)
    .where(and(eq(operation.userId, userId), inArray(operation.assetId, assetIds), isNull(operation.voidedAt)))
    .orderBy(asc(rowid));
}

// The operations of the user that are not void, with their asset, in the sequence of their creation.
export async function listActiveOperationsWithAsset(db: Db, userId: string): Promise<ActiveOperationWithAsset[]> {
  return db
    .select({
      id: operation.id,
      accountId: operation.accountId,
      assetId: operation.assetId,
      type: operation.type,
      quantity: operation.quantity,
      unitPrice: operation.unitPrice,
      fee: operation.fee,
      executedAt: operation.executedAt,
      asset: { id: asset.id, source: asset.source, symbol: asset.symbol, name: asset.name, assetClass: asset.assetClass },
    })
    .from(operation)
    .innerJoin(asset, eq(asset.id, operation.assetId))
    .where(and(eq(operation.userId, userId), isNull(operation.voidedAt)))
    .orderBy(asc(rowid));
}

// The asset if the user has an operation of it, void or not; else null. An asset that only a
// different user holds is null.
export async function findOperatedAsset(db: Db, userId: string, assetId: string): Promise<AssetOfOperation | null> {
  const rows = await db
    .select({ id: asset.id, source: asset.source, symbol: asset.symbol, name: asset.name, assetClass: asset.assetClass })
    .from(operation)
    .innerJoin(asset, eq(asset.id, operation.assetId))
    .where(and(eq(operation.userId, userId), eq(operation.assetId, assetId)))
    .limit(1);
  return rows[0] ?? null;
}

// The state of the operations of the user that some items name: the ids, and the operations whose
// activity id is one of the items. For the provenance mark (spec 7.5).
export async function listOperationStatesOfItems(
  db: Db,
  userId: string,
  items: { activityIds: string[]; operationIds: string[] },
): Promise<Pick<OperationRecord, "id" | "assetId" | "activityId" | "voidedAt">[]> {
  if (items.activityIds.length === 0 && items.operationIds.length === 0) return [];
  return db
    .select({ id: operation.id, assetId: operation.assetId, activityId: operation.activityId, voidedAt: operation.voidedAt })
    .from(operation)
    .where(
      and(
        eq(operation.userId, userId),
        or(
          items.activityIds.length > 0 ? inArray(operation.activityId, items.activityIds) : undefined,
          items.operationIds.length > 0 ? inArray(operation.id, items.operationIds) : undefined,
        ),
      ),
    );
}

function selectKrakenOperations(db: Db) {
  return db
    .select({
      userId: operation.userId,
      baseCurrency: userSettings.baseCurrency,
      symbol: asset.symbol,
      id: operation.id,
      accountId: operation.accountId,
      assetId: operation.assetId,
      type: operation.type,
      quantity: operation.quantity,
      unitPrice: operation.unitPrice,
      fee: operation.fee,
      executedAt: operation.executedAt,
    })
    .from(operation)
    .innerJoin(asset, eq(asset.id, operation.assetId))
    .leftJoin(userSettings, eq(userSettings.userId, operation.userId));
}

// THE ONE QUERY OF A USER TABLE WITHOUT A USER FILTER (plan 1, Global Constraints). The operations
// that are not void of the KRAKEN assets of all the users, by user, then in the sequence of their
// creation. Only refreshPrices calls it, for the price job: the job updates the prices of each asset
// that a user holds. Never use it for a read or a write of one user: use listKrakenOperationsOfUser.
export async function listKrakenOperationsOfAllUsers(db: Db): Promise<KrakenOperationRow[]> {
  return selectKrakenOperations(db)
    .where(and(eq(asset.source, "KRAKEN"), isNull(operation.voidedAt)))
    .orderBy(asc(operation.userId), asc(rowid));
}

// The same rows for one user, in the sequence of their creation.
export async function listKrakenOperationsOfUser(db: Db, userId: string): Promise<KrakenOperationRow[]> {
  return selectKrakenOperations(db)
    .where(and(eq(operation.userId, userId), eq(asset.source, "KRAKEN"), isNull(operation.voidedAt)))
    .orderBy(asc(rowid));
}

// The operation of the user with this id, or null: an operation of a different user is null.
export async function getOperationRow(db: Db, userId: string, operationId: string): Promise<OperationRow | null> {
  const rows = await selectRows(db, userId)
    .where(and(eq(operation.userId, userId), eq(operation.id, operationId)))
    .limit(1);
  return rows[0] ?? null;
}

// The operations of the user that an activity item names: the ids, and the operations whose
// activity id is the item. In the sequence of their creation.
export async function listOperationRowsOfItem(
  db: Db,
  userId: string,
  item: { activityId: string; operationIds: string[] },
): Promise<OperationRow[]> {
  return selectRows(db, userId)
    .where(
      and(
        eq(operation.userId, userId),
        or(
          eq(operation.activityId, item.activityId),
          item.operationIds.length > 0 ? inArray(operation.id, item.operationIds) : undefined,
        ),
      ),
    )
    .orderBy(asc(rowid));
}

// One page of the operations of the user, the most recent execution time first, then by rowid.
// `after` null starts at the most recent operation. `from` and `to` are UTC ISO times, inclusive.
export async function listOperationRows(
  db: Db,
  userId: string,
  page: {
    accountId: string | null;
    assetId: string | null;
    from: string | null;
    to: string | null;
    includeVoided: boolean;
    after: OperationPosition | null;
    limit: number;
  },
): Promise<OperationRow[]> {
  const { after } = page;
  return selectRows(db, userId)
    .where(
      and(
        eq(operation.userId, userId),
        page.accountId !== null ? eq(operation.accountId, page.accountId) : undefined,
        page.assetId !== null ? eq(operation.assetId, page.assetId) : undefined,
        page.from !== null ? gte(operation.executedAt, page.from) : undefined,
        page.to !== null ? lte(operation.executedAt, page.to) : undefined,
        page.includeVoided ? undefined : isNull(operation.voidedAt),
        after
          ? or(
              lt(operation.executedAt, after.executedAt),
              and(eq(operation.executedAt, after.executedAt), sql`${rowid} < ${after.rowid}`),
            )
          : undefined,
      ),
    )
    .orderBy(desc(operation.executedAt), desc(rowid))
    .limit(page.limit);
}

// Sets the void time of the operation of the user (null restores it). True if the row changed:
// a void needs an active operation, a restore a void one.
export async function setOperationVoidedAt(
  db: Db,
  userId: string,
  operationId: string,
  voidedAt: string | null,
): Promise<boolean> {
  const changed = await db
    .update(operation)
    .set({ voidedAt })
    .where(
      and(
        eq(operation.userId, userId),
        eq(operation.id, operationId),
        voidedAt === null ? isNotNull(operation.voidedAt) : isNull(operation.voidedAt),
      ),
    )
    .returning({ id: operation.id });
  return changed.length > 0;
}
