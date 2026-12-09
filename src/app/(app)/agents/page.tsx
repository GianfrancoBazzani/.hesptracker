import { removeAgentAction, updateAgentAction } from "@/app/actions/agents";
import { AgentsView } from "@/components/views/agents-view";
import { getSettings, listAgents } from "@/core";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";

export default async function AgentsPage() {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const [agents, settings] = await Promise.all([listAgents(deps, actor), getSettings(deps, actor)]);
  const display = { now: deps.now().toISOString(), timeZone: settings.timeZone, locale: settings.locale };
  return <AgentsView agents={agents} onUpdate={updateAgentAction} onRemove={removeAgentAction} display={display} />;
}
