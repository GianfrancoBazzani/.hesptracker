// Records the public responses of Kraken that the tests of the price provider replay.
// Run: pnpm exec tsx scripts/record-kraken-public.ts
//
// It calls the PUBLIC market data endpoints only: no key, no account, no private data. It is the
// one live call of the project; no test calls Kraken. Each file holds the body of the response,
// byte for byte. public-meta.json holds the time of the record and the URL of each file, so that
// the test answers the same URLs that CCXT asks for.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const DIR = join(import.meta.dirname, "..", "tests", "fixtures", "kraken");
const BASE = "https://api.kraken.com/0/public";

// The URLs that CCXT builds: loadMarkets asks for Assets, then AssetPairs; the provider asks for
// the ticker and the daily OHLC of the market id of BTC/EUR.
const RESPONSES: Record<string, string> = {
  "public-assets.json": `${BASE}/Assets`,
  "public-asset-pairs.json": `${BASE}/AssetPairs`,
  "public-ticker-btc-eur.json": `${BASE}/Ticker?pair=XXBTZEUR`,
  "public-ohlc-btc-eur-1440.json": `${BASE}/OHLC?pair=XXBTZEUR&interval=1440`,
};

async function main(): Promise<void> {
  await mkdir(DIR, { recursive: true });
  const recordedAt = new Date().toISOString();
  for (const [file, url] of Object.entries(RESPONSES)) {
    const response = await fetch(url);
    const body = await response.text();
    if (!response.ok) throw new Error(`${url} gave the status ${response.status}`);
    const errors = (JSON.parse(body) as { error?: unknown[] }).error ?? [];
    if (errors.length > 0) throw new Error(`${url} gave the errors ${JSON.stringify(errors)}`);
    await writeFile(join(DIR, file), body);
    console.log(`${file}: ${body.length} bytes`);
  }
  const meta = { recordedAt, responses: RESPONSES };
  await writeFile(join(DIR, "public-meta.json"), `${JSON.stringify(meta, null, 2)}\n`);
  console.log(`public-meta.json: recorded at ${recordedAt}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
