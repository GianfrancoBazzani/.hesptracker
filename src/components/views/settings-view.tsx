"use client";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import type { Settings } from "@/core";
import { BlockHeading } from "../block-heading";
import { Button } from "../button";
import { Dialog } from "../dialog";
import { attempt, type ActionResult, type Display } from "../display";
import { Field } from "../field";
import { Notice } from "../notice";
import { Segmented } from "../segmented";
import { applyTheme } from "../theme";

type Handler = () => Promise<ActionResult<unknown> | void>;

function useSavedTheme() {
  return useSyncExternalStore(
    (onChange) => { window.addEventListener("storage", onChange); return () => window.removeEventListener("storage", onChange); },
    () => localStorage.getItem("theme") ?? "system",
    () => "system",
  );
}

export function SettingsView({ settings, mcpUrl, onSave, onSignOut, onDelete, exchanges, display }: {
  settings: Settings; mcpUrl: string; onSave: (form: FormData) => Promise<ActionResult<unknown>>;
  onSignOut: Handler; onDelete: Handler; exchanges?: ReactNode; display: Display;
}) {
  void display;
  const theme = useSavedTheme();
  const [error, setError] = useState<{ field: "baseCurrency" | "form"; message: string } | null>(null);
  const [notice, setNotice] = useState<{ n: number; ok: boolean; message: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const show = (ok: boolean, message: string) => setNotice((x) => ({ n: (x?.n ?? 0) + 1, ok, message }));

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    applyTheme(form.get("theme") as "light" | "dark" | "system");
    const r = await attempt(() => onSave(form));
    if (r.ok) { setError(null); show(true, "The preferences are saved."); return; }
    setError({ field: r.code === "BASE_CURRENCY_LOCKED" || r.code === "CURRENCY_MISMATCH" ? "baseCurrency" : "form", message: r.message });
  }

  async function remove() {
    const r = await attempt(onDelete);
    setDeleting(false);
    if (r && !r.ok) show(false, r.message);
  }

  async function signOut() {
    const r = await attempt(onSignOut);
    if (r && !r.ok) show(false, r.message);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(mcpUrl);
      show(true, "The URL is copied.");
    } catch {
      show(false, "The URL could not be copied. Select it and copy it by hand.");
    }
  }

  const command = `claude mcp add --transport http hesptracker ${mcpUrl}`;
  return (
    <>
      <section id="connect" aria-labelledby="connect-title" className="flex flex-col gap-4">
        <BlockHeading id="connect-title" title="Connect an agent" />
        <div className="flex flex-wrap items-end gap-3">
          <Field label="URL of the MCP server" name="mcpUrl" value={mcpUrl} readOnly className="min-w-72 flex-1" onFocus={(e) => e.currentTarget.select()} />
          <Button onClick={copy}>Copy</Button>
        </div>
        {/* The command has the full width of the block, as the fields have. Only the prose has the limit of 68ch (STYLE.md 4.3). */}
        <div className="flex flex-col gap-2 text-ink-muted">
          <p className="max-w-[68ch]">Claude Code: run this command, then log in when the agent asks.</p>
          <code className="type-num-sm wrap-anywhere rounded-md bg-bg-subtle px-3 py-2 text-ink">{command}</code>
          <p className="max-w-[68ch]">Claude: open Settings, then Connectors, then Add custom connector, and paste the URL.</p>
        </div>
      </section>
      {exchanges}
      <section aria-labelledby="preferences" className="flex flex-col gap-4">
        <BlockHeading id="preferences" title="Preferences" />
        <form onSubmit={save} className="flex flex-col gap-5">
          <div className="grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
            <Field label="Base currency" name="baseCurrency" defaultValue={settings.baseCurrency ?? ""} disabled={settings.baseCurrencyLocked}
              error={error?.field === "baseCurrency" ? error.message : undefined} />
            <Field label="Time zone" name="timeZone" defaultValue={settings.timeZone ?? ""} />
            <Field label="Locale" name="locale" defaultValue={settings.locale} />
          </div>
          <div className="flex flex-col items-start gap-1">
            <span className="type-small text-ink-muted">Theme</span>
            <Segmented key={theme} label="Theme" name="theme" value={theme}
              options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "system", label: "System" }]} />
          </div>
          {error?.field === "form" && <p className="type-caption text-down"><span aria-hidden="true">✕</span> {error.message}</p>}
          <div><Button type="submit">Save</Button></div>
        </form>
      </section>
      <section aria-labelledby="account" className="flex flex-col gap-4">
        <BlockHeading id="account" title="Account" />
        <div className="flex gap-3">
          <Button variant="text" onClick={signOut}>Log out</Button>
          <Button destructive onClick={() => setDeleting(true)}>Delete account</Button>
        </div>
      </section>
      <Dialog open={deleting} title="Delete account" onCancel={() => setDeleting(false)}
        confirm={<Button destructive onClick={remove}>Delete</Button>}>
        Delete your user account and all your data? You cannot undo this.
      </Dialog>
      {notice && <Notice key={notice.n} tone={notice.ok ? "up" : "down"} pill={notice.ok ? "✓ Done" : "✕ Failed"}>{notice.message}</Notice>}
    </>
  );
}
