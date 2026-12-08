import type { ReactNode } from "react";

// Stat row (STYLE.md 11.8).
export function StatRow({ stats }: { stats: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-6 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
      {stats.map((s) => (
        <div key={s.label} className="flex flex-col gap-1">
          <dt className="type-small text-ink-muted">{s.label}</dt>
          <dd className="type-num-lg text-ink">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}
