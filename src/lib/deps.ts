// getDeps: the dependencies of the core for one request of the application.
import { randomUUID } from "node:crypto";
import type { Deps } from "@/core";
import { getDb } from "@/lib/db";
import { createLogger } from "@/lib/log";
import { createKrakenExchange } from "@/providers/kraken-exchange";
import { createKrakenProvider } from "@/providers/kraken-provider";
import type { PriceProvider } from "@/providers/price-provider";
import { createYahooProvider } from "@/providers/yahoo-provider";

// The clock of the application. The providers use the same clock as the core (R8).
const now = () => new Date();

// One provider instance per source for the process: Kraken keeps its markets after the first load.
let kraken: PriceProvider | undefined;
let yahoo: PriceProvider | undefined;

// The dependencies of the core for one request: the database of the application, the Kraken and
// Yahoo Finance price providers, the clock, and a logger with the request id (default: a new UUID).
export function getDeps(requestId?: string): Deps {
  kraken ??= createKrakenProvider(createKrakenExchange(), { now });
  yahoo ??= createYahooProvider({ now });
  return {
    db: getDb(),
    prices: kraken,
    priceProviders: { KRAKEN: kraken, YAHOO: yahoo },
    now,
    log: createLogger(requestId ?? randomUUID()),
  };
}
