import { createDb, type Db } from "@/db/client";
import { env } from "@/lib/env";

// The one Db of the application in this process. Better Auth and the core use it, thus their
// writes go through the same queue (src/db/client.ts). The instance is kept on globalThis, so
// that a reload of the modules in development does not make a second Db on the same file.
const holder = globalThis as typeof globalThis & { hesptrackerDb?: Db };

export function getDb(): Db {
  holder.hesptrackerDb ??= createDb(env.DATABASE_URL, env.DATABASE_AUTH_TOKEN);
  return holder.hesptrackerDb;
}
