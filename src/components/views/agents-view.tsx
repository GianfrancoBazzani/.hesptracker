"use client";
import Link from "next/link";
import { useState } from "react";
import type { AgentView } from "@/core";
import { ActorMark } from "../actor-mark";
import { BlockHeading } from "../block-heading";
import { Button } from "../button";
import { Dialog } from "../dialog";
import { attempt, type ActionResult, type Display } from "../display";
import { EmptyState } from "../empty-state";
import { Field } from "../field";
import { List, Row } from "../list";
import { Notice } from "../notice";
import { RelTime } from "../rel-time";

type Patch = { callsign?: string; name?: string };
type Failure = { n: number; message: string };

function EditRow({ agent, onSave, onCancel }: { agent: AgentView; onSave: (p: Patch) => Promise<string | null>; onCancel: () => void }) {
  const [error, setError] = useState<{ callsign?: string; name?: string }>({});
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    const message = await onSave({ callsign: String(form.get("callsign")), name: String(form.get("name")) });
    setBusy(false);
    if (message) setError({ callsign: message });
  }
  return (
    <li>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3 px-3 py-2.5">
        <Field label="Callsign" name="callsign" defaultValue={agent.callsign} error={error.callsign} className="w-32" autoFocus />
        <Field label="Name" name="name" defaultValue={agent.name} className="min-w-48 flex-1" />
        <Button type="submit" disabled={busy}>Save</Button>
        <Button variant="text" onClick={onCancel}>Cancel</Button>
      </form>
    </li>
  );
}

export function AgentsView({ agents, onUpdate, onRemove, display }: {
  agents: AgentView[];
  onUpdate: (agentId: string, patch: Patch) => Promise<ActionResult<unknown>>;
  onRemove: (agentId: string) => Promise<ActionResult<unknown>>;
  display: Display;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<AgentView | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const fail = (message: string) => setFailure((f) => ({ n: (f?.n ?? 0) + 1, message }));

  // An error of the callsign shows under its field; another error shows in a notice.
  async function save(agentId: string, patch: Patch): Promise<string | null> {
    const r = await attempt(() => onUpdate(agentId, patch));
    if (r.ok) { setEditing(null); return null; }
    if (r.code === "CALLSIGN_INVALID" || r.code === "CALLSIGN_TAKEN") return r.message;
    fail(r.message);
    return null;
  }

  async function remove() {
    if (!removing) return;
    const r = await attempt(() => onRemove(removing.id));
    setRemoving(null);
    if (!r.ok) fail(r.message);
  }

  return (
    <section aria-labelledby="agents" className="flex flex-col gap-2">
      <BlockHeading id="agents" title="Agents" count={agents.length} />
      {agents.length === 0 ? (
        <EmptyState>
          <p>No agent is connected</p>
          <Link href="/settings#connect" className="text-ink">Connect an agent</Link>
        </EmptyState>
      ) : (
        <List label="Agents">
          {agents.map((a) => editing === a.id ? (
            <EditRow key={a.id} agent={a} onSave={(p) => save(a.id, p)} onCancel={() => setEditing(null)} />
          ) : (
            <Row key={a.id} data-row="agent"
              first={<><ActorMark actor="AGENT" callsign={a.callsign} /><span className="truncate text-ink" title={a.name}>{a.name}</span></>}
              second={<>Last use <RelTime at={a.lastSeenAt} display={display} /></>}
              right={<span className="flex gap-3">
                <Button variant="text" onClick={() => setEditing(a.id)}>Edit</Button>
                <Button destructive onClick={() => setRemoving(a)}>Remove</Button>
              </span>} />
          ))}
        </List>
      )}
      <Dialog open={removing !== null} title={`Remove ${removing?.callsign ?? ""}`} onCancel={() => setRemoving(null)}
        confirm={<Button destructive onClick={remove}>Remove</Button>}>
        Remove this agent? It loses its access. Its past changes stay in the activity.
      </Dialog>
      {failure && <Notice key={failure.n} tone="down" pill="✕ Failed">{failure.message}</Notice>}
    </section>
  );
}
