import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

// Two keys of 32 bytes each, in base64: "AQEB…AQE=" and "AgIC…AgI=" (44 characters).
const k1 = Buffer.alloc(32, 1).toString("base64");
const k2 = Buffer.alloc(32, 2).toString("base64");

const ok = {
  GITHUB_CLIENT_ID: "a",
  GITHUB_CLIENT_SECRET: "b",
  BETTER_AUTH_SECRET: "c".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
  DATABASE_URL: "file:local.db",
  ENCRYPTION_KEYS: "1:" + k1,
  CRON_SECRET: "d".repeat(16),
};

const REQUIRED = [
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
  "DATABASE_URL",
  "ENCRYPTION_KEYS",
  "CRON_SECRET",
];

function messageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected an error");
}

describe("parseEnv", () => {
  it("gives the values of a valid environment", () => {
    expect(parseEnv(ok).GITHUB_ALLOWLIST).toEqual([]); // an absent allowlist is empty
    expect(parseEnv({ ...ok, GITHUB_ALLOWLIST: "Ana, bob" }).GITHUB_ALLOWLIST).toEqual(["ana", "bob"]);
    expect(parseEnv({ ...ok, ENCRYPTION_KEYS: `1:${k1},2:${k2}` }).ENCRYPTION_KEYS).toBe(`1:${k1},2:${k2}`); // more than one key, for a rotation
    expect(parseEnv(ok).DATABASE_AUTH_TOKEN).toBeUndefined(); // not necessary for a local file
  });

  it("names an absent or invalid variable", () => {
    expect(() => parseEnv({ ...ok, CRON_SECRET: undefined })).toThrow(/CRON_SECRET/); // the message names the variable
    expect(() => parseEnv({ ...ok, ENCRYPTION_KEYS: "1:short" })).toThrow(/ENCRYPTION_KEYS/);
    expect(() => parseEnv({ ...ok, ENCRYPTION_KEYS: `1:${k1},1:${k2}` })).toThrow(/ENCRYPTION_KEYS/); // a version twice
    expect(() => parseEnv({ ...ok, BETTER_AUTH_URL: "localhost:3000" })).toThrow(/BETTER_AUTH_URL/); // no scheme
  });

  it.each(REQUIRED)("stops without %s, also when its line in .env is empty", (name) => {
    expect(() => parseEnv({ ...ok, [name]: undefined })).toThrow(name);
    expect(() => parseEnv({ ...ok, [name]: "" })).toThrow(name);
  });

  it("treats an empty optional variable as absent", () => {
    expect(parseEnv({ ...ok, DATABASE_AUTH_TOKEN: "" }).DATABASE_AUTH_TOKEN).toBeUndefined();
    expect(parseEnv({ ...ok, GITHUB_ALLOWLIST: ",ana,, bob ," }).GITHUB_ALLOWLIST).toEqual(["ana", "bob"]);
  });

  it("lists each bad variable and holds no value", () => {
    const message = messageOf(() =>
      parseEnv({
        ...ok,
        BETTER_AUTH_SECRET: "a-secret-that-is-too-short",
        ENCRYPTION_KEYS: "1:not-a-key-of-32-bytes",
        CRON_SECRET: "short-cron",
        DATABASE_URL: undefined,
      }),
    );
    for (const name of ["BETTER_AUTH_SECRET", "ENCRYPTION_KEYS", "CRON_SECRET", "DATABASE_URL"]) {
      expect(message).toContain(name);
    }
    expect(message).not.toMatch(/a-secret-that-is-too-short|not-a-key-of-32-bytes|short-cron/);
  });
});
