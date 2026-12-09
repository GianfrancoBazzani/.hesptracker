// The temporary databases of the tests. tests/setup.ts makes one folder for each test file and
// deletes it after the last test of the file, so a test run leaves no file behind.
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { createDb, type Db } from "@/db/client";

const opened: Db[] = [];

// The folder of the test file that runs now (HESPTRACKER_TEST_DIR, set by tests/setup.ts).
function folder(): string {
  const dir = process.env.HESPTRACKER_TEST_DIR;
  if (!dir) throw new Error("HESPTRACKER_TEST_DIR is not set: tests/setup.ts must run before each test file.");
  return dir;
}

// A new SQLite file in the folder of the test file. setup.ts closes it at the end of the file.
export function createTempDb(name: string): Db {
  const db = createDb(`file:${join(folder(), `${name}-${randomUUID()}.db`)}`);
  opened.push(db);
  return db;
}

// Closes each database that createTempDb opened. setup.ts calls it before it deletes the folder.
export function closeTempDbs(): void {
  for (const db of opened.splice(0)) (db as unknown as { $client: { close(): void } }).$client.close();
}
