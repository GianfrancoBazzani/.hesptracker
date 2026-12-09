// The connections of a user to an exchange (plan 3; spec, sections 8 and 10): add, remove, and list,
// and the detection of the base currency. A key comes in only from the human, through the Settings
// page. It is encrypted before the write, and no result, error, log line, or activity item holds it.
import { randomUUID } from "node:crypto";
import type { ClosedOrder, Credentials } from "@/connectors/exchange-connector";
import { inTransaction, type Db } from "@/db/client";
import { listAccountRows, type AccountRow } from "@/db/queries/account";
import {
  deleteConnection,
  getConnectionRow,
  hasConnectionOnAccount,
  insertConnection,
  listConnectionRows,
  type ConnectionSummaryRow,
} from "@/db/queries/exchange-connection";
import { setBaseCurrencyIfNull } from "@/db/queries/settings";
import { createAccountInTx } from "./accounts";
import { addActivity } from "./activity";
import { requireHuman, type Actor } from "./actor";
import type { Deps } from "./deps";
import { CoreError } from "./errors";
import { encryptSecret, keyVersionOf, scrub, type Bind } from "./secrets";
import type { SyncDeps } from "./sync-deps";
import { BASE_CURRENCY_SAMPLE, SYNC_LOCK_MS, isFiatCurrency } from "./sync-limits";

// A connection as a result gives it. It has no key field.
export type ConnectionView = {
  id: string;
  accountId: string;
  accountName: string;
  platformName: string;
  lastSyncAt: string | null;
  lastError: string | null; // "<code>: <message>" of the last run that failed
  syncing: boolean;
};

// Kraken is the only exchange of the first version. A new account on it gets this name.
const KRAKEN = { slug: "kraken", name: "Kraken" };

// Adds a connection with a read-only key of Kraken. Only the human can call it: a key must not come
// from an agent. The checks of the stored state run before the call to Kraken, so that a wrong
// choice does not send the key, and again in the transaction of the write (R31), so that two
// parallel calls cannot make two connections. The call to Kraken runs outside the transaction: it
// checks the key and gives the recent orders for the detection of the base currency. If it fails,
// nothing is stored and no item is added.
export async function addConnection(
  deps: SyncDeps,
  actor: Actor,
  input: { apiKey: string; apiSecret: string; accountId?: string },
): Promise<ConnectionView> {
  requireHuman(actor);
  const userId = actor.userId;
  const credentials = toCredentials(input);
  const before = await chooseAccount(deps.db, userId, input.accountId);

  const connector = deps.connectors.get(before?.platform.slug ?? KRAKEN.slug);
  if (!connector) throw new CoreError("INTERNAL", "No connector exists for this exchange.");
  let recent: ClosedOrder[];
  try {
    recent = await connector.checkAndGetRecent(credentials, BASE_CURRENCY_SAMPLE);
  } catch (error) {
    throw checkFailure(deps, error, credentials);
  }

  return inTransaction(deps.db, async (tx) => {
    const chosen = await chooseAccount(tx, userId, input.accountId);
    const target = chosen
      ? { id: chosen.id, name: chosen.name, platformName: chosen.platform.name }
      : await createKrakenAccount(tx, deps, actor);
    // An upsert in one statement: it sets the base currency only if the user has none (R12).
    const currency = detectBaseCurrency(recent);
    if (currency !== null) await setBaseCurrencyIfNull(tx, userId, currency);

    const id = randomUUID();
    const bind = (field: Bind["field"]): Bind => ({ userId, connectionId: id, field });
    const encryptedKey = encryptSecret(deps.keyRing, credentials.apiKey, bind("key"));
    const encryptedSecret = encryptSecret(deps.keyRing, credentials.apiSecret, bind("secret"));
    await insertConnection(tx, userId, {
      id,
      accountId: target.id,
      encryptedKey,
      encryptedSecret,
      keyVersion: keyVersionOf(encryptedKey),
      cursor: null,
      lockedAt: null,
      lastSyncAt: null,
      lastError: null,
      createdAt: deps.now().toISOString(),
    });
    await addActivity(tx, deps, actor, {
      type: "CONNECTION_ADDED",
      data: { accountName: target.name, platformName: target.platformName },
    });
    return {
      id,
      accountId: target.id,
      accountName: target.name,
      platformName: target.platformName,
      lastSyncAt: null,
      lastError: null,
      syncing: false,
    };
  });
}

// Removes a connection of the user, thus its encrypted key, and adds a CONNECTION_REMOVED item. The
// operations of the sync and the account stay. Only the human can call it. A connection whose run
// holds the lock is not removed.
export async function removeConnection(deps: Deps, actor: Actor, connectionId: string): Promise<void> {
  requireHuman(actor);
  await inTransaction(deps.db, async (tx) => {
    const row = await getConnectionRow(tx, actor.userId, connectionId);
    if (!row) throw new CoreError("NOT_FOUND", "No connection has this id. List the connections to get the ids.");
    if (isSyncing(row.lockedAt, deps.now()))
      throw new CoreError("SYNC_ALREADY_RUNNING", "A sync of this connection runs now. Remove it when the sync ends.");
    await deleteConnection(tx, actor.userId, connectionId);
    await addActivity(tx, deps, actor, {
      type: "CONNECTION_REMOVED",
      data: { accountName: row.accountName, platformName: row.platformName },
    });
  });
}

// The connections of the user, in the sequence of their creation. Any actor of the user reads them.
export async function listConnections(deps: Deps, actor: Actor): Promise<ConnectionView[]> {
  const now = deps.now();
  return (await listConnectionRows(deps.db, actor.userId)).map((row) => toView(row, now));
}

// The base currency of a new user (spec, section 6.4): the fiat quote currency that occurs most
// frequently. With an equal count, the quote of the most recent order. With no order with a fiat
// quote, null: the user sets the base currency in the settings.
// An order on a pair that the connector does not know has no quote, and does not count.
export function detectBaseCurrency(orders: ClosedOrder[]): string | null {
  const byQuote = new Map<string, { count: number; latest: string }>();
  for (const o of orders) {
    if (!o.quote || !isFiatCurrency(o.quote)) continue;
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

// A run holds the lock if locked_at is newer than SYNC_LOCK_MS. An older lock is the lock of a run
// that stopped: acquireLock takes it.
function isSyncing(lockedAt: string | null, now: Date): boolean {
  return lockedAt !== null && Date.parse(lockedAt) > now.getTime() - SYNC_LOCK_MS;
}

function toView(row: ConnectionSummaryRow, now: Date): ConnectionView {
  return {
    id: row.id,
    accountId: row.accountId,
    accountName: row.accountName,
    platformName: row.platformName,
    lastSyncAt: row.lastSyncAt,
    lastError: row.lastError,
    syncing: isSyncing(row.lockedAt, now),
  };
}

// The key and the secret, without the spaces that a paste can add. An empty value is not sent to Kraken.
function toCredentials(input: { apiKey: unknown; apiSecret: unknown }): Credentials {
  const apiKey = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
  const apiSecret = typeof input.apiSecret === "string" ? input.apiSecret.trim() : "";
  if (apiKey === "" || apiSecret === "")
    throw new CoreError("INVALID_FIELD", "Give the API key and the private key of a read-only key of Kraken.");
  return { apiKey, apiSecret };
}

// The Kraken account that gets the connection, read through `db` (the Db or a transaction): the
// account of `accountId`, or the one Kraken account of the user. Null if the user has no Kraken
// account: the transaction creates one.
async function chooseAccount(db: Db, userId: string, accountId: string | undefined): Promise<AccountRow | null> {
  const accounts = (await listAccountRows(db, userId)).filter((a) => a.platform.slug === KRAKEN.slug);
  let chosen: AccountRow | null;
  if (accountId !== undefined) {
    chosen = accounts.find((a) => a.id === accountId) ?? null;
    if (!chosen)
      throw new CoreError(
        "ACCOUNT_NOT_FOUND",
        "This account is not one of your Kraken accounts. Choose one of your Kraken accounts, or none to create one.",
      );
  } else if (accounts.length > 1) {
    throw new CoreError("ACCOUNT_CHOICE_REQUIRED", "You have more than one Kraken account. Choose the account of this key.");
  } else {
    chosen = accounts[0] ?? null;
  }
  if (chosen && (await hasConnectionOnAccount(db, userId, chosen.id)))
    throw new CoreError(
      "CONNECTION_EXISTS",
      `The account ${chosen.name} already has a connection. Remove the connection to give a new key.`,
    );
  return chosen;
}

async function createKrakenAccount(
  tx: Db,
  deps: Deps,
  actor: Actor,
): Promise<{ id: string; name: string; platformName: string }> {
  const created = await createAccountInTx(tx, deps, actor, { platformName: KRAKEN.name, name: KRAKEN.name });
  return { id: created.id, name: created.name, platformName: created.platform.name };
}

// The error of the call to Kraken. Its detail, and the detail of its cause, go to the log after the
// key and the secret are removed. The caller gets the code and the message of a CoreError, without
// its cause, or INTERNAL for a different error.
function checkFailure(deps: Deps, error: unknown, credentials: Credentials): CoreError {
  const secrets = [credentials.apiKey, credentials.apiSecret];
  const cause = error instanceof Error ? error.cause : undefined;
  deps.log.error("The check of a new exchange key failed.", {
    code: error instanceof CoreError ? error.code : "INTERNAL",
    error: scrub(detailOf(error), secrets),
    ...(cause === undefined ? {} : { cause: scrub(detailOf(cause), secrets) }),
  });
  return error instanceof CoreError
    ? new CoreError(error.code, scrub(error.message, secrets))
    : new CoreError("INTERNAL", "Something went wrong.");
}

function detailOf(value: unknown): string {
  return value instanceof Error ? `${value.name}: ${value.message}` : String(value);
}
