// Records the public responses of Yahoo Finance that the tests of the Yahoo price provider replay.
// Run: pnpm exec tsx scripts/record-yahoo-public.ts
//
// It calls the PUBLIC market data endpoints only: no key, no account, no private data. No test
// calls Yahoo Finance. Each file holds the body of the response, byte for byte. public-meta.json
// holds the time of the record and the URL and HTTP status of each file, so that the test answers
// the same URLs that the provider asks for.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const DIR = join(import.meta.dirname, "..", "tests", "fixtures", "yahoo");
const BASE = "https://query1.finance.yahoo.com";
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; hespTracker/0.1)",
  Accept: "application/json",
};

// Fixed daily range of 8 calendar days ending on 2026-12-09T00:00:00Z (period1=2026-12-01, period2=2026-12-09).
const FROM_SEC = Math.floor(Date.parse("2026-12-01T00:00:00.000Z") / 1000);
const TO_SEC = Math.floor(Date.parse("2026-12-09T00:00:00.000Z") / 1000);

const RESPONSES: Record<string, { url: string; allow404?: boolean }> = {
  "public-search-voo.json": { url: `${BASE}/v1/finance/search?q=VOO&quotesCount=8&newsCount=0` },
  "public-search-btc.json": { url: `${BASE}/v1/finance/search?q=BTC&quotesCount=8&newsCount=0` },
  "public-chart-voo-1d.json": { url: `${BASE}/v8/finance/chart/VOO?interval=1d&range=1d` },
  "public-chart-gld-daily.json": { url: `${BASE}/v8/finance/chart/GLD?interval=1d&period1=${FROM_SEC}&period2=${TO_SEC}` },
  "public-chart-not-found.json": { url: `${BASE}/v8/finance/chart/NOPE999999?interval=1d&range=1d`, allow404: true },
};

async function main(): Promise<void> {
  await mkdir(DIR, { recursive: true });
  const recordedAt = new Date().toISOString();
  const entries: Record<string, { url: string; status: number }> = {};
  for (const [file, spec] of Object.entries(RESPONSES)) {
    const response = await fetch(spec.url, { headers: HEADERS });
    const body = await response.text();
    if (!response.ok && !(spec.allow404 && response.status === 404)) {
      throw new Error(`${spec.url} gave the status ${response.status}`);
    }
    await writeFile(join(DIR, file), body);
    entries[file] = { url: spec.url, status: response.status };
    console.log(`${file}: ${response.status}, ${body.length} bytes`);
  }
  const meta = { recordedAt, responses: entries };
  await writeFile(join(DIR, "public-meta.json"), `${JSON.stringify(meta, null, 2)}\n`);
  console.log(`public-meta.json: recorded at ${recordedAt}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
