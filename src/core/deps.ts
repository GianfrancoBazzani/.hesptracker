// The dependencies of a core function: the database, the price providers, the clock, and the logger.
import type { Db } from "@/db/client";
import type { PriceProvider, PriceSource } from "@/providers/price-provider";

export type LogFields = Record<string, unknown>;

// Each line goes to the log of the host. A field never holds a secret, a token, or an exchange key.
// src/lib/log.ts makes the logger of the application.
export type Logger = {
  info(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
};

// What a core function needs from outside. The entry point makes it; a test makes a fake one.
// `prices` is the primary provider (Kraken); `priceProviders` registers all available providers by source.
export type Deps = {
  db: Db;
  prices: PriceProvider;
  priceProviders?: Partial<Record<PriceSource, PriceProvider>>;
  now: () => Date;
  log: Logger;
};

// All configured price providers, deduplicated by source, starting with `deps.prices`.
export function providersOf(deps: Deps): PriceProvider[] {
  const bySource = new Map<PriceSource, PriceProvider>([[deps.prices.source, deps.prices]]);
  if (deps.priceProviders) {
    for (const provider of Object.values(deps.priceProviders)) {
      if (provider && !bySource.has(provider.source)) bySource.set(provider.source, provider);
    }
  }
  return [...bySource.values()];
}

// The price provider for a source, or null if none is configured.
export function providerFor(deps: Deps, source: PriceSource): PriceProvider | null {
  return deps.priceProviders?.[source] ?? (deps.prices.source === source ? deps.prices : null);
}
