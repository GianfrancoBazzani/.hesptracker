// `pnpm db:migrate`: migrate DATABASE_URL, then the seed. It reads DATABASE_URL and DATABASE_AUTH_TOKEN
// from the environment, or from .env.local as `next dev` does; a variable of the environment takes
// precedence. The command runs on each import, thus only the script of package.json imports this file.
import { existsSync } from "node:fs";
import type { Client } from "@libsql/client";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { createDb } from "./client";
import { migrate } from "./migrate";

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

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
