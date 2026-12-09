// Runs before each test file. It sets each variable of Env to a fixed test value,
// so that a real .env of a developer never reaches a test. No value is real.
// It also makes one temporary folder for the databases of the test file, and deletes it after the
// last test of the file, so that a test run leaves no file in the temporary folder of the system.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";
import { closeTempDbs } from "./temp-db";

const testDir = mkdtempSync(join(tmpdir(), "hesptracker-test-"));
process.env.HESPTRACKER_TEST_DIR = testDir;

process.env.GITHUB_CLIENT_ID = "test-github-client-id";
process.env.GITHUB_CLIENT_SECRET = "test-github-client-secret";
process.env.BETTER_AUTH_SECRET = "test-better-auth-secret-0123456789abcdef";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.DATABASE_URL = `file:${join(testDir, "app.db")}`;
delete process.env.DATABASE_AUTH_TOKEN; // a local file needs no token
process.env.ENCRYPTION_KEYS = `1:${Buffer.alloc(32, 7).toString("base64")}`;
process.env.GITHUB_ALLOWLIST = "*"; // all users can register

// After the last test of the file (the setup hooks run after the hooks of the file): close the
// databases, then delete the folder with each SQLite file and its -wal/-shm files.
afterAll(() => {
  closeTempDbs();
  rmSync(testDir, { recursive: true, force: true });
});
