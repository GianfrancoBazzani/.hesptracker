import { createDb, type Db } from "@/db/client";
import { env } from "@/lib/env";

// The one Db of the application in this process. Better Auth and the core use it, thus their
// writes go through the same queue (src/db/client.ts). The instance is kept on globalThis for two
// reasons. In development, a reload of the modules must not make a second Db on the same file. In
// production, the build has two copies of the application modules: one for src/instrumentation.ts
// (the scheduler) and one for the routes. Only the instance on globalThis makes the two copies use
// one Db, thus one queue. With a module variable, a job at 03:00 or 04:00 UTC would use a second Db
// on the same file, and a write could fail with "database is locked".
const holder = globalThis as typeof globalThis & { hesptrackerDb?: Db };

export function getDb(): Db {
  holder.hesptrackerDb ??= createDb(env.DATABASE_URL, env.DATABASE_AUTH_TOKEN);
  return holder.hesptrackerDb;
}
