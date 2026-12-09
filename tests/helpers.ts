// The helpers of the tests: a temporary database, a fixed clock, a fake price provider, and the
// rows that a test needs. No helper calls Kraken.
import { randomUUID } from "node:crypto";
import { createAccount } from "@/core";
import type { AccountView, Actor, AgentActor, Amount, Deps, OperationInput } from "@/core";
import { migrate } from "@/db/migrate";
import { findProviderAsset, insertAssetIfAbsent } from "@/db/queries/asset";
import { upsertPrices } from "@/db/queries/price";
import { rawQuery } from "@/db/raw";
import { createLogger } from "@/lib/log";
import type { CurrentPrice, PriceProvider, PriceSource } from "@/providers/price-provider";
import { createTempDb } from "./temp-db";

const START = "2026-12-08T10:00:00.000Z";

// The symbols that the fake knows at the start.
const KNOWN_SYMBOLS = ["BTC", "ETH"];

// A price provider in memory. For KRAKEN it knows BTC and ETH in EUR and USD, each with the
// current price "100" and no daily closes. For YAHOO it starts empty until a test adds pairs.
export class FakePriceProvider implements PriceProvider {
  readonly source: PriceSource;
  // Each call, as text, for example "getCurrentPrice:BTC/EUR". A call that fails is also here.
  readonly calls: string[] = [];
  private readonly prices = new Map<string, { price: Amount; name?: string; assetClass?: string }>();
  private readonly closes = new Map<string, Record<string, Amount>>();
  private failure: "none" | "next" | "all" = "none";

  constructor(private readonly now: () => Date = () => new Date(), source: PriceSource = "KRAKEN") {
    this.source = source;
    if (source === "KRAKEN") {
      for (const symbol of KNOWN_SYMBOLS)
        for (const currency of ["EUR", "USD"]) this.current(symbol, currency, "100");
    }
  }

  // Sets the current price of a pair; a new pair becomes known.
  current(symbol: string, currency: string, price: Amount, meta?: { name?: string; assetClass?: string }): void {
    this.prices.set(`${symbol}/${currency}`, { price, name: meta?.name, assetClass: meta?.assetClass });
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
    const found = new Map<string, { symbol: string; name: string; assetClass: string }>();
    for (const [pair, info] of this.prices.entries()) {
      const [symbol, quote] = pair.split("/");
      if (currency !== null && quote !== currency) continue;
      const name = info.name ?? symbol;
      const assetClass = info.assetClass ?? (this.source === "KRAKEN" ? "CRYPTO" : "STOCK");
      const matches =
        this.source === "KRAKEN"
          ? symbol.toLowerCase().includes(text)
          : symbol.toLowerCase().includes(text) || name.toLowerCase().includes(text);
      if (matches && !found.has(symbol)) found.set(symbol, { symbol, name, assetClass });
    }
    return [...found.values()].sort((a, b) => (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0));
  }

  async getCurrentPrice(symbol: string, currency: string): Promise<CurrentPrice | null> {
    const pair = `${symbol}/${currency}`;
    this.record(`getCurrentPrice:${pair}`);
    const entry = this.prices.get(pair);
    if (entry === undefined) return null;
    const result: CurrentPrice = { price: entry.price, at: this.now().toISOString() };
    if (entry.name !== undefined) result.name = entry.name;
    if (entry.assetClass !== undefined) result.assetClass = entry.assetClass;
    return result;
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

export type TestDeps = Deps & {
  clock: { set(iso: string): void };
  prices: FakePriceProvider;
  yahoo: FakePriceProvider;
  logLines: string[];
};

// A new temporary SQLite file for each call, with the migrations and the seed. tests/setup.ts
// deletes it after the last test of the file. The clock starts at 2026-12-08T10:00:00.000Z and
// moves only with clock.set. Each log line goes to logLines.
export async function makeTestDeps(): Promise<TestDeps> {
  const db = createTempDb("deps");
  await migrate(db);
  let current = new Date(START);
  const now = () => new Date(current.getTime());
  const logLines: string[] = [];
  const prices = new FakePriceProvider(now, "KRAKEN");
  const yahoo = new FakePriceProvider(now, "YAHOO");
  return {
    db,
    prices,
    yahoo,
    priceProviders: { KRAKEN: prices, YAHOO: yahoo },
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
  input: { source: PriceSource; symbol: string; currency: string; date: string; close: Amount; fetchedAt?: string },
): Promise<void> {
  await insertAssetIfAbsent(deps.db, {
    id: randomUUID(),
    source: input.source,
    symbol: input.symbol,
    name: input.symbol,
    assetClass: input.source === "KRAKEN" ? "CRYPTO" : "ETF",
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
