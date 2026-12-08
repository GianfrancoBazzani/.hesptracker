// getDeps: the dependencies of the core for one request of the application.
import { randomUUID } from "node:crypto";
import type { Deps } from "@/core";
import { getDb } from "@/lib/db";
import { createLogger } from "@/lib/log";
import { createKrakenExchange } from "@/providers/kraken-exchange";
import { createKrakenProvider } from "@/providers/kraken-provider";
import type { PriceProvider } from "@/providers/price-provider";

// The clock of the application. The provider uses the same clock as the core (R8).
const now = () => new Date();

// One provider for the process: it keeps the markets of Kraken after the first load.
let prices: PriceProvider | undefined;

// The dependencies of the core for one request: the database of the application, the Kraken
// price provider, the clock, and a logger with the request id (default: a new UUID).
export function getDeps(requestId?: string): Deps {
  prices ??= createKrakenProvider(createKrakenExchange(), { now });
  return { db: getDb(), prices, now, log: createLogger(requestId ?? randomUUID()) };
}
