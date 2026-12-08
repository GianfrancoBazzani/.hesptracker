import { deleteAccountAction, signOutAction } from "@/app/actions/account";
import { updatePreferencesAction } from "@/app/actions/settings";
import { SettingsView } from "@/components/views/settings-view";
import { getSettings } from "@/core";
import { getDeps } from "@/lib/deps";
import { env } from "@/lib/env";
import { requireHumanActor } from "@/lib/session";

export default async function SettingsPage() {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const settings = await getSettings(deps, actor);
  const display = { now: deps.now().toISOString(), timeZone: settings.timeZone, locale: settings.locale };
  return (
    <SettingsView settings={settings} mcpUrl={`${env.BETTER_AUTH_URL}/api/mcp`} onSave={updatePreferencesAction}
      onSignOut={signOutAction} onDelete={deleteAccountAction} display={display} />
  );
}
