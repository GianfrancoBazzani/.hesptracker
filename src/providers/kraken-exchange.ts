import { kraken } from "ccxt";
import { PROVIDER_TIMEOUT_MS } from "@/core/limits";

// The CCXT client of Kraken, with its rate limit and a timeout for each call. The price provider
// uses it with no credentials: the public market data needs no key. Plan 3 gives the read-only
// key of a connection. The verbose mode of CCXT, which writes each request to the console, stays off.
export function createKrakenExchange(credentials?: { apiKey: string; apiSecret: string }): kraken {
  return new kraken({
    enableRateLimit: true,
    timeout: PROVIDER_TIMEOUT_MS,
    ...(credentials ? { apiKey: credentials.apiKey, secret: credentials.apiSecret } : {}),
  });
}
