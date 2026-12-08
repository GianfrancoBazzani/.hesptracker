// The retry of a call to Kraken after a network error.
import { NetworkError } from "ccxt";
import { PROVIDER_TRIES } from "@/core/limits";

// The wait before the second try; each next try waits one more step.
const BACKOFF_MS = 250;

// Runs the call, and tries again only on a network error of CCXT: NetworkError and its
// subclasses (RequestTimeout, RateLimitExceeded, ExchangeNotAvailable, …). Any other error, for
// example a bad symbol or a bad key, throws at once. After the last try, the last error throws.
export async function withRetry<T>(fn: () => Promise<T>, tries: number = PROVIDER_TRIES): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (!(error instanceof NetworkError) || attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, BACKOFF_MS * attempt));
    }
  }
}
