// Records the raw answers of the private Kraken endpoint ClosedOrders, OUTSIDE the repository, so that the
// fixtures of tests/fixtures/kraken/ can copy their shape with invented values.
//
//   Record:  KRAKEN_API_KEY=... KRAKEN_API_SECRET=... pnpm tsx scripts/record-kraken-private.ts <directory>
//   Verify:  pnpm tsx scripts/record-kraken-private.ts --verify <directory>
//
// Put the read-only key in your shell, never in a file. A raw answer never goes into the repository:
// the script stops if the directory is in the repository. --verify fails if a value of a raw answer is a
// value of a fixture: an order or trade id of 6 characters or more, a number that is not zero and has 4
// digits or more (compared as a decimal, thus "0.12340000" is "0.1234"), or the whole second of a time.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import Decimal from "decimal.js";
import { createKrakenExchange } from "../src/providers/kraken-exchange";

const repo = resolve(fileURLToPath(new URL("..", import.meta.url)));
const fixtures = join(repo, "tests", "fixtures", "kraken");

function outsideRepo(dir: string): string {
  const abs = resolve(dir);
  const rel = relative(repo, abs); // an absolute result: a different drive
  if (rel === "" || (rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel)))
    throw new Error("The directory is in the repository. Use a directory outside it.");
  return abs;
}

// The values of these fields are public vocabulary of Kraken, not data of the account.
const PUBLIC_FIELDS = new Set(["status", "type", "ordertype", "pair", "oflags", "leverage", "misc", "reason", "close", "order", "error"]);
const TIME_FIELDS = new Set(["opentm", "closetm", "starttm", "expiretm"]);
const NUMBER = /^-?\d+(\.\d+)?$/;

// The values of an answer, each as one token: the ids, the numbers as normalized decimals, and the seconds.
function tokens(value: unknown, key = "", out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => tokens(v, key, out));
  else if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value)) {
      if (key === "closed" && k.length >= 6) out.add(k); // an order id is a key of `closed`
      tokens(v, k, out);
    }
  else if ((typeof value === "string" || typeof value === "number") && !PUBLIC_FIELDS.has(key)) {
    const text = String(value);
    if (NUMBER.test(text)) {
      const d = new Decimal(text);
      if (d.isZero()) return out;
      const normal = d.toFixed();
      if (normal.replace(/[-.]/g, "").length >= 4) out.add(normal);
      if (TIME_FIELDS.has(key)) out.add(d.floor().toFixed()); // the whole second
    } else if (text.length >= 6) out.add(text);
  }
  return out;
}

function verify(dir: string): void {
  const raw = new Set<string>();
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".json"))) tokens(JSON.parse(readFileSync(join(dir, f), "utf8")), "", raw);
  const leaks: string[] = [];
  for (const f of readdirSync(fixtures).filter((f) => f.startsWith("private-") && f.endsWith(".json"))) {
    const found = [...tokens(JSON.parse(readFileSync(join(fixtures, f), "utf8")))].filter((v) => raw.has(v));
    for (const v of found) leaks.push(`${f}: a value of ${v.length} characters`); // never print the value
  }
  if (leaks.length) { console.error(`FAIL: ${leaks.length} raw values are in the fixtures:\n${leaks.join("\n")}`); process.exit(1); }
  console.log(`OK: no raw value of ${raw.size} is in the fixtures.`);
}

async function record(dir: string): Promise<void> {
  const apiKey = process.env.KRAKEN_API_KEY, apiSecret = process.env.KRAKEN_API_SECRET;
  if (!apiKey || !apiSecret) throw new Error("Set KRAKEN_API_KEY and KRAKEN_API_SECRET in your shell.");
  mkdirSync(dir, { recursive: true });
  const save = (name: string, value: unknown) => writeFileSync(join(dir, `${name}.json`), JSON.stringify(value, null, 2));
  const exchange = createKrakenExchange({ apiKey, apiSecret });
  const end = String(Math.floor(Date.now() / 1000));
  const params = { closetime: "close", with_cursor: "true", end };
  const first = (await exchange.privatePostClosedOrders(params)) as {
    result?: { cursor?: { next?: string | null }; closed?: Record<string, { closetm: number }> };
  };
  save("private-closed-orders-first", first);
  const cursor = first.result?.cursor?.next;
  if (cursor) save("private-closed-orders-next", await exchange.privatePostClosedOrders({ ...params, cursor }));
  const times = Object.values(first.result?.closed ?? {}).map((o) => o.closetm).sort((a, b) => a - b);
  if (times.length > 1) {
    const start = String(Math.floor(times[Math.floor(times.length / 2)]));
    save("private-closed-orders-start", await exchange.privatePostClosedOrders({ ...params, start }));
  }
  const bad = createKrakenExchange({ apiKey: "INVALID-KEY", apiSecret: Buffer.from("INVALID-SECRET").toString("base64") });
  save("private-closed-orders-bad-key", await bad.privatePostClosedOrders({ closetime: "close" }).catch((e: Error) => ({ thrown: e.constructor.name })));
  console.log(`Saved the raw answers in ${dir}. Do not copy them into the repository.`);
}

const args = process.argv.slice(2);
const verifyMode = args[0] === "--verify";
const dir = args[verifyMode ? 1 : 0];
if (!dir) { console.error("Usage: record-kraken-private.ts [--verify] <directory outside the repository>"); process.exit(2); }
const target = outsideRepo(dir);
if (verifyMode) verify(target);
else record(target).catch((e: Error) => { console.error(`FAIL: ${e.constructor.name}`); process.exit(1); }); // no message: it can hold the key
