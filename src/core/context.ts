// The context of a conversation (tool get_context, spec 7.4): what an agent needs before it writes.
import { listAccounts, type AccountView } from "./accounts";
import type { Actor } from "./actor";
import type { Deps } from "./deps";
import { getSettings } from "./settings";

export type Context = {
  now: string;
  timeZone: string | null;
  baseCurrency: string | null;
  accounts: AccountView[];
  callsign: string | null; // the callsign of the agent; null for the human or the sync
};

export async function getContext(deps: Deps, actor: Actor): Promise<Context> {
  const settings = await getSettings(deps, actor);
  return {
    now: deps.now().toISOString(),
    timeZone: settings.timeZone,
    baseCurrency: settings.baseCurrency,
    accounts: await listAccounts(deps, actor),
    callsign: actor.kind === "agent" ? actor.callsign : null,
  };
}
