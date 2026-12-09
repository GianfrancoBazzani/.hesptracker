import type { ReactNode } from "react";

// Empty state (STYLE.md 11.13).
export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="flex flex-col items-center gap-2 py-8 text-center text-ink-muted">{children}</div>;
}
