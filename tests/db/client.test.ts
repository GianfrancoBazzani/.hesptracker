import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { user } from "@/db/auth-schema";
import { createDb, inTransaction, type Db } from "@/db/client";
import { migrate } from "@/db/migrate";

const OUTER_QUERY = /outside its open transaction/;

// The error of the gate, or the error of Drizzle that wraps it ("Failed query", with the cause).
function messages(error: unknown): string {
  const parts: string[] = [];
  for (let e = error; e instanceof Error; e = e.cause) parts.push(e.message);
  return parts.join("\n");
}

// A deadlock never settles. The race gives a visible failure in place of a test that waits forever.
async function settleOrDeadlock(work: Promise<unknown>): Promise<string> {
  const deadlock = new Promise<string>((resolve) => setTimeout(() => resolve("deadlock"), 2000));
  return Promise.race([work.then(() => "resolved", (error: unknown) => messages(error)), deadlock]);
}

// A query on the outer Db inside an open transaction of the same Db fails fast, and the
// queue of the Db stays open after it (R4 c). Without this, the process hangs with no error.
describe("a query on the outer Db inside its transaction", () => {
  let db: Db;

  beforeAll(async () => {
    db = createDb(`file:${join(tmpdir(), `hesptracker-client-${randomUUID()}.db`)}`);
    await migrate(db);
  });

  it("fails fast in a transaction of inTransaction", async () => {
    const result = await settleOrDeadlock(
      inTransaction(db, async () => {
        await db.select({ id: user.id }).from(user);
      }),
    );
    expect(result).toMatch(OUTER_QUERY);
    await expect(db.select({ id: user.id }).from(user)).resolves.toEqual([]);
  });

  it("fails fast in a transaction of db.transaction", async () => {
    const result = await settleOrDeadlock(
      db.transaction(async () => {
        await db.select({ id: user.id }).from(user);
      }),
    );
    expect(result).toMatch(OUTER_QUERY);
    await expect(db.select({ id: user.id }).from(user)).resolves.toEqual([]);
  });

  it("still runs the queries of the transaction handle", async () => {
    const rows = await db.transaction((tx) => tx.select({ id: user.id }).from(user));
    expect(rows).toEqual([]);
    await expect(inTransaction(db, (tx) => tx.select({ id: user.id }).from(user))).resolves.toEqual([]);
  });
});
