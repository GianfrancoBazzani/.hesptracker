"use client";
import { useState } from "react";
import type { AccountView, ConnectionView, SyncResult } from "@/core";
import { BlockHeading } from "./block-heading";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { attempt, type ActionResult, type Display } from "./display";
import { Field } from "./field";
import { List, Row } from "./list";
import { Notice } from "./notice";
import { Pill } from "./pill";
import { RelTime } from "./rel-time";
import { Segmented } from "./segmented";

// The exchanges block of the Settings page (plan 3, spec 9.2): the connections to Kraken, a sync, a
// removal, and the form of a new read-only key. The key goes only to `onAdd`: the page does not keep it.
export function ExchangesBlock({ connections, krakenAccounts, onAdd, onSync, onRemove, display }: {
  connections: ConnectionView[];
  krakenAccounts: AccountView[];
  onAdd: (formData: FormData) => Promise<ActionResult<unknown>>;
  onSync: (connectionId: string) => Promise<ActionResult<SyncResult>>;
  onRemove: (connectionId: string) => Promise<ActionResult<unknown>>;
  display: Display;
}) {
  const [busy, setBusy] = useState<string | null>(null); // "add", or the id of the connection that syncs
  const [removing, setRemoving] = useState<ConnectionView | null>(null);
  const [notice, setNotice] = useState<{ n: number; ok: boolean; message: string } | null>(null);
  const show = (ok: boolean, message: string) => setNotice((x) => ({ n: (x?.n ?? 0) + 1, ok, message }));

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    form.reset(); // the key and the secret leave the fields at once, also if the action fails
    setBusy("add");
    const r = await attempt(() => onAdd(data));
    setBusy(null);
    show(r.ok, r.ok ? "The connection is added." : r.message);
  }

  async function sync(connectionId: string) {
    setBusy(connectionId);
    const r = await attempt(() => onSync(connectionId));
    setBusy(null);
    if (!r.ok) return show(false, r.message);
    const s = r.data;
    if (s.status === "DONE") show(true, `Wrote ${s.written} operations. Adopted ${s.adopted}. Skipped ${s.skippedCount}.`);
    else show(false, s.error?.message ?? "Something went wrong.");
  }

  async function remove() {
    if (!removing) return;
    const r = await attempt(() => onRemove(removing.id));
    setRemoving(null);
    show(r.ok, r.ok ? "The connection is removed." : r.message);
  }

  return (
    <section id="exchanges" aria-labelledby="exchanges-title" className="flex flex-col gap-4">
      <BlockHeading id="exchanges-title" title="Exchanges" count={connections.length} />
      {connections.length > 0 && (
        <List label="Exchange connections">
          {connections.map((c) => {
            const running = c.syncing || busy === c.id;
            return (
              <Row key={c.id} data-row="connection"
                first={<>
                  <span className="truncate text-ink" title={c.accountName}>{c.accountName}</span>
                  {running && <Pill tone="agent" small>Running</Pill>}
                </>}
                second={<>
                  <span>Last sync {c.lastSyncAt ? <RelTime at={c.lastSyncAt} display={display} /> : "—"}</span>
                  {c.lastError && <>
                    <span aria-hidden="true">·</span>
                    <span className="text-down"><span aria-hidden="true">✕</span> {c.lastError}</span>
                  </>}
                </>}
                right={<span className="flex gap-3">
                  <Button onClick={() => sync(c.id)} disabled={running}>Sync now</Button>
                  <Button destructive onClick={() => setRemoving(c)}>Remove</Button>
                </span>} />
            );
          })}
        </List>
      )}
      <p className="max-w-[68ch] text-ink-muted">Give the key only the permission to query closed orders and trades. The tracker places no order.</p>
      {/* method="post": a submit before the page is interactive must not put the key and the secret in the URL. */}
      <form method="post" onSubmit={add} className="flex flex-col gap-5">
        <div className="grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
          <Field label="API key" name="apiKey" type="password" autoComplete="off" />
          <Field label="API secret" name="apiSecret" type="password" autoComplete="off" />
        </div>
        {krakenAccounts.length > 1 && (
          <div className="flex flex-col items-start gap-1">
            <span className="type-small text-ink-muted">Account</span>
            <Segmented label="Account" name="accountId" value=""
              options={krakenAccounts.map((a) => ({ value: a.id, label: a.name }))} />
          </div>
        )}
        <div><Button type="submit" disabled={busy === "add"}>Connect</Button></div>
      </form>
      <Dialog open={removing !== null} title="Remove connection" onCancel={() => setRemoving(null)}
        confirm={<Button destructive onClick={remove}>Remove</Button>}>
        Remove this connection? The key is deleted. The operations stay.
      </Dialog>
      {notice && <Notice key={notice.n} tone={notice.ok ? "up" : "down"} pill={notice.ok ? "✓ Done" : "✕ Failed"}>{notice.message}</Notice>}
    </section>
  );
}
