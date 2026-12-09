import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { createDb, inTransaction, type Db } from "@/db/client";
import { migrate } from "@/db/migrate";
import { rawQuery } from "@/db/raw";
import { account } from "@/db/schema";
import { seed } from "@/db/seed";

const NOW = "2026-12-08T10:00:00.000Z";

// The message of an error and of each cause: drizzle wraps a driver error as "Failed query: …" (R21).
async function errorOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
    return "no error";
  } catch (error) {
    const parts: string[] = [];
    for (let e = error; e instanceof Error; e = e.cause) parts.push(e.message);
    return parts.join("\n");
  }
}

async function platformSlugs(db: Db): Promise<unknown[]> {
  return (await rawQuery(db, "SELECT slug FROM platform ORDER BY slug")).map((row) => row.slug);
}

async function insertUser(db: Db): Promise<string> {
  const id = randomUUID();
  await rawQuery(db, `INSERT INTO "user" (id, name, email) VALUES (?, ?, ?)`, [id, "Test user", `${id}@example.test`]);
  return id;
}

async function krakenPlatformId(db: Db): Promise<string> {
  return String((await rawQuery(db, "SELECT id FROM platform WHERE slug = 'kraken'"))[0].id);
}

async function insertAccount(db: Db, userId: string): Promise<string> {
  const id = randomUUID();
  await rawQuery(db, "INSERT INTO account (id, user_id, platform_id, name, created_at) VALUES (?, ?, ?, ?, ?)", [
    id,
    userId,
    await krakenPlatformId(db),
    "Main",
    NOW,
  ]);
  return id;
}

async function insertAsset(db: Db, source: string, symbol: string, ownerUserId: string | null): Promise<string> {
  const id = randomUUID();
  await rawQuery(db, "INSERT INTO asset (id, source, symbol, name, asset_class, owner_user_id) VALUES (?, ?, ?, ?, ?, ?)", [
    id,
    source,
    symbol,
    symbol,
    "CRYPTO",
    ownerUserId,
  ]);
  return id;
}

type OperationRow = { id: string; userId: string; accountId: string; assetId: string; externalId: string | null };

async function insertOperation(db: Db, row: OperationRow): Promise<void> {
  await rawQuery(
    db,
    `INSERT INTO operation (id, user_id, account_id, asset_id, type, quantity, unit_price, fee, currency,
       executed_at, origin, external_id, created_at)
     VALUES (?, ?, ?, ?, 'BUY', '1', '100', '0', 'EUR', ?, 'SYNC', ?, ?)`,
    [row.id, row.userId, row.accountId, row.assetId, NOW, row.externalId, NOW],
  );
}

describe("the schema of the tracker tables", () => {
  let db: Db;
  let userA: string;
  let userB: string;
  let row: OperationRow;

  // Each test: a new SQLite file, then migrate, which also runs the seed (R5).
  beforeEach(async () => {
    db = createDb(`file:${join(tmpdir(), `hesptracker-schema-${randomUUID()}.db`)}`);
    await migrate(db);
    userA = await insertUser(db);
    userB = await insertUser(db);
    row = {
      id: randomUUID(),
      userId: userA,
      accountId: await insertAccount(db, userA),
      assetId: await insertAsset(db, "KRAKEN", "BTC", null),
      externalId: null,
    };
  });

  it("has the foreign keys on", async () => {
    expect((await rawQuery(db, "PRAGMA foreign_keys"))[0].foreign_keys).toBe(1);
  });

  it("gets the platform Kraken from migrate, and the seed is idempotent", async () => {
    expect(await platformSlugs(db)).toEqual(["kraken"]);
    await seed(db);
    expect(await platformSlugs(db)).toEqual(["kraken"]);
    expect(await rawQuery(db, "SELECT name, slug FROM platform")).toEqual([{ name: "Kraken", slug: "kraken" }]);
  });

  it("refuses an operation of an account that does not exist", async () => {
    expect(await errorOf(insertOperation(db, { ...row, accountId: "missing" }))).toMatch(/FOREIGN KEY/);
  });

  it("refuses an external id two times in one account, and accepts many operations without one", async () => {
    await insertOperation(db, { ...row, externalId: "X1" });
    expect(await errorOf(insertOperation(db, { ...row, id: randomUUID(), externalId: "X1" }))).toMatch(/UNIQUE/);
    await insertOperation(db, { ...row, id: randomUUID(), externalId: null });
    await insertOperation(db, { ...row, id: randomUUID(), externalId: null });
    expect((await rawQuery(db, "SELECT count(*) AS n FROM operation"))[0].n).toBe(3);
  });

  it("has one provider asset for each source and symbol, and one MANUAL asset for each owner", async () => {
    expect(await errorOf(insertAsset(db, "KRAKEN", "BTC", null))).toMatch(/UNIQUE/);
    await insertAsset(db, "MANUAL", "ACME", userA);
    await insertAsset(db, "MANUAL", "ACME", userB); // no error: different owners
    expect(await errorOf(insertAsset(db, "MANUAL", "ACME", userA))).toMatch(/UNIQUE/);
  });

  // R4 (a): an end-to-end check that the foreign keys are still enforced after a transaction. The
  // sqlite client of @libsql/client 0.18 gives the idle connection back to the next query, and its
  // connections have the foreign keys on by default. The PRAGMA of src/db/client.ts, before each
  // operation, keeps the foreign keys on even if a later version of the client changes that default.
  // This test fails only if the connection of the query after a transaction has the foreign keys off.
  it("keeps the foreign keys on after a transaction", async () => {
    await inTransaction(db, (tx) => tx.select({ id: account.id }).from(account));
    expect(await errorOf(insertOperation(db, { ...row, accountId: "missing" }))).toMatch(/FOREIGN KEY/);
  });

  // R4 (b): without the queue of the Db, a second connection fails at once with "database is locked".
  it("runs two transactions and a write at the same time with no error", async () => {
    const platformId = await krakenPlatformId(db);
    const twoAccounts = () =>
      inTransaction(db, async (tx) => {
        for (const name of ["One", "Two"]) {
          await tx.insert(account).values({ id: randomUUID(), userId: userB, platformId, name, createdAt: NOW });
        }
      });
    await Promise.all([twoAccounts(), twoAccounts(), insertAccount(db, userB)]);
    expect((await rawQuery(db, "SELECT count(*) AS n FROM account WHERE user_id = ?", [userB]))[0].n).toBe(5);
  });
});
