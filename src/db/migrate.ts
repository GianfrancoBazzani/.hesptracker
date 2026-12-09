// Applies the migrations and the seed to a Db. The command `pnpm db:migrate` is src/db/migrate-cli.ts.
import { join } from "node:path";
import { is } from "drizzle-orm";
import { LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate as applyMigrations } from "drizzle-orm/libsql/migrator";
import type { Db } from "./client";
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
