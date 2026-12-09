"use client";
import { Num, toNum } from "./num";

// Donut (STYLE.md 14.3). The exception of the chart line (STYLE.md 14.1): the ring changes each weight to a
// number for the length of its arc. No number of this geometry shows as text; the center readout and the list
// show the weights and values from the core.
const SIZE = 176;              // the width of the ring, in px
const THICKNESS = 22;          // the resting width of its stroke, in px
const HOVER_THICKNESS = 26;    // the active slice stroke width, in px
const RADIUS = (SIZE - HOVER_THICKNESS) / 2;
const GAP = (2 / (2 * Math.PI * RADIUS)) * 100;   // 2px between two slices, as a part of the circle (its length is 100)

// Warm gold-to-stone categorical scale (STYLE.md 3.7). Row 9 and rows after it use slice-8.
const STROKES = [
  "stroke-slice-1",
  "stroke-slice-2",
  "stroke-slice-3",
  "stroke-slice-4",
  "stroke-slice-5",
  "stroke-slice-6",
  "stroke-slice-7",
  "stroke-slice-8",
];
const DOTS = [
  "bg-slice-1",
  "bg-slice-2",
  "bg-slice-3",
  "bg-slice-4",
  "bg-slice-5",
  "bg-slice-6",
  "bg-slice-7",
  "bg-slice-8",
];

export const MAX_SLICES = STROKES.length;

export type DonutSlice = {
  key: string;
  label: string;
  weight: string | null;
  value: string | null;
  interactive?: boolean;
};

// A weight that is absent or 0 has no slice.
const drawn = (weight: string | null) => weight !== null && Number(weight) > 0;

// The class of the dot of row `index`: its slice token. A row with no slice keeps the space of the dot.
export function dotClass(index: number, weight: string | null): string {
  return drawn(weight) ? DOTS[Math.min(index, DOTS.length - 1)] : "invisible";
}

// The fill class of an inline weight bar or composition ribbon segment.
export function sliceBarClass(index: number): string {
  return DOTS[Math.min(index, DOTS.length - 1)];
}

// One interactive ring with a maximum of eight slices, from the top, clockwise. Supports bidirectional
// hover/focus with the allocation list and a dynamic center readout showing the active slice.
export function Donut({
  label,
  slices: items,
  weights,
  activeIndex = null,
  onHover,
  onSelect,
  centerCount,
  centerCaption,
  locale = "en-US",
}: {
  label: string;
  slices?: DonutSlice[];
  weights?: (string | null)[];
  activeIndex?: number | null;
  onHover?: (index: number | null) => void;
  onSelect?: (index: number) => void;
  centerCount?: number;
  centerCaption?: string;
  locale?: string;
}) {
  const rawWeights = items ? items.map((s) => s.weight) : (weights ?? []);
  const parts = rawWeights.slice(0, MAX_SLICES).map((w) => (drawn(w) ? Number(w) : 0));
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((sum, w) => sum + w, 0));
  const sliceCount = parts.filter((w) => w > 0).length;
  const activeItem = activeIndex !== null && items && items[activeIndex] && drawn(items[activeIndex].weight) ? items[activeIndex] : null;
  const hasActive = activeIndex !== null && parts[activeIndex] !== undefined && parts[activeIndex] > 0;
  const baseRing = { cx: SIZE / 2, cy: SIZE / 2, r: RADIUS, fill: "none" };

  return (
    <div className="relative size-44 shrink-0 select-none">
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="size-44 -rotate-90"
        onPointerLeave={() => onHover?.(null)}
      >
        {sliceCount === 0 && <circle {...baseRing} strokeWidth={THICKNESS} className="stroke-bg-subtle" />}
        {parts.map((w, i) => {
          if (w === 0) return null;
          // One slice is the full ring. A slice is never shorter than a line that the eye can see.
          const length = sliceCount === 1 ? 100 : Math.max(w - GAP, 0.25);
          const isActive = hasActive && activeIndex === i;
          const isDimmed = hasActive && activeIndex !== i;
          const item = items?.[i];
          const clickable = Boolean(item?.interactive && onSelect);
          return (
            <circle
              key={item?.key ?? i}
              data-slice={i}
              {...baseRing}
              strokeWidth={isActive ? HOVER_THICKNESS : THICKNESS}
              pathLength={100}
              strokeDasharray={`${length} ${100 - length}`}
              strokeDashoffset={-starts[i]}
              style={{ pointerEvents: "stroke" }}
              onPointerEnter={() => onHover?.(i)}
              onClick={clickable ? () => onSelect?.(i) : undefined}
              className={`${STROKES[i]} transition-[opacity,stroke-width] duration-100 ${isDimmed ? "opacity-30" : "opacity-100"} ${clickable ? "cursor-pointer" : ""}`}
            />
          );
        })}
      </svg>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
        {activeItem ? (
          <>
            <span className="type-button max-w-full truncate text-ink">{activeItem.label}</span>
            <span className="type-num-lg text-accent-ink">
              <Num value={toNum(activeItem.weight)} kind="weight" locale={locale} />
            </span>
            {activeItem.value !== null && (
              <span className="type-num-sm text-ink-muted">
                <Num value={toNum(activeItem.value)} kind="money" compact locale={locale} />
              </span>
            )}
          </>
        ) : centerCount !== undefined ? (
          <>
            <span className="type-num-lg text-ink">{centerCount}</span>
            {centerCaption && <span className="type-caption text-ink-muted">{centerCaption}</span>}
          </>
        ) : null}
      </div>
    </div>
  );
}
