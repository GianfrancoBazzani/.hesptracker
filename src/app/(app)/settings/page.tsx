import { deleteAccountAction, signOutAction } from "@/app/actions/account";
import { addConnectionAction, removeConnectionAction, syncNowAction } from "@/app/actions/exchanges";
import { updatePreferencesAction } from "@/app/actions/settings";
import { ExchangesBlock } from "@/components/exchanges-block";
import { SettingsView } from "@/components/views/settings-view";
import { getSettings, listAccounts, listConnections } from "@/core";
import { getDeps } from "@/lib/deps";
import { env } from "@/lib/env";
import { requireHumanActor } from "@/lib/session";

// A sync of the button can run for SYNC_BUDGET_MS (plan 3, Task 6).
export const maxDuration = 60;

export default async function SettingsPage() {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const [settings, connections, accounts] = await Promise.all([
    getSettings(deps, actor), listConnections(deps, actor), listAccounts(deps, actor),
  ]);
  const display = { now: deps.now().toISOString(), timeZone: settings.timeZone, locale: settings.locale };
  const exchanges = (
    <ExchangesBlock connections={connections} krakenAccounts={accounts.filter((a) => a.platform.slug === "kraken")}
      onAdd={addConnectionAction} onSync={syncNowAction} onRemove={removeConnectionAction} display={display} />
  );
  return (
    <SettingsView settings={settings} mcpUrl={`${env.BETTER_AUTH_URL}/api/mcp`} onSave={updatePreferencesAction}
      onSignOut={signOutAction} onDelete={deleteAccountAction} exchanges={exchanges} display={display} />
  );
}
