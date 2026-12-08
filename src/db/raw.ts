import type { Client, InValue } from "@libsql/client";
import { is } from "drizzle-orm";
import { LibSQLDatabase } from "drizzle-orm/libsql";
import type { Db } from "./client";

// For the tests only: runs one SQL statement with the positional arguments `?`, and gives the rows
// as plain objects. It goes through the client of createDb, thus through its queue and its pragma.
// The core never uses it: the core uses the queries of src/db/queries/.
export async function rawQuery(db: Db, sql: string, args: unknown[] = []): Promise<Record<string, unknown>[]> {
  if (!is(db, LibSQLDatabase)) throw new Error("rawQuery needs the database of createDb, not a transaction.");
  const client = (db as LibSQLDatabase & { $client: Client }).$client;
  const result = await client.execute({ sql, args: args as InValue[] });
  return result.rows.map((row) => Object.fromEntries(result.columns.map((column, i) => [column, row[i]])));
}
