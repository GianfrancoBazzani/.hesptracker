// The validation of the environment variables. The server stops when it loads if one is absent or
// invalid. The error names the variable and never shows its value.
import { z } from "zod";

// One key: <version>:<base64 of 32 bytes>. 43 base64 characters and one "=" hold exactly 32 bytes.
const KEY = /^([1-9]\d*):[A-Za-z0-9+/]{43}=$/;

// A comma between the keys, and each version once (a rotation adds a key with a new version).
function isKeyList(text: string): boolean {
  const versions = text.split(",").map((key) => KEY.exec(key)?.[1]);
  return versions.every((version) => version !== undefined) && new Set(versions).size === versions.length;
}

function toAllowlist(text: string | undefined): string[] {
  return (text ?? "")
    .split(",")
    .map((login) => login.trim().toLowerCase())
    .filter((login) => login !== "");
}

const schema = z.object({
  GITHUB_CLIENT_ID: z.string(),
  GITHUB_CLIENT_SECRET: z.string(),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }), // also refuses "localhost:3000", which a URL parser reads as a scheme
  DATABASE_URL: z.string(),
  DATABASE_AUTH_TOKEN: z.string().optional(),
  ENCRYPTION_KEYS: z.string().refine(isKeyList),
  CRON_SECRET: z.string().min(16),
  GITHUB_ALLOWLIST: z.string().optional().transform(toAllowlist),
});

export type Env = z.output<typeof schema>;
type Name = keyof Env;

// What each variable must hold. An error shows this text and never the value.
const EXPECTED: Record<Name, string> = {
  GITHUB_CLIENT_ID: "the client id of the GitHub OAuth app",
  GITHUB_CLIENT_SECRET: "the client secret of the GitHub OAuth app",
  BETTER_AUTH_SECRET: "a random text of 32 characters or more",
  BETTER_AUTH_URL: "the URL of the application, with https:// or http://",
  DATABASE_URL: "the libSQL URL of the database",
  DATABASE_AUTH_TOKEN: "the token of a remote database",
  ENCRYPTION_KEYS: "<version>:<base64 of 32 bytes>, with a comma between the keys and each version once",
  CRON_SECRET: "a random text of 16 characters or more",
  GITHUB_ALLOWLIST: "GitHub user names, with a comma between them, or * for all users",
};

export function parseEnv(source: Record<string, string | undefined>): Env {
  // An empty value, for example "CRON_SECRET=" in a .env file, is an absent value.
  const input: Partial<Record<Name, string>> = {};
  for (const name of Object.keys(schema.shape) as Name[]) {
    if (source[name] !== undefined && source[name] !== "") input[name] = source[name];
  }

  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const names = [...new Set(result.error.issues.map((issue) => issue.path[0] as Name))];
  const problems = names.map(
    (name) => `${name} is ${input[name] === undefined ? "absent" : "invalid"} (expected ${EXPECTED[name]})`,
  );
  throw new Error(`The environment is not valid: ${problems.join("; ")}. See .env.example.`);
}

// The application stops at the start if a variable is absent or invalid.
export const env: Env = parseEnv(process.env);
