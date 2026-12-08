"use client";
import { useState } from "react";
import type { ValueSeries } from "@/core";
import { Num, toNum } from "./num";

const W = 1000, H = 100;

function label(date: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(`${date}T00:00:00Z`));
}

// Main chart (STYLE.md 14.1). The exception of spec 6.3: the line changes each value to a number for its
// coordinates. No number of this geometry shows as text; the values that show come from the core.
export function Chart({ series, onPoint }: { series: ValueSeries; onPoint?: (index: number | null) => void }) {
  const [active, setActive] = useState<number | null>(null);
  const points = series.points;
  const values = points.map((p) => Number(p.value));
  const min = Math.min(...values), max = Math.max(...values);
  const x = (i: number) => (points.length === 1 ? W / 2 : (i / (points.length - 1)) * W);
  const y = (v: number) => (max === min ? H / 2 : H - ((v - min) / (max - min)) * H * 0.9 - H * 0.05);
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ");
  const area = `${line} L${x(points.length - 1)},${H} L${x(0)},${H} Z`;
  const labels = points.length ? [0, 0.25, 0.5, 0.75, 1].map((f) => points[Math.round(f * (points.length - 1))].date) : [];

  function pick(i: number | null) {
    setActive(i);
    onPoint?.(i);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!points.length) return;
    const box = e.currentTarget.getBoundingClientRect();
    pick(Math.round(((e.clientX - box.left) / box.width) * (points.length - 1)));
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!points.length) return;
    if (e.key === "ArrowRight") pick(Math.min((active ?? -1) + 1, points.length - 1));
    else if (e.key === "ArrowLeft") pick(Math.max((active ?? points.length) - 1, 0));
    else if (e.key === "Escape") pick(null);
    else return;
    e.preventDefault();
  }

  const s = series.summary;
  return (
    <figure className="flex flex-col gap-2">
      <div tabIndex={points.length ? 0 : -1} onPointerMove={onPointerMove} onPointerLeave={() => pick(null)} onBlur={() => pick(null)} onKeyDown={onKeyDown}
        aria-describedby="chart-summary" className="relative h-[220px] max-sm:h-[160px]">
        {points.length > 0 && (
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" className="h-full w-full">
            <path d={area} className="fill-ink/5" />
            <path d={line} fill="none" strokeWidth={1.5} vectorEffect="non-scaling-stroke" className="stroke-ink" />
          </svg>
        )}
        {active !== null && points[active] && (
          <>
            <div aria-hidden="true" className="absolute inset-y-0 w-px bg-line-strong" style={{ left: `${(x(active) / W) * 100}%` }} />
            <div aria-hidden="true" className="absolute size-1.5 -translate-1/2 rounded-full bg-ink"
              style={{ left: `${(x(active) / W) * 100}%`, top: `${(y(values[active]) / H) * 100}%` }} />
          </>
        )}
      </div>
      <div aria-hidden="true" className="type-num-sm flex min-h-4 justify-between border-t border-line pt-2 text-ink-muted">
        {labels.map((d, i) => <span key={i}>{label(d)}</span>)}
      </div>
      <figcaption id="chart-summary" className="sr-only">
        {s ? (
          <>Start <Num value={toNum(s.start)} kind="money" />, end <Num value={toNum(s.end)} kind="money" />,
            change <Num value={toNum(s.change)} kind="money" change />, high <Num value={toNum(s.high)} kind="money" />,
            low <Num value={toNum(s.low)} kind="money" /></>
        ) : "No data for this period"}
      </figcaption>
    </figure>
  );
}
