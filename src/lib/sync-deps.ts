// getSyncDeps: the dependencies of a function of the sync for one request of the application.
import { createKrakenConnector } from "@/connectors/kraken-connector";
import { parseKeyRing, type KeyRing } from "@/core/secrets";
import type { SyncDeps } from "@/core/sync-deps";
import { getDeps } from "@/lib/deps";
import { env } from "@/lib/env";
import { createKrakenExchange } from "@/providers/kraken-exchange";

// One key ring for the process, from ENCRYPTION_KEYS.
let keyRing: KeyRing | undefined;

// Kraken is the only exchange of the first version. Each call of the connector makes a new CCXT
// client with the key of its connection.
const krakenConnector = createKrakenConnector(createKrakenExchange);
const connectors = { get: (platformSlug: string) => (platformSlug === "kraken" ? krakenConnector : null) };

// The dependencies of getDeps, with the exchange connectors and the key ring.
export function getSyncDeps(requestId?: string): SyncDeps {
  keyRing ??= parseKeyRing(env.ENCRYPTION_KEYS);
  return { ...getDeps(requestId), connectors, keyRing };
}
