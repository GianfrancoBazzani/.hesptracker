"use client";
import { useId, useState, type ReactNode } from "react";
import type { AssetPriceSeries } from "@/core";
import { EmptyState } from "./empty-state";
import { Num, toNum } from "./num";

const W = 1000, H = 200;

function axisDate(date: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(`${date}T00:00:00Z`));
}

// The runs of points that have a value, in sequence. A point with no value breaks the line.
function runs(values: (number | null)[]): { i: number; v: number }[][] {
  const all: { i: number; v: number }[][] = [];
  let run: { i: number; v: number }[] = [];
  values.forEach((v, i) => {
    if (v !== null) run.push({ i, v });
    else if (run.length) { all.push(run); run = []; }
  });
  if (run.length) all.push(run);
  return all;
}

// One line of the key: a sample of the line, its name, and the value of the point that shows.
function Key({ sample, name, children }: { sample: string; name: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className={`w-3.5 border-t-2 ${sample}`} />
      <span className="type-caption text-ink-muted">{name}</span>
      {children}
    </span>
  );
}

// The price of an asset and the average cost of its position, on one value axis (STYLE.md 14.2). The
// exception of the chart line (STYLE.md 14.1): the lines change each amount to a number for its
// coordinates. No number of this geometry shows as text; each number that shows comes from the core.
export function AssetPriceChart({ series, locale, label }: { series: AssetPriceSeries; locale: string; label: string }) {
  const summaryId = useId();
  const [active, setActive] = useState<number | null>(null);
  const points = series.points;
  const s = series.summary;

  // No day of the period has a price, for example a MANUAL asset.
  if (!s || points.length === 0) return <EmptyState><p>No price history for this period</p></EmptyState>;

  const prices = points.map((p) => (p.price === null ? null : Number(p.price)));
  const costs = points.map((p) => (p.averageCost === null ? null : Number(p.averageCost)));
  const values = [...prices, ...costs].filter((v) => v !== null);
  const min = Math.min(...values), max = Math.max(...values);
  const x = (i: number) => (points.length === 1 ? W / 2 : (i / (points.length - 1)) * W);
  const y = (v: number) => (max === min ? H / 2 : H - ((v - min) / (max - min)) * H * 0.8 - H * 0.1);
  const left = (i: number) => `${(x(i) / W) * 100}%`;
  const top = (v: number) => `${(y(v) / H) * 100}%`;

  const priceLines = runs(prices).map((run) => ({
    line: run.map((p, k) => `${k ? "L" : "M"}${x(p.i)},${y(p.v)}`).join(" "),
    from: x(run[0].i),
    to: x(run[run.length - 1].i),
  }));
  // The average cost changes only on the day of an operation, thus its line is a line of steps.
  const costLines = runs(costs).map((run) =>
    points.length === 1 ? `M0,${y(run[0].v)} H${W}` : `M${x(run[0].i)},${y(run[0].v)}${run.slice(1).map((p) => ` H${x(p.i)} V${y(p.v)}`).join("")}`);
  // Up to five labels, each under its point. With fewer than five points, two fractions can round to the same point.
  const labels = [...new Set([0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (points.length - 1))))];

  const point = active === null ? null : points[active];
  const shown = point ?? points[points.length - 1];

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const index = Math.round(((e.clientX - box.left) / box.width) * (points.length - 1));
    setActive(Math.max(0, Math.min(points.length - 1, index)));
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight") setActive(Math.min((active ?? -1) + 1, points.length - 1));
    else if (e.key === "ArrowLeft") setActive(Math.max((active ?? points.length) - 1, 0));
    else if (e.key === "Escape" && active !== null) setActive(null);
    else return;
    e.preventDefault();
    e.stopPropagation();   // the first ⎋ leaves the point; it does not close the dialog
  }

  return (
    <figure className="flex flex-col gap-3">
      {/* The values are in this line, not in a tooltip and not on the plot (STYLE.md 14.1, rule 6). */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <Key sample="border-slice-1" name="Price">
            <Num value={toNum(shown.price)} kind="price" locale={locale} className="type-num text-ink" />
          </Key>
          <Key sample="border-dashed border-ink-muted" name="Average cost">
            <Num value={toNum(shown.averageCost)} kind="price" locale={locale} className="type-num text-ink" />
          </Key>
        </div>
        <p className="type-caption flex flex-wrap items-baseline gap-x-4 text-ink-muted">
          {point ? <span className="type-num-sm">{point.date}</span> : (
            <>
              <span>Low <Num value={toNum(s.minPrice)} kind="price" locale={locale} className="type-num-sm text-ink" /></span>
              <span>High <Num value={toNum(s.maxPrice)} kind="price" locale={locale} className="type-num-sm text-ink" /></span>
              <span>Change <Num value={toNum(s.changePct)} kind="pct" change locale={locale} className="type-num-sm" /></span>
            </>
          )}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <div tabIndex={0} onPointerMove={onPointerMove} onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)} onKeyDown={onKeyDown}
          role="img" aria-label={label} aria-describedby={summaryId} className="relative h-[220px] rounded-xs max-sm:h-[160px]">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" className="h-full w-full">
            {priceLines.map((p) => p.from !== p.to && <path key={`a${p.from}`} d={`${p.line} L${p.to},${H} L${p.from},${H} Z`} className="fill-slice-1/12" />)}
            {costLines.map((d) => (
              <path key={d} d={d} fill="none" strokeWidth={1.5} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" className="stroke-ink-muted" />
            ))}
            {priceLines.map((p) => (
              <path key={`p${p.from}`} d={p.line} fill="none" strokeWidth={1.5} vectorEffect="non-scaling-stroke" className="stroke-slice-1" />
            ))}
          </svg>
          {/* One day has no line: a dot shows its price. */}
          {points.length === 1 && prices[0] !== null && (
            <div aria-hidden="true" className="absolute size-1.5 -translate-1/2 rounded-full bg-slice-1" style={{ left: left(0), top: top(prices[0]) }} />
          )}
          {active !== null && point && (
            <>
              <div aria-hidden="true" className="absolute inset-y-0 w-px bg-line-strong" style={{ left: left(active) }} />
              {costs[active] !== null && (
                <div aria-hidden="true" className="absolute size-1.5 -translate-1/2 rounded-full bg-ink-muted" style={{ left: left(active), top: top(costs[active]) }} />
              )}
              {prices[active] !== null && (
                <div aria-hidden="true" className="absolute size-1.5 -translate-1/2 rounded-full bg-slice-1" style={{ left: left(active), top: top(prices[active]) }} />
              )}
            </>
          )}
        </div>
        <div aria-hidden="true" className="type-num-sm relative h-6 border-t border-line text-ink-muted">
          {labels.map((i) => {
            // The first label starts at its point and the last ends at it, so that no label goes past the chart.
            const align = points.length === 1 ? "-translate-x-1/2" : i === 0 ? "" : i === points.length - 1 ? "-translate-x-full" : "-translate-x-1/2";
            return <span key={i} className={`absolute top-2 whitespace-nowrap ${align}`} style={{ left: left(i) }}>{axisDate(points[i].date, locale)}</span>;
          })}
        </div>
      </div>

      <figcaption id={summaryId} className="sr-only">
        Price: start <Num value={toNum(s.startPrice)} kind="price" locale={locale} />, end <Num value={toNum(s.endPrice)} kind="price" locale={locale} />,
        change <Num value={toNum(s.change)} kind="price" change locale={locale} />, high <Num value={toNum(s.maxPrice)} kind="price" locale={locale} />,
        low <Num value={toNum(s.minPrice)} kind="price" locale={locale} />
      </figcaption>
    </figure>
  );
}
