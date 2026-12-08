import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

// A drizzle-kit command that connects (for example `drizzle-kit studio`) reads DATABASE_URL and
// DATABASE_AUTH_TOKEN from the environment, or from .env.local as `next dev` does. A variable of the
// environment takes precedence over the file. `pnpm db:migrate` runs src/db/migrate-cli.ts instead.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  dialect: "turso", // libSQL: a local file or a Turso database
  schema: "./src/db/*schema.ts",
  out: "./src/db/migrations",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
    authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
  },
});
