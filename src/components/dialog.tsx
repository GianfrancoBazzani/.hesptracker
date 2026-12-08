"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./button";

// Dialog (STYLE.md 11.12): only to confirm a destructive action. ⎋ and Cancel close it.
// A modal <dialog> keeps the focus inside it; on close the focus goes back to the element that opened it.
export function Dialog({ open, title, children, confirm, onCancel }: {
  open: boolean; title: string; children: ReactNode; confirm: ReactNode; onCancel: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    cancel.current?.focus();
    return () => opener?.focus();
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={dialog} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onCancel(); }}
      className="m-auto w-[min(480px,100vw-32px)] flex-col gap-5 rounded-xl border border-line-strong bg-raised p-7 backdrop:bg-scrim open:flex">
      <h2 id={id} className="type-title text-ink">{title}</h2>
      <p className="text-ink-muted">{children}</p>
      <div className="flex justify-end gap-3">
        <Button ref={cancel} onClick={onCancel}>Cancel</Button>
        {confirm}
      </div>
    </dialog>
  );
}
