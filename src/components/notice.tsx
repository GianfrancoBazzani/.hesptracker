"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Pill } from "./pill";

// Notice (STYLE.md 11.11). It closes after 5 s. On a phone it sits above the bottom bar of the header. Give it a new `key` to show a new notice.
export function Notice({ tone, pill, children }: { tone: "up" | "down"; pill: string; children?: ReactNode }) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setOpen(false), 5000);
    return () => clearTimeout(t);
  }, []);
  if (!open) return null;
  const [glyph, ...word] = pill.split(" ");
  return (
    <div role="status" className="fixed right-6 bottom-6 max-sm:bottom-20 flex w-[min(400px,100vw-48px)] items-center gap-3 rounded-md border border-line-strong bg-raised px-4 py-3">
      <Pill tone={tone}><span aria-hidden="true">{glyph}</span>{word.join(" ")}</Pill>
      {children && <p className="text-ink-muted">{children}</p>}
    </div>
  );
}
