"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./button";

// Dialog (STYLE.md 11.12): only to confirm a destructive action. ⎋ and Cancel close it.
export function Dialog({ open, title, children, confirm, onCancel }: {
  open: boolean; title: string; children: ReactNode; confirm: ReactNode; onCancel: () => void;
}) {
  const id = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    cancel.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-scrim">
      <div role="dialog" aria-modal="true" aria-labelledby={id}
        className="flex w-[min(480px,100vw-32px)] flex-col gap-5 rounded-xl border border-line-strong bg-raised p-7">
        <h2 id={id} className="type-title text-ink">{title}</h2>
        <p className="text-ink-muted">{children}</p>
        <div className="flex justify-end gap-3">
          <Button ref={cancel} onClick={onCancel}>Cancel</Button>
          {confirm}
        </div>
      </div>
    </div>
  );
}
