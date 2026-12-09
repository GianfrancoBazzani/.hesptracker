// The run of the sync (plan 3; spec, section 8.1, steps 3 to 9, and 8.2): the lock, the pages of
// closed orders, the cursor, the counts, and one SYNC_RUN item. The connector reads the exchange; the
// core writes through the common write path. No key, and no text of an error of the exchange, goes
// to a result, the database, or an item: the detail goes only to the log, after `scrub`.
import type { ClosedOrder, Credentials } from "@/connectors/exchange-connector";
import { inTransaction } from "@/db/client";
import { findAsset } from "@/db/queries/asset";
import {
  acquireLock,
  getConnectionRow,
  listConnectionsOfAllUsers,
  releaseLock,
  setCursor,
  setRunOutcome,
  type ConnectionRow,
} from "@/db/queries/exchange-connection";
import { findOperationByExternalId, setActivityOfSyncOperations } from "@/db/queries/operation";
import { getSettingsRow } from "@/db/queries/settings";
import { addActivity, type SyncRunData } from "./activity";
import type { Actor } from "./actor";
import { CoreError } from "./errors";
import { adoptOperation } from "./operations/adopt";
import { writeOperations, type Issue, type OperationInput } from "./operations/write";
import { decryptSecret, scrub } from "./secrets";
import type { SyncDeps } from "./sync-deps";
import { SYNC_BUDGET_MS, SYNC_LOCK_MS, SYNC_PAGE_SIZE, isFiatCurrency } from "./sync-limits";

type SyncActor = Extract<Actor, { kind: "sync" }>;

type SkippedOrder = { externalId: string; pair: string; reason: string };

// The result of a run (plan 3, "Contract of this plan").
export type SyncResult = {
  activityId: string;
  status: "DONE" | "FAILED";
  written: number;
  adopted: number;
  skipped: SkippedOrder[];
  skippedOtherCurrency: { count: number; pairs: string[] }; // each pair one time
  skippedCount: number; // skipped.length + skippedOtherCurrency.count
  hasMore: boolean; // the connector has orders after the stored cursor
  error: { code: string; message: string } | null;
};

// The counts of a run, page after page.
type Counts = { written: number; adoptedIds: string[]; skipped: SkippedOrder[]; otherCurrency: { count: number; pairs: string[] } };

// A sync of one connection of the user, started by the human or by an agent of the user. The
// deadline is SYNC_BUDGET_MS from now. A connection of a different user gives NOT_FOUND.
export async function syncNow(deps: SyncDeps, actor: Actor, input: { connectionId: string }): Promise<SyncResult> {
  if (actor.kind === "sync")
    throw new CoreError("NOT_ALLOWED", "The sync does not start a sync. Ask the user or an agent to do it.");
  const startedBy = actor.kind === "human" ? "human" : actor.callsign;
  const deadline = new Date(deps.now().getTime() + SYNC_BUDGET_MS);
  return runSync(deps, { kind: "sync", userId: actor.userId, startedBy }, input.connectionId, deadline);
}

// The sync job: a run of each connection of all the users, the oldest last sync first, within one
// deadline of SYNC_BUDGET_MS for all the runs. A connection whose lock is active, or that was removed
// after the list, is no run. A different error of one run is logged and counted as a failed run,
// thus it does not stop the runs of the other users. It is the only function of the sync that reads
// the records of all the users; each run reads and writes with the user of its connection.
export async function syncAllConnections(deps: SyncDeps): Promise<{ runs: number; failed: number }> {
  const deadline = new Date(deps.now().getTime() + SYNC_BUDGET_MS);
  let runs = 0;
  let failed = 0;
  for (const connection of await listConnectionsOfAllUsers(deps.db)) {
    if (deps.now().getTime() >= deadline.getTime()) break;
    const actor: SyncActor = { kind: "sync", userId: connection.userId, startedBy: "schedule" };
    try {
      const result = await runSync(deps, actor, connection.id, deadline);
      runs += 1;
      if (result.status === "FAILED") failed += 1;
    } catch (error) {
      if (error instanceof CoreError && (error.code === "SYNC_ALREADY_RUNNING" || error.code === "NOT_FOUND")) continue;
      // The run threw after its lock: its item or the end of its connection was not written.
      deps.log.error("A sync run of the job failed.", {
        connectionId: connection.id,
        code: error instanceof CoreError ? error.code : "INTERNAL",
        error: detailOf(error),
      });
      runs += 1;
      failed += 1;
    }
  }
  return { runs, failed };
}

// One run of the sync of a connection of the actor's user (spec 8.1, steps 4 to 9):
// 1. The lock. A lock that is active gives SYNC_ALREADY_RUNNING, and such a run adds no item.
// 2. In a try block that starts at once after the lock: the key, the connector, and the pages. After
//    each complete page, the cursor of the page is stored. The run continues while the connector has
//    more orders, and stops before a page that would end after the deadline: the measure is the
//    longest page of this run.
// 3. A thrown error stops the pages: an error of the connector, of the database, or of the price
//    provider (spec 8.2, Errors). The cursor of the last complete page stays.
// 4. Always, in one transaction: one SYNC_RUN item, the item on each SYNC operation of the account
//    with no item (also the operations of a run that stopped before its end), and the end of the run
//    on the connection. Then the lock is released.
export async function runSync(deps: SyncDeps, actor: SyncActor, connectionId: string, deadline: Date): Promise<SyncResult> {
  const userId = actor.userId;
  const connection = typeof connectionId === "string" ? await getConnectionRow(deps.db, userId, connectionId) : null;
  if (!connection) throw new CoreError("NOT_FOUND", "No connection has this id. List the connections to get the ids.");
  const lockedAt = deps.now().toISOString();
  if (!(await acquireLock(deps.db, userId, connection.id, lockedAt, SYNC_LOCK_MS)))
    throw new CoreError("SYNC_ALREADY_RUNNING", "A sync of this connection already runs. Try again when it ends.");

  try {
    const counts: Counts = { written: 0, adoptedIds: [], skipped: [], otherCurrency: { count: 0, pairs: [] } };
    // True until a complete page says that no order remains: a run that failed has not read all.
    let hasMore = true;
    let error: SyncResult["error"] = null;
    let secrets: string[] = [];
    try {
      const credentials = decryptCredentials(deps, userId, connection);
      secrets = [credentials.apiKey, credentials.apiSecret];
      const connector = deps.connectors.get(connection.platformSlug);
      if (!connector) throw new CoreError("INTERNAL", "No connector exists for this exchange.");
      let cursor = connection.cursor;
      let longestPageMs = 0;
      // The external ids of this run: an order at the limit of two pages can come two times.
      const seen = new Set<string>();
      for (;;) {
        const startedAt = deps.now().getTime();
        const page = await connector.getClosedOrdersAfter(credentials, cursor, SYNC_PAGE_SIZE);
        await syncPage(deps, actor, connection.accountId, page.orders, seen, counts);
        const moved = page.nextCursor !== null && page.nextCursor !== cursor;
        if (page.nextCursor !== null) {
          await setCursor(deps.db, userId, connection.id, page.nextCursor);
          cursor = page.nextCursor;
        }
        hasMore = page.hasMore;
        longestPageMs = Math.max(longestPageMs, deps.now().getTime() - startedAt);
        const remainingMs = deadline.getTime() - deps.now().getTime();
        // A cursor that did not move would give the same page again. If more orders remain, the run
        // cannot get them: this is an error, and not the end of a correct run.
        if (hasMore && !moved)
          throw new CoreError(
            "CONNECTOR_UNAVAILABLE",
            "The exchange gave the same page of orders again, thus the sync cannot get the later orders. Tell the team: the sync of this connection needs a correction.",
          );
        if (!hasMore || remainingMs <= 0 || remainingMs < longestPageMs) break;
      }
    } catch (thrown) {
      error = failureOf(deps, connection.id, thrown, secrets);
    }

    const status = error === null ? "DONE" : "FAILED";
    const data: SyncRunData = {
      startedBy: actor.startedBy,
      connectionId: connection.id,
      platformName: connection.platformName,
      written: counts.written,
      adopted: counts.adoptedIds.length,
      adoptedIds: counts.adoptedIds,
      skipped: counts.skipped,
      skippedOtherCurrency: counts.otherCurrency,
      skippedCount: counts.skipped.length + counts.otherCurrency.count,
      ...(error === null ? {} : { error }),
    };
    const activityId = await inTransaction(deps.db, async (tx) => {
      const id = await addActivity(tx, deps, actor, { type: "SYNC_RUN", status, data });
      await setActivityOfSyncOperations(tx, userId, connection.accountId, id);
      await setRunOutcome(
        tx,
        userId,
        connection.id,
        error === null
          ? { status: "DONE", at: deps.now().toISOString() }
          : { status: "FAILED", lastError: `${error.code}: ${error.message}` },
      );
      return id;
    });
    return {
      activityId,
      status,
      written: data.written,
      adopted: data.adopted,
      skipped: data.skipped,
      skippedOtherCurrency: data.skippedOtherCurrency,
      skippedCount: data.skippedCount,
      hasMore,
      error,
    };
  } finally {
    await releaseLock(deps.db, userId, connection.id, lockedAt);
  }
}

// The orders of one page (plan 3, Task 5, steps 3 and 4), in this sequence for each order:
// - an external id that this run already had: nothing (a page can repeat an order);
// - an order that the tracker cannot record: skipped, with its reason;
// - an external id that the account already has, also on a voided operation: nothing;
// - an order in the base currency of the user that adoptOperation adopts: adopted. An order in a
//   different currency is never adopted, as it would put its price on an operation in the base
//   currency; with no base currency, no operation of an agent exists to adopt;
// - else, the order goes to the one write of the page.
// The checks and the adoptions run in one transaction; the write runs after it, because it can call
// the price provider. The counts change only after each step commits.
async function syncPage(
  deps: SyncDeps,
  actor: SyncActor,
  accountId: string,
  orders: ClosedOrder[],
  seen: Set<string>,
  counts: Counts,
): Promise<void> {
  const userId = actor.userId;
  const checked = await inTransaction(deps.db, async (tx) => {
    const baseCurrency = (await getSettingsRow(tx, userId))?.baseCurrency ?? null;
    const skipped: SkippedOrder[] = [];
    const adoptedIds: string[] = [];
    const toWrite: ClosedOrder[] = [];
    const otherCurrency: ClosedOrder[] = [];
    const ofPage = new Set<string>();
    for (const order of orders) {
      if (seen.has(order.externalId) || ofPage.has(order.externalId)) continue;
      ofPage.add(order.externalId);
      if (order.unsupported) {
        skipped.push({ externalId: order.externalId, pair: pairOf(order), reason: order.unsupported });
        continue;
      }
      if (await findOperationByExternalId(tx, userId, accountId, order.externalId)) continue;
      // With no base currency, the first written order sets it. Only a fiat quote can be the base
      // currency (spec 6.4): an order with a different quote is an order in a different currency.
      if (baseCurrency === null && !isFiatCurrency(order.quote)) {
        otherCurrency.push(order);
        continue;
      }
      if (baseCurrency !== null && order.quote === baseCurrency) {
        const asset = await findAsset(tx, "KRAKEN", order.base);
        const adoptedId = asset
          ? await adoptOperation(tx, deps, userId, {
              accountId,
              assetId: asset.id,
              type: order.side,
              quantity: order.quantity,
              unitPrice: order.averagePrice,
              fee: order.fee,
              executedAt: order.closedAt,
              externalId: order.externalId,
            })
          : null;
        if (adoptedId !== null) {
          adoptedIds.push(adoptedId);
          continue;
        }
      }
      toWrite.push(order);
    }
    return { ofPage, skipped, adoptedIds, toWrite, otherCurrency };
  });
  for (const id of checked.ofPage) seen.add(id);
  counts.skipped.push(...checked.skipped);
  counts.adoptedIds.push(...checked.adoptedIds);
  const countOtherCurrency = (order: ClosedOrder) => {
    counts.otherCurrency.count += 1;
    const pair = pairOf(order);
    if (!counts.otherCurrency.pairs.includes(pair)) counts.otherCurrency.pairs.push(pair);
  };
  checked.otherCurrency.forEach(countOtherCurrency);
  if (checked.toWrite.length === 0) return;

  const result = await writeOperations(deps, actor, { operations: checked.toWrite.map((order) => toInput(accountId, order)) });
  counts.written += result.operations.length;
  // An operation can have more than one issue: each skipped order counts one time. CURRENCY_MISMATCH
  // makes it an order in a different currency; else the first issue is the reason.
  const issuesOf = new Map<number, Issue[]>();
  for (const issue of result.skipped) issuesOf.set(issue.index, [...(issuesOf.get(issue.index) ?? []), issue]);
  for (const [index, issues] of [...issuesOf].sort(([a], [b]) => a - b)) {
    const order = checked.toWrite[index];
    if (!order) throw new CoreError("INTERNAL", "The write of the sync gave an issue that is not of an order of the page.");
    if (issues.some((issue) => issue.code === "CURRENCY_MISMATCH")) {
      countOtherCurrency(order);
    } else {
      counts.skipped.push({ externalId: order.externalId, pair: pairOf(order), reason: issues[0].code });
    }
  }
}

// An order as an operation of the write path: the base is the KRAKEN symbol, the quote is the
// currency, and the average price is the unit price.
function toInput(accountId: string, order: ClosedOrder): OperationInput {
  return {
    accountId,
    asset: { source: "KRAKEN", symbol: order.base },
    type: order.side,
    quantity: order.quantity,
    unitPrice: order.averagePrice,
    fee: order.fee,
    currency: order.quote,
    executedAt: order.closedAt,
    externalId: order.externalId,
  };
}

// The pair of an order, for example "BTC/EUR". An order on a pair that the connector does not know has
// no quote: its pair is the text of the exchange alone.
function pairOf(order: ClosedOrder): string {
  return order.quote === "" ? order.base : `${order.base}/${order.quote}`;
}

// The key and the secret of the connection. A value that does not decrypt throws INTERNAL.
function decryptCredentials(deps: SyncDeps, userId: string, connection: ConnectionRow): Credentials {
  return {
    apiKey: decryptSecret(deps.keyRing, connection.encryptedKey, { userId, connectionId: connection.id, field: "key" }),
    apiSecret: decryptSecret(deps.keyRing, connection.encryptedSecret, { userId, connectionId: connection.id, field: "secret" }),
  };
}

// The error of a run. Its detail, and the detail of its cause, go to the log after the key and the
// secret are removed. The result, the item, and the connection get the code and the message of a
// CoreError, or INTERNAL for a different error.
function failureOf(deps: SyncDeps, connectionId: string, error: unknown, secrets: string[]): { code: string; message: string } {
  const cause = error instanceof Error ? error.cause : undefined;
  const code = error instanceof CoreError ? error.code : "INTERNAL";
  deps.log.error("A sync run failed.", {
    connectionId,
    code,
    error: scrub(detailOf(error), secrets),
    ...(cause === undefined ? {} : { cause: scrub(detailOf(cause), secrets) }),
  });
  return error instanceof CoreError
    ? { code, message: scrub(error.message, secrets) }
    : { code: "INTERNAL", message: "Something went wrong." };
}

// The name and the message of an error, never the Error object: the logger writes its stack.
function detailOf(value: unknown): string {
  return value instanceof Error ? `${value.name}: ${value.message}` : String(value);
}
