import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addConnection,
  CoreError,
  createAccount,
  getSettings,
  listAccounts,
  listActivity,
  listConnections,
  listOperations,
  removeConnection,
} from "@/core";
import type { Actor, ActivityType, AgentActor } from "@/core";
import { detectBaseCurrency } from "@/core/connections";
import { writeOperations } from "@/core/operations/write";
import { decryptSecret } from "@/core/secrets";
import { SYNC_LOCK_MS } from "@/core/sync-limits";
import { acquireLock, releaseLock } from "@/db/queries/exchange-connection";
import { rawQuery } from "@/db/raw";
import { makeAccount, makeAgent, makeUser, op } from "../helpers";
import { k, makeConnection, makeSyncTestDeps, type SyncTestDeps } from "../sync-helpers";

describe("detection of the base currency", () => {
  it("gives the most frequent quote currency; with an equal count, the quote of the most recent order", () => {
    expect(detectBaseCurrency([k("a", "BTC", "EUR", "BUY", "1"), k("b", "BTC", "USD", "BUY", "1"), k("c", "ETH", "EUR", "BUY", "1")])).toBe("EUR");
    expect(detectBaseCurrency([k("a", "BTC", "EUR", "BUY", "1", "2026-12-01T00:00:00Z"), k("b", "BTC", "USD", "BUY", "1", "2026-12-02T00:00:00Z")])).toBe("USD");
    expect(detectBaseCurrency([k("b", "BTC", "USD", "BUY", "1", "2026-12-02T00:00:00Z"), k("a", "BTC", "EUR", "BUY", "1", "2026-12-01T00:00:00Z")])).toBe("USD"); // not the sequence of the list
    // Only a fiat quote counts: the base currency locks after the first operation, and a portfolio value
    // in BTC or USDT is not what the user wants. One EUR order against three orders with a crypto quote: EUR.
    const crypto = [k("c1", "ETH", "BTC", "BUY", "1"), k("c2", "ETH", "BTC", "SELL", "1"), k("c3", "BTC", "USDT", "BUY", "1")];
    expect(detectBaseCurrency([k("a", "BTC", "EUR", "BUY", "1", "2026-11-01T00:00:00Z"), ...crypto])).toBe("EUR");
    expect(detectBaseCurrency(crypto)).toBeNull(); // no fiat quote: the user sets the base currency in the settings
    expect(detectBaseCurrency([])).toBeNull();
    // an order on a pair that the connector does not know has no quote: it does not count
    const unknown = { ...k("u", "XBTGBP", "", "BUY", "1"), unsupported: "unknown pair" };
    expect(detectBaseCurrency([k("a", "BTC", "EUR", "BUY", "1"), unknown, { ...unknown, externalId: "v" }])).toBe("EUR");
    expect(detectBaseCurrency([unknown])).toBeNull();
  });
});

// The connections of a user to an exchange (plan 3, Task 4). `human` and `agent` are of a user with
// no account, no base currency, and no row of settings, as a real user (R12).
describe("the exchange connections", () => {
  const keys = { apiKey: "TEST-KEY-123", apiSecret: "TEST-SECRET-456" };
  let deps: SyncTestDeps;
  let userId: string;
  let human: Actor;
  let agent: AgentActor;

  beforeEach(async () => {
    deps = await makeSyncTestDeps();
    ({ userId, human } = await makeUser(deps));
    await rawQuery(deps.db, "DELETE FROM user_settings WHERE user_id = ?", [userId]);
    agent = await makeAgent(deps, userId);
    // two orders in EUR and one in USD: the detected base currency is EUR
    deps.connector.setOrders([k("K1", "BTC", "EUR", "BUY", "1"), k("K2", "ETH", "EUR", "BUY", "1"), k("K3", "BTC", "USD", "BUY", "1")]);
  });

  async function itemsOfType(actor: Actor, type: ActivityType) {
    return (await listActivity(deps, actor, {})).items.filter((item) => item.type === type);
  }

  async function connectionCount(ofUserId: string): Promise<number> {
    const rows = await rawQuery(deps.db, "SELECT COUNT(*) AS n FROM exchange_connection WHERE user_id = ?", [ofUserId]);
    return Number(rows[0].n);
  }

  it("adds a connection: a Kraken account, the detected base currency, the encrypted key, and the items", async () => {
    const c = await addConnection(deps, human, { apiKey: "PLAIN-KEY-123", apiSecret: "PLAIN-SECRET-456" });
    expect(c).toEqual({ id: expect.any(String), accountId: expect.any(String), accountName: "Kraken", platformName: "Kraken", lastSyncAt: null, lastError: null, syncing: false });
    expect(await listAccounts(deps, human)).toMatchObject([{ id: c.accountId, name: "Kraken", platform: { name: "Kraken", slug: "kraken" } }]);
    expect((await getSettings(deps, human)).baseCurrency).toBe("EUR"); // detected
    const row = (await rawQuery(deps.db, "SELECT * FROM exchange_connection WHERE id = ?", [c.id]))[0];
    expect(JSON.stringify(row)).not.toMatch(/PLAIN-KEY-123|PLAIN-SECRET-456/);
    expect(row).toMatchObject({ user_id: userId, account_id: c.accountId, key_version: 1, cursor: null, locked_at: null });
    expect(decryptSecret(deps.keyRing, String(row.encrypted_key), { userId, connectionId: c.id, field: "key" })).toBe("PLAIN-KEY-123");
    expect(decryptSecret(deps.keyRing, String(row.encrypted_secret), { userId, connectionId: c.id, field: "secret" })).toBe("PLAIN-SECRET-456");
    expect(await itemsOfType(human, "ACCOUNT_CREATED")).toMatchObject([{ actor: "HUMAN", data: { accountName: "Kraken", platformName: "Kraken" } }]);
    expect(await itemsOfType(human, "CONNECTION_ADDED")).toMatchObject([{ actor: "HUMAN", data: { accountName: "Kraken", platformName: "Kraken" } }]);
    expect(await listConnections(deps, human)).toEqual([c]);
    expect(await listConnections(deps, agent)).toEqual([c]); // an agent of the user reads it

    // each of these stops before the call to Kraken: no key goes to the exchange
    const check = vi.spyOn(deps.connector, "checkAndGetRecent");
    await expect(addConnection(deps, human, keys)).rejects.toMatchObject({ code: "CONNECTION_EXISTS" });
    await expect(addConnection(deps, agent, keys)).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    await expect(addConnection(deps, { kind: "sync", userId, startedBy: "schedule" }, keys)).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    expect(check).not.toHaveBeenCalled();
    expect(await connectionCount(userId)).toBe(1);
    expect((await listActivity(deps, human, {})).items).toHaveLength(2);
  });

  it("chooses the Kraken account of the user, and keeps a base currency that is set", async () => {
    const c = await addConnection(deps, human, keys);
    const check = vi.spyOn(deps.connector, "checkAndGetRecent");
    // a user with two Kraken accounts
    const two = await makeUser(deps);
    await makeAccount(deps, two.human);
    const second = (await createAccount(deps, two.human, { platformName: "Kraken", name: "Second" })).id; // the same name gives the same account
    await expect(addConnection(deps, two.human, keys)).rejects.toMatchObject({ code: "ACCOUNT_CHOICE_REQUIRED" });
    // an account of a different user, or an account that is not on Kraken
    const fresh = await makeUser(deps);
    const broker = await makeAccount(deps, fresh.human, "Broker");
    await expect(addConnection(deps, fresh.human, { ...keys, accountId: c.accountId })).rejects.toMatchObject({ code: "ACCOUNT_NOT_FOUND" });
    await expect(addConnection(deps, fresh.human, { ...keys, accountId: broker.id })).rejects.toMatchObject({ code: "ACCOUNT_NOT_FOUND" });
    expect(check).not.toHaveBeenCalled();
    expect(await listAccounts(deps, fresh.human)).toHaveLength(1);
    expect(await connectionCount(fresh.userId)).toBe(0);

    expect(await addConnection(deps, two.human, { ...keys, accountId: second })).toMatchObject({ accountId: second, accountName: "Second" });
    // a user with one Kraken account: the connection goes to it, and no account is created
    const one = await makeUser(deps);
    const main = await makeAccount(deps, one.human);
    expect(await addConnection(deps, one.human, keys)).toMatchObject({ accountId: main.id, accountName: "Main", platformName: "Kraken" });
    expect(await listAccounts(deps, one.human)).toHaveLength(1);
    // a base currency that is already set stays
    const usd = await makeUser(deps, { baseCurrency: "USD" });
    await addConnection(deps, usd.human, keys);
    expect((await getSettings(deps, usd.human)).baseCurrency).toBe("USD");
    // no recent order: the base currency stays empty
    const empty = await makeUser(deps);
    deps.connector.setOrders([]);
    await addConnection(deps, empty.human, keys);
    expect((await getSettings(deps, empty.human)).baseCurrency).toBeNull();
  });

  it("stores nothing for a key that Kraken does not accept, and gives and logs no key (Review Focus 1, 2)", async () => {
    const bad = await makeUser(deps);
    deps.connector.rejectKey();
    await expect(addConnection(deps, bad.human, { apiKey: "BAD", apiSecret: "BAD" })).rejects.toMatchObject({ code: "CONNECTOR_AUTH" });
    // an error that is not a CoreError, with the key in its text
    deps.connector.failCheck(new Error("EAPI error key=PLAIN-KEY-123 sign=PLAIN-SECRET-456"));
    const e = await addConnection(deps, bad.human, { apiKey: "PLAIN-KEY-123", apiSecret: "PLAIN-SECRET-456" }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(CoreError);
    expect(e).toMatchObject({ code: "INTERNAL", message: "Something went wrong." });
    // a CoreError of the connector whose cause holds the key: the caller gets its code and message only
    const wrapped = new CoreError("CONNECTOR_UNAVAILABLE", "Kraken did not answer. Try again later.");
    wrapped.cause = new Error("ETIMEDOUT nonce PLAIN-KEY-123 PLAIN-SECRET-456");
    deps.connector.failCheck(wrapped);
    const u = await addConnection(deps, bad.human, { apiKey: "PLAIN-KEY-123", apiSecret: "PLAIN-SECRET-456" }).catch((x: unknown) => x);
    expect(u).toBeInstanceOf(CoreError);
    expect(u).toMatchObject({ code: "CONNECTOR_UNAVAILABLE", message: "Kraken did not answer. Try again later." });
    expect((u as CoreError).cause).toBeUndefined();
    expect(String((u as CoreError).stack)).not.toMatch(/PLAIN-KEY-123|PLAIN-SECRET-456/);
    // the detail is in the log, without the key and the secret
    const log = deps.logLines.join("\n");
    expect(log).toContain("EAPI error");
    expect(log).toContain("ETIMEDOUT nonce");
    expect(log).not.toMatch(/PLAIN-KEY-123|PLAIN-SECRET-456/);
    // nothing is stored, and no item is added
    expect(await listConnections(deps, bad.human)).toEqual([]);
    expect(await listAccounts(deps, bad.human)).toEqual([]);
    expect((await listActivity(deps, bad.human, {})).items).toEqual([]);
    expect((await getSettings(deps, bad.human)).baseCurrency).toBeNull();
    expect(await connectionCount(bad.userId)).toBe(0);
  });

  it("refuses an empty key before the call to Kraken", async () => {
    const check = vi.spyOn(deps.connector, "checkAndGetRecent");
    await expect(addConnection(deps, human, { apiKey: " ", apiSecret: "b" })).rejects.toMatchObject({ code: "INVALID_FIELD" });
    await expect(addConnection(deps, human, { apiKey: "a", apiSecret: "" })).rejects.toMatchObject({ code: "INVALID_FIELD" });
    expect(check).not.toHaveBeenCalled();
  });

  it("makes one connection for two parallel calls (R31)", async () => {
    const results = await Promise.allSettled([addConnection(deps, human, keys), addConnection(deps, human, keys)]);
    const outcomes = results.map((r) => (r.status === "fulfilled" ? "ADDED" : (r.reason as CoreError).code)).sort();
    expect(outcomes).toEqual(["ADDED", "CONNECTION_EXISTS"]);
    expect(await listAccounts(deps, human)).toHaveLength(1);
    expect(await connectionCount(userId)).toBe(1);
    expect(await itemsOfType(human, "ACCOUNT_CREATED")).toHaveLength(1);
    expect(await itemsOfType(human, "CONNECTION_ADDED")).toHaveLength(1);
  });

  it("lists a connection with its lock, and removes it: the user, the lock, the item; the operations stay", async () => {
    const id = await makeConnection(deps, human);
    const [c] = await listConnections(deps, human);
    const other = await makeUser(deps);
    expect(await listConnections(deps, other.human)).toEqual([]);
    // an operation of the sync on the account
    await writeOperations(deps, { kind: "sync", userId, startedBy: "schedule" }, { operations: [op({ accountId: c.accountId, externalId: "K1" })] });

    // a lock newer than SYNC_LOCK_MS: the connection is syncing, and it is not removed
    const ago = (ms: number) => new Date(deps.now().getTime() - ms).toISOString();
    await rawQuery(deps.db, "UPDATE exchange_connection SET locked_at = ? WHERE id = ?", [ago(SYNC_LOCK_MS - 1000), id]);
    expect((await listConnections(deps, human))[0].syncing).toBe(true);
    await expect(removeConnection(deps, human, id)).rejects.toMatchObject({ code: "SYNC_ALREADY_RUNNING" });
    // a lock of SYNC_LOCK_MS or older is the lock of a run that stopped
    await rawQuery(deps.db, "UPDATE exchange_connection SET locked_at = ? WHERE id = ?", [ago(SYNC_LOCK_MS), id]);
    expect((await listConnections(deps, human))[0].syncing).toBe(false);

    await expect(removeConnection(deps, agent, id)).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    await expect(removeConnection(deps, other.human, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(removeConnection(deps, human, "absent-id")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await connectionCount(userId)).toBe(1);

    await removeConnection(deps, human, id);
    expect(await rawQuery(deps.db, "SELECT id FROM exchange_connection WHERE id = ?", [id])).toEqual([]);
    expect(await listConnections(deps, human)).toEqual([]);
    expect(await itemsOfType(human, "CONNECTION_REMOVED")).toMatchObject([{ actor: "HUMAN", data: { accountName: "Kraken", platformName: "Kraken" } }]);
    expect((await listOperations(deps, human, {})).operations).toMatchObject([{ accountId: c.accountId, origin: "SYNC" }]);
    expect(await listAccounts(deps, human)).toMatchObject([{ id: c.accountId }]);
    // the account can get a new key
    expect((await addConnection(deps, human, keys)).accountId).toBe(c.accountId);
  });

  it("takes the lock of a connection with one conditional write, and releases only the lock of its run", async () => {
    const id = await makeConnection(deps, human);
    const other = await makeUser(deps);
    const at = (ms: number) => new Date(deps.now().getTime() + ms).toISOString();
    const lockedAt = async () => (await rawQuery(deps.db, "SELECT locked_at FROM exchange_connection WHERE id = ?", [id]))[0].locked_at;

    expect(await acquireLock(deps.db, userId, id, at(0), SYNC_LOCK_MS)).toBe(true);
    expect(await acquireLock(deps.db, userId, id, at(0), SYNC_LOCK_MS)).toBe(false); // held
    expect(await acquireLock(deps.db, userId, id, at(SYNC_LOCK_MS - 1000), SYNC_LOCK_MS)).toBe(false); // still held
    expect(await acquireLock(deps.db, other.userId, id, at(SYNC_LOCK_MS), SYNC_LOCK_MS)).toBe(false); // a different user
    expect(await lockedAt()).toBe(at(0));
    expect(await acquireLock(deps.db, userId, id, at(SYNC_LOCK_MS), SYNC_LOCK_MS)).toBe(true); // the lock of a run that stopped
    expect(await lockedAt()).toBe(at(SYNC_LOCK_MS));

    await releaseLock(deps.db, userId, id, at(0)); // the lock of a different run
    await releaseLock(deps.db, other.userId, id, at(SYNC_LOCK_MS)); // a different user
    expect(await lockedAt()).toBe(at(SYNC_LOCK_MS));
    await releaseLock(deps.db, userId, id, at(SYNC_LOCK_MS));
    expect(await lockedAt()).toBeNull();
  });
});
