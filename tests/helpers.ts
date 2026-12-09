// The helpers of the tests: a temporary database, a fixed clock, a fake price provider, and the
// rows that a test needs. No helper calls Kraken.
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAccount, type AccountView, type Actor, type AgentActor, type Amount, type Deps } from "@/core";
import { createDb } from "@/db/client";
import { migrate } from "@/db/migrate";
import { findProviderAsset, insertAssetIfAbsent } from "@/db/queries/asset";
import { upsertPrices } from "@/db/queries/price";
import { rawQuery } from "@/db/raw";
import { createLogger } from "@/lib/log";
import type { PriceProvider } from "@/providers/price-provider";

const START = "2026-12-08T10:00:00.000Z";

// The operation input of the contract. Task 10 replaces this type with the one of the core.
type OperationInput = {
  accountId: string;
  asset: { source: "KRAKEN" | "MANUAL"; symbol: string; name?: string; assetClass?: string };
  type: "BUY" | "SELL";
  quantity: Amount;
  unitPrice: Amount;
  fee?: Amount;
  currency: string;
  executedAt: string;
  note?: string;
};

// The names of the pairs that the fake knows at the start.
const KNOWN_NAMES: Record<string, string> = { BTC: "Bitcoin", ETH: "Ethereum" };

// A price provider in memory. It knows BTC and ETH in EUR and USD, each with the current price
// "100" and no daily closes. The pairs are case-sensitive, as the core gives uppercase symbols.
export class FakePriceProvider implements PriceProvider {
  readonly source = "KRAKEN" as const;
  // Each call, as text, for example "getCurrentPrice:BTC/EUR". A call that fails is also here.
  readonly calls: string[] = [];
  private readonly prices = new Map<string, Amount>();
  private readonly closes = new Map<string, Record<string, Amount>>();
  private failure: "none" | "next" | "all" = "none";

  constructor(private readonly now: () => Date = () => new Date()) {
    for (const symbol of Object.keys(KNOWN_NAMES))
      for (const currency of ["EUR", "USD"]) this.current(symbol, currency, "100");
  }

  // Sets the current price of a pair; a new pair becomes known.
  current(symbol: string, currency: string, price: Amount): void {
    this.prices.set(`${symbol}/${currency}`, price);
  }

  // Sets the daily closes of a pair, by day ("YYYY-MM-DD").
  daily(symbol: string, currency: string, closes: Record<string, Amount>): void {
    this.closes.set(`${symbol}/${currency}`, { ...closes });
  }

  // The next call fails.
  failNext(): void {
    this.failure = "next";
  }

  // Each call fails until recover().
  failAll(): void {
    this.failure = "all";
  }

  recover(): void {
    this.failure = "none";
  }

  async searchAssets(query: string, currency: string | null) {
    this.record(`searchAssets:${query}:${currency ?? "*"}`);
    const text = query.toLowerCase();
    const symbols = new Set<string>();
    for (const pair of this.prices.keys()) {
      const [symbol, quote] = pair.split("/");
      if (currency !== null && quote !== currency) continue;
      const name = KNOWN_NAMES[symbol] ?? symbol;
      if (symbol.toLowerCase().includes(text) || name.toLowerCase().includes(text)) symbols.add(symbol);
    }
    return [...symbols]
      .sort()
      .map((symbol) => ({ symbol, name: KNOWN_NAMES[symbol] ?? symbol, assetClass: "CRYPTO" as const }));
  }

  async getCurrentPrice(symbol: string, currency: string) {
    const pair = `${symbol}/${currency}`;
    this.record(`getCurrentPrice:${pair}`);
    const price = this.prices.get(pair);
    return price === undefined ? null : { price, at: this.now().toISOString() };
  }

  async getDailyPrices(symbol: string, currency: string, fromDay: string) {
    const pair = `${symbol}/${currency}`;
    this.record(`getDailyPrices:${pair}:${fromDay}`);
    return Object.entries(this.closes.get(pair) ?? {})
      .filter(([date]) => date >= fromDay)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([date, close]) => ({ date, close }));
  }

  // Records the call, then throws if a failure is set, as a network error of the provider does.
  private record(call: string): void {
    this.calls.push(call);
    if (this.failure === "none") return;
    if (this.failure === "next") this.failure = "none";
    const error = new Error(`NetworkError: the fake price provider is unavailable (${call})`);
    error.name = "NetworkError";
    throw error;
  }
}

export type TestDeps = Deps & { clock: { set(iso: string): void }; prices: FakePriceProvider; logLines: string[] };

// A new temporary SQLite file for each call, with the migrations and the seed. The clock starts at
// 2026-12-08T10:00:00.000Z and moves only with clock.set. Each log line goes to logLines.
export async function makeTestDeps(): Promise<TestDeps> {
  const db = createDb(`file:${join(tmpdir(), `hesptracker-test-${randomUUID()}.db`)}`);
  await migrate(db);
  let current = new Date(START);
  const now = () => new Date(current.getTime());
  const logLines: string[] = [];
  return {
    db,
    prices: new FakePriceProvider(now),
    now,
    log: createLogger("test", (line) => logLines.push(line)),
    clock: {
      set(iso: string) {
        const next = new Date(iso);
        if (Number.isNaN(next.getTime())) throw new Error(`clock.set needs an ISO time: ${iso}`);
        current = next;
      },
    },
    logLines,
  };
}

// A user as Better Auth makes it, and a row of settings with the given values (null by default).
export async function makeUser(
  deps: Deps,
  opts: { timeZone?: string; baseCurrency?: string } = {},
): Promise<{ userId: string; human: Actor }> {
  const userId = randomUUID();
  const at = deps.now().getTime();
  await rawQuery(
    deps.db,
    `INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, "Test user", `${userId}@example.test`, 0, at, at],
  );
  await rawQuery(deps.db, "INSERT INTO user_settings (user_id, base_currency, time_zone) VALUES (?, ?, ?)", [
    userId,
    opts.baseCurrency ?? null,
    opts.timeZone ?? null,
  ]);
  return { userId, human: { kind: "human", userId } };
}

// An agent row, written directly: no activity item. Its OAuth client id is "test-client-<agent id>".
export async function makeAgent(deps: Deps, userId: string, callsign = "TST"): Promise<AgentActor> {
  const agentId = randomUUID();
  const at = deps.now().toISOString();
  await rawQuery(
    deps.db,
    "INSERT INTO agent (id, user_id, oauth_client_id, callsign, name, last_seen_at, removed_at, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)",
    [agentId, userId, `test-client-${agentId}`, callsign, "Test agent", at, at],
  );
  return { kind: "agent", userId, agentId, callsign };
}

// An OAuth client as Better Auth stores it, with each NOT NULL column. clientName null: the client
// gave no name.
export async function seedOAuthClient(deps: Deps, clientId: string, clientName: string | null): Promise<void> {
  await rawQuery(
    deps.db,
    "INSERT INTO oauth_client (id, client_id, name, redirect_uris, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    [randomUUID(), clientId, clientName, JSON.stringify(["http://127.0.0.1:9999/callback"]), deps.now().getTime(), deps.now().getTime()],
  );
}

// A consent of the user to the client at the ISO time `at`. Better Auth stores the times as
// milliseconds. The client must exist (foreign key).
export async function seedConsent(deps: Deps, userId: string, clientId: string, at: string): Promise<void> {
  const ms = Date.parse(at);
  if (Number.isNaN(ms)) throw new Error(`seedConsent needs an ISO time: ${at}`);
  await rawQuery(
    deps.db,
    "INSERT INTO oauth_consent (id, client_id, user_id, scopes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    [randomUUID(), clientId, userId, JSON.stringify(["openid"]), ms, ms],
  );
}

// An account "Main" of the actor's user on the platform, through the core: it adds its ACCOUNT_CREATED item.
export function makeAccount(deps: Deps, actor: Actor, platformName = "Kraken"): Promise<AccountView> {
  return createAccount(deps, actor, { platformName, name: "Main" });
}

// A stored price of a provider asset. The asset (name = symbol, class CRYPTO) is created if it is
// absent. fetchedAt default: one hour after the end of the day, thus a past day is complete.
export async function seedPrice(
  deps: Deps,
  input: { source: "KRAKEN"; symbol: string; currency: string; date: string; close: Amount; fetchedAt?: string },
): Promise<void> {
  await insertAssetIfAbsent(deps.db, {
    id: randomUUID(),
    source: input.source,
    symbol: input.symbol,
    name: input.symbol,
    assetClass: "CRYPTO",
    ownerUserId: null,
  });
  const asset = await findProviderAsset(deps.db, input.source, input.symbol);
  if (!asset) throw new Error(`seedPrice could not create the asset ${input.symbol}`);
  const endOfDay = Date.parse(`${input.date}T00:00:00.000Z`) + 24 * 60 * 60 * 1000;
  if (Number.isNaN(endOfDay)) throw new Error(`seedPrice needs a day (YYYY-MM-DD): ${input.date}`);
  await upsertPrices(deps.db, [
    {
      assetId: asset.id,
      currency: input.currency,
      date: input.date,
      close: input.close,
      fetchedAt: input.fetchedAt ?? new Date(endOfDay + 60 * 60 * 1000).toISOString(),
    },
  ]);
}

// An operation input: BUY 1 BTC (KRAKEN) at 100 EUR, fee 0, on 2026-12-01T10:00:00Z, with the given changes.
export function op(partial: Partial<OperationInput> & { accountId: string }): OperationInput {
  return {
    asset: { source: "KRAKEN", symbol: "BTC" },
    type: "BUY",
    quantity: "1",
    unitPrice: "100",
    fee: "0",
    currency: "EUR",
    executedAt: "2026-12-01T10:00:00Z",
    ...partial,
  };
}
