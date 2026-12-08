// Runs before each test file. It sets each variable of Env to a fixed test value,
// so that a real .env of a developer never reaches a test. No value is real.
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.GITHUB_CLIENT_ID = "test-github-client-id";
process.env.GITHUB_CLIENT_SECRET = "test-github-client-secret";
process.env.BETTER_AUTH_SECRET = "test-better-auth-secret-0123456789abcdef";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.DATABASE_URL = `file:${join(tmpdir(), `hesptracker-test-${randomUUID()}.db`)}`;
delete process.env.DATABASE_AUTH_TOKEN; // a local file needs no token
process.env.ENCRYPTION_KEYS = `1:${Buffer.alloc(32, 7).toString("base64")}`;
process.env.CRON_SECRET = "test-cron-secret-0123456789";
process.env.GITHUB_ALLOWLIST = ""; // empty: all users can register
