// The dependencies of a core function: the database, the price provider, the clock, and the logger.
import type { Db } from "@/db/client";
import type { PriceProvider } from "@/providers/price-provider";

export type LogFields = Record<string, unknown>;

// Each line goes to the log of the host. A field never holds a secret, a token, or an exchange key.
// src/lib/log.ts makes the logger of the application.
export type Logger = {
  info(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
};

// What a core function needs from outside. The entry point makes it; a test makes a fake one.
export type Deps = { db: Db; prices: PriceProvider; now: () => Date; log: Logger };
