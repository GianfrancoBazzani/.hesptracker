// The dependencies of a function of the sync: the Deps of the core, the exchange connector of a
// platform slug (null: no connector), and the key ring of the encryption of the exchange keys.
import type { ExchangeConnector } from "@/connectors/exchange-connector";
import type { Deps } from "./deps";
import { CoreError } from "./errors";
import type { KeyRing } from "./secrets";

export type SyncDeps = Deps & {
  connectors: { get(platformSlug: string): ExchangeConnector | null };
  keyRing: KeyRing;
};

// The Deps of a caller that gets only Deps, for example an MCP tool, as SyncDeps. The entry point
// (the MCP route, the scheduler) gives SyncDeps; deps without the connectors or the key ring are an
// error of the code, not of the caller: the log gets it, and the caller gets INTERNAL.
export function requireSyncDeps(deps: Deps): SyncDeps {
  const candidate = deps as Partial<SyncDeps>;
  if (candidate.connectors === undefined || candidate.keyRing === undefined) {
    deps.log.error("A function of the sync got deps without the exchange connectors or the key ring.");
    throw new CoreError("INTERNAL", "Something went wrong.");
  }
  return deps as SyncDeps;
}
