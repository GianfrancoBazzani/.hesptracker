"use client";
import { useState, type ReactNode } from "react";
import type { Amount, Period, ValueSeries } from "@/core";
import { Chart } from "./chart";
import type { Display } from "./display";
import { ChangePill, Num, toNum } from "./num";
import { Segmented } from "./segmented";
import { StatRow } from "./stat-row";

const periods: { value: Period; label: string }[] = [
  { value: "1W", label: "1W" }, { value: "1M", label: "1M" }, { value: "YTD", label: "YTD" }, { value: "1Y", label: "1Y" }, { value: "ALL", label: "All" },
];

// Hero (STYLE.md 13.1). A period links to `${periodBase}?period=<period>`. With the pointer on the chart, it shows the value and the change of that point.
export function Hero({ label, value, currency, dayChange, dayChangePct, series, period, periodBase, stats, note, noteTone = "muted", display }: {
  label: string; value: Amount | null; currency: string | null; dayChange: Amount | null; dayChangePct: Amount | null;
  series: ValueSeries; period: Period; periodBase: string; stats: { label: string; value: ReactNode }[];
  note?: string; noteTone?: "muted" | "accent"; display: Display;
}) {
  const [index, setIndex] = useState<number | null>(null);
  const point = index === null ? null : series.points[index];
  const shown = point ? { value: point.value, change: point.change, pct: point.changePct } : { value, change: dayChange, pct: dayChangePct };
  return (
    <section aria-labelledby="hero" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-3">
          <h1 id="hero" className="type-body text-ink-muted">{label}</h1>
          <p className="flex items-baseline gap-2.5">
            <Num value={toNum(shown.value)} kind="money" locale={display.locale} className="type-hero text-ink" />
            {currency && shown.value !== null && <span className="type-num text-ink-muted">{currency}</span>}
          </p>
          <p className="flex flex-wrap items-center gap-2">
            <ChangePill value={toNum(shown.pct)} locale={display.locale} />
            <Num value={toNum(shown.change)} kind="money" change locale={display.locale} className="type-num" />
            <span className="text-ink-muted">{point ? "since the start" : "today"}</span>
          </p>
        </div>
        <Segmented label="Period" numeric value={period} options={periods.map((p) => ({ ...p, href: `${periodBase}?period=${p.value}` }))} />
      </div>
      {note && <p className={`max-w-[68ch] ${noteTone === "accent" ? "text-accent-ink" : "text-ink-muted"}`}>{note}</p>}
      <Chart series={series} label={`Chart of ${label}`} locale={display.locale} onPoint={setIndex} />
      <StatRow stats={stats} />
    </section>
  );
}
