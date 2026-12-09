import { randomUUID } from "node:crypto";
import type { Db } from "./client";
import { platform } from "./schema";

// Adds the data that each database needs: the platform Kraken. It is idempotent: it adds a row
// only if it is absent, thus it runs after each migrate.
export async function seed(db: Db): Promise<void> {
  await db
    .insert(platform)
    .values({ id: randomUUID(), name: "Kraken", slug: "kraken" })
    .onConflictDoNothing({ target: platform.slug });
}
