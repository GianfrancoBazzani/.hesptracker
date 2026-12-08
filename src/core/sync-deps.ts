// The dependencies of a function of the sync: the Deps of the core, the exchange connector of a
// platform slug (null: no connector), and the key ring of the encryption of the exchange keys.
import type { ExchangeConnector } from "@/connectors/exchange-connector";
import type { Deps } from "./deps";
import type { KeyRing } from "./secrets";

export type SyncDeps = Deps & {
  connectors: { get(platformSlug: string): ExchangeConnector | null };
  keyRing: KeyRing;
};
