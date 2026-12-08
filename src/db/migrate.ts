// Applies the migrations and the seed to a Db. It is also the command `pnpm db:migrate`.
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Client } from "@libsql/client";
import { is } from "drizzle-orm";
import { LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate as applyMigrations } from "drizzle-orm/libsql/migrator";
import { createDb, type Db } from "./client";
import { seed } from "./seed";

// The folder that `pnpm db:generate` writes. The commands and the tests run from the root of the repository.
export const MIGRATIONS_FOLDER = join(process.cwd(), "src/db/migrations");

// Applies the migrations that the database does not have yet, then the seed, so that each
// database has its fixed data.
export async function migrate(db: Db): Promise<void> {
  if (!is(db, LibSQLDatabase)) throw new Error("migrate needs the database of createDb, not a transaction.");
  await applyMigrations(db, { migrationsFolder: MIGRATIONS_FOLDER });
  await seed(db);
}

// `pnpm db:migrate`: migrate DATABASE_URL. It reads DATABASE_URL and DATABASE_AUTH_TOKEN from the
// environment, or from .env.local as `next dev` does; a variable of the environment takes precedence.
async function main(): Promise<void> {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL in the environment or in .env.local.");
  const db = createDb(url, process.env.DATABASE_AUTH_TOKEN || undefined);
  try {
    await migrate(db);
  } finally {
    (db as LibSQLDatabase & { $client: Client }).$client.close();
  }
  console.log("The migrations and the seed are applied.");
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
