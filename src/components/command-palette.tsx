"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { signOutAction } from "@/app/actions/account";
import { AssetDetailModal, type AssetPreview, type LoadAsset } from "./asset-detail-modal";
import { attempt, REQUEST_FAILED, type Display } from "./display";
import { Notice } from "./notice";
import { applyTheme } from "./theme";

export const pages = [
  { href: "/", label: "Overview" },
  { href: "/allocation", label: "Allocation" },
  { href: "/activity", label: "Activity" },
  { href: "/agents", label: "Agents" },
  { href: "/settings", label: "Settings" },
];

const OPEN = "palette:open";
export const openPalette = () => window.dispatchEvent(new Event(OPEN));

type Item = { key: string; group: "Symbols" | "Pages" | "Commands"; label: string; hint?: string; run: () => void };

function toggleTheme() {
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
}

function inField(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

// j and k move between the links of the list or the table that has the focus (STYLE.md 10). ⏎ opens the link.
function moveInList(step: 1 | -1) {
  const active = document.activeElement as HTMLElement | null;
  const list = active?.closest("ul, tbody");
  if (!list) return false;
  const links = Array.from(list.querySelectorAll<HTMLElement>("a[href], button"));
  const next = links[links.indexOf(active!) + step];
  next?.focus();
  return true;
}

// Command palette (STYLE.md 11.9) and the keys of the application. A symbol opens the asset dialog
// (STYLE.md 11.12) on the page where the human is.
export function CommandPalette({ symbols, onLoadAsset, display }: {
  symbols: { assetId: string; symbol: string; name: string }[]; onLoadAsset?: LoadAsset; display: Display;
}) {
  const router = useRouter();
  const [inspected, setInspected] = useState<AssetPreview | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const [failures, setFailures] = useState(0);

  const items = useMemo<Item[]>(() => {
    const all: Item[] = [
      // Two assets can have the same symbol (a MANUAL one and a catalogue one), thus the key is the asset id.
      ...symbols.map((s) => ({ key: s.assetId, group: "Symbols" as const, label: s.symbol, hint: s.name, run: () => setInspected(s) })),
      ...[...pages, { href: "/holdings", label: "Holdings" }].map((p) => ({ key: p.href, group: "Pages" as const, label: p.label, run: () => router.push(p.href) })),
      { key: "theme", group: "Commands", label: "Switch theme", hint: "⇧⌘L", run: toggleTheme },
      { key: "logout", group: "Commands", label: "Log out", run: () => attempt(signOutAction).then((r) => { if (r && !r.ok) setFailures((n) => n + 1); }) },
    ];
    const q = query.trim().toLowerCase();
    return q ? all.filter((i) => `${i.label} ${i.hint ?? ""}`.toLowerCase().includes(q)) : all;
  }, [symbols, query, router]);

  function show() { setQuery(""); setActive(0); setOpen(true); }

  useEffect(() => {
    const onOpen = () => show();
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && !e.shiftKey && e.key.toLowerCase() === "k") { e.preventDefault(); show(); return; }
      if (mod && e.shiftKey && e.key.toLowerCase() === "l") { e.preventDefault(); toggleTheme(); return; }
      if (mod || e.altKey || inField(e.target)) return;
      if ((e.key === "j" || e.key === "k") && moveInList(e.key === "j" ? 1 : -1)) e.preventDefault();
    };
    window.addEventListener(OPEN, onOpen);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener(OPEN, onOpen); window.removeEventListener("keydown", onKey); };
  }, []);

  useEffect(() => { if (open) input.current?.focus(); }, [open]);

  const notice = failures > 0 && <Notice key={failures} tone="down" pill="✕ Failed">{REQUEST_FAILED}</Notice>;
  const assetDialog = (
    <AssetDetailModal key={inspected?.assetId ?? "closed"} asset={inspected} onClose={() => setInspected(null)} onLoad={onLoadAsset} display={display} />
  );
  if (!open) return <>{notice}{assetDialog}</>;

  function choose(item: Item | undefined) {
    if (!item) return;
    setOpen(false);
    item.run();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") setOpen(false);
    else if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); choose(items[active]); }
  }

  const groups = (["Symbols", "Pages", "Commands"] as const).filter((g) => items.some((i) => i.group === g));
  return (
    <>
    {notice}
    {assetDialog}
    <div className="fixed inset-0" onClick={() => setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label="Command palette" onClick={(e) => e.stopPropagation()} onKeyDown={onKeyDown}
        className="mx-auto mt-[15vh] flex w-[min(640px,100vw-32px)] flex-col gap-2 rounded-xl border border-line-strong bg-raised p-2">
        <input ref={input} value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }}
          role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={`palette-${active}`}
          placeholder="Find a symbol, a page, or a command" aria-label="Find a symbol, a page, or a command"
          className="type-body h-12 bg-transparent px-3 text-ink outline-none placeholder:text-ink-muted" />
        <div id="palette-list" role="listbox" className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
          {groups.map((g) => (
            <div key={g} role="group" aria-label={g} className="flex flex-col">
              <span className="type-caption px-3 py-1 text-ink-muted">{g}</span>
              {items.map((item, i) => item.group === g && (
                <div key={`${g}-${item.key}`} id={`palette-${i}`} role="option" aria-selected={i === active}
                  onMouseMove={() => setActive(i)} onClick={() => choose(item)}
                  className={`flex h-10 cursor-pointer items-center gap-3 rounded-md px-3 ${i === active ? "bg-selection" : ""}`}>
                  <span className={g === "Symbols" ? "type-num-strong text-ink" : "text-ink"}>{item.label}</span>
                  {item.hint && <span className={`ml-auto text-ink-muted ${g === "Commands" ? "type-num-sm" : "type-small"}`}>{item.hint}</span>}
                </div>
              ))}
            </div>
          ))}
          {items.length === 0 && <p className="px-3 py-2 text-ink-muted">No match</p>}
        </div>
      </div>
    </div>
    </>
  );
}
