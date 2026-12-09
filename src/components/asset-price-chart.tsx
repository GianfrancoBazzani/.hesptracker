"use client";
import { useId, useState } from "react";
import type { AssetPriceSeries } from "@/core";
import { Num, toNum } from "./num";

const W = 1000;
const H = 200;

function formatAxisDate(date: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(`${date}T00:00:00Z`));
}

// Asset price evolution with average unit price step line on the same y-axis (STYLE.md 14.2).
// Pure coordinate geometry; every shown figure comes directly from the deterministic core.
export function AssetPriceChart({
  series,
  currency,
  locale,
  label,
}: {
  series: AssetPriceSeries;
  currency: string | null;
  locale: string;
  label: string;
}) {
  const summaryId = useId();
  const [active, setActive] = useState<number | null>(null);
  const points = series.points;
  const s = series.summary;

  // Empty / unpriced fallback (e.g. MANUAL asset).
  if (!s || points.length === 0) {
    return (
      <div className="flex h-[180px] flex-col items-center justify-center gap-1 rounded-md bg-bg-subtle px-4 text-center">
        <p className="type-small text-ink-muted">No market price history for this period.</p>
      </div>
    );
  }

  const allValues: number[] = [];
  for (const p of points) {
    if (p.price !== null) allValues.push(Number(p.price));
    if (p.averageUnitPrice !== null) allValues.push(Number(p.averageUnitPrice));
  }
  const minVal = Math.min(...allValues);
  const maxVal = Math.max(...allValues);

  const x = (i: number) => (points.length === 1 ? W / 2 : (i / (points.length - 1)) * W);
  const y = (v: number) => (maxVal === minVal ? H / 2 : H - ((v - minVal) / (maxVal - minVal)) * H * 0.8 - H * 0.1);

  // Build contiguous market price line + flat area wash segments.
  const priceLineParts: string[] = [];
  const priceAreaParts: string[] = [];
  let segStart = -1;
  let segPath: string[] = [];

  function flushPriceSegment(endIdx: number) {
    if (segPath.length === 0) return;
    const lineD = segPath.join(" ");
    priceLineParts.push(lineD);
    if (segPath.length > 1) {
      priceAreaParts.push(`${lineD} L${x(endIdx)},${H} L${x(segStart)},${H} Z`);
    }
    segStart = -1;
    segPath = [];
  }

  points.forEach((p, i) => {
    if (p.price === null) {
      flushPriceSegment(i - 1);
      return;
    }
    const px = x(i);
    const py = y(Number(p.price));
    if (segStart === -1) {
      segStart = i;
      segPath.push(`M${px},${py}`);
    } else {
      segPath.push(`L${px},${py}`);
    }
  });
  flushPriceSegment(points.length - 1);

  // Build contiguous orthogonal step paths for the average unit price.
  const avgStepParts: string[] = [];
  let inAvg = false;
  let avgSeg = "";
  points.forEach((p, i) => {
    if (p.averageUnitPrice === null) {
      if (inAvg) {
        avgStepParts.push(avgSeg);
        inAvg = false;
        avgSeg = "";
      }
      return;
    }
    const px = x(i);
    const py = y(Number(p.averageUnitPrice));
    if (!inAvg) {
      inAvg = true;
      avgSeg = points.length === 1 ? `M0,${py} H${W}` : `M${px},${py}`;
    } else {
      avgSeg += ` H${px} V${py}`;
    }
  });
  if (inAvg) avgStepParts.push(avgSeg);

  const labels = [...new Set([0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (points.length - 1))))].filter((i) => points[i]);
  const lastPoint = points[points.length - 1];
  const activePoint = active !== null ? points[active] ?? null : null;
  const shownPrice = activePoint ? activePoint.price : s.endPrice;
  const shownAvg = activePoint ? activePoint.averageUnitPrice : lastPoint?.averageUnitPrice ?? null;

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!points.length) return;
    const box = e.currentTarget.getBoundingClientRect();
    const raw = ((e.clientX - box.left) / box.width) * (points.length - 1);
    const idx = Math.max(0, Math.min(points.length - 1, Math.round(raw)));
    setActive(idx);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!points.length) return;
    if (e.key === "ArrowRight") setActive(Math.min((active ?? -1) + 1, points.length - 1));
    else if (e.key === "ArrowLeft") setActive(Math.max((active ?? points.length) - 1, 0));
    else if (e.key === "Escape") setActive(null);
    else return;
    e.preventDefault();
  }

  return (
    <figure className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1.5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="size-2 rounded-full bg-slice-1" />
            <span className="type-caption text-ink-muted">Market price</span>
            <Num value={toNum(shownPrice)} kind="price" currency={currency ?? undefined} locale={locale} className="type-num text-ink" />
          </span>
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="inline-block w-3.5 border-t-[1.5px] border-dashed border-ink-muted" />
            <span className="type-caption text-ink-muted">Average unit price</span>
            <Num value={toNum(shownAvg)} kind="price" currency={currency ?? undefined} locale={locale} className="type-num text-ink" />
          </span>
        </div>
        <span className="type-num-sm text-ink-muted">
          {activePoint ? activePoint.date : <Num value={toNum(s.changePct)} kind="pct" change locale={locale} />}
        </span>
      </div>

      <div
        tabIndex={0}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
        role="img"
        aria-label={label}
        aria-describedby={summaryId}
        className="relative h-[210px] border-y border-line max-sm:h-[160px]"
      >
        <span aria-hidden="true" className="type-num-sm pointer-events-none absolute top-1 right-0 z-10 bg-raised/90 px-1 text-ink-muted">
          <Num value={toNum(s.maxPrice)} kind="price" locale={locale} />
        </span>
        <span aria-hidden="true" className="type-num-sm pointer-events-none absolute right-0 bottom-1 z-10 bg-raised/90 px-1 text-ink-muted">
          <Num value={toNum(s.minPrice)} kind="price" locale={locale} />
        </span>

        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" className="h-full w-full">
          {priceAreaParts.map((d, i) => (
            <path key={`a-${i}`} d={d} className="fill-slice-1/12" />
          ))}
          {avgStepParts.map((d, i) => (
            <path
              key={`avg-${i}`}
              d={d}
              fill="none"
              strokeWidth={1.5}
              strokeDasharray="5 3"
              vectorEffect="non-scaling-stroke"
              className="stroke-ink-muted"
            />
          ))}
          {priceLineParts.map((d, i) => (
            <path
              key={`p-${i}`}
              d={d}
              fill="none"
              strokeWidth={1.75}
              vectorEffect="non-scaling-stroke"
              className="stroke-slice-1"
            />
          ))}
        </svg>

        {points.length === 1 && points[0].price !== null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute size-2 -translate-1/2 rounded-full bg-slice-1"
            style={{ left: "50%", top: `${(y(Number(points[0].price)) / H) * 100}%` }}
          />
        )}

        {active !== null && activePoint && (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-px bg-line-strong"
              style={{ left: `${(x(active) / W) * 100}%` }}
            />
            {activePoint.price !== null && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute size-2 -translate-1/2 rounded-full bg-slice-1"
                style={{ left: `${(x(active) / W) * 100}%`, top: `${(y(Number(activePoint.price)) / H) * 100}%` }}
              />
            )}
            {activePoint.averageUnitPrice !== null && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute size-2 -translate-1/2 rounded-full bg-ink-muted"
                style={{ left: `${(x(active) / W) * 100}%`, top: `${(y(Number(activePoint.averageUnitPrice)) / H) * 100}%` }}
              />
            )}
          </>
        )}
      </div>

      <div aria-hidden="true" className="type-num-sm relative h-5 text-ink-muted">
        {labels.map((i) => {
          const align = points.length === 1 ? "-translate-x-1/2" : i === 0 ? "" : i === points.length - 1 ? "-translate-x-full" : "-translate-x-1/2";
          return (
            <span key={i} className={`absolute top-0 whitespace-nowrap ${align}`} style={{ left: `${(x(i) / W) * 100}%` }}>
              {formatAxisDate(points[i].date, locale)}
            </span>
          );
        })}
      </div>

      <figcaption id={summaryId} className="sr-only">
        Start <Num value={toNum(s.startPrice)} kind="price" locale={locale} />, end <Num value={toNum(s.endPrice)} kind="price" locale={locale} />,
        change <Num value={toNum(s.change)} kind="price" change locale={locale} />, high <Num value={toNum(s.maxPrice)} kind="price" locale={locale} />,
        low <Num value={toNum(s.minPrice)} kind="price" locale={locale} />
      </figcaption>
    </figure>
  );
}
