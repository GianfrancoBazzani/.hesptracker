"use client";
import { Num, toNum } from "./num";

// Donut (STYLE.md 14.3). The exception of the chart line (STYLE.md 14.1): the ring changes each weight to a
// number for the length of its arc. No number of this geometry shows as text: the center and the list show
// the weights and the values of the core.
const SIZE = 176;              // the width of the ring, in px
const THICKNESS = 22;          // the width of its stroke, in px
const ACTIVE_THICKNESS = 28;   // the width of the stroke of the active slice, in px
const RADIUS = (SIZE - ACTIVE_THICKNESS) / 2;     // the active slice stays in the box of the ring
const GAP = (2 / (2 * Math.PI * RADIUS)) * 100;   // 2px between two slices, as a part of the circle (its length is 100)

// The categorical scale of the slices (STYLE.md 3.7). Row 9 and the rows after it use slice-8.
const STROKES = [
  "stroke-slice-1", "stroke-slice-2", "stroke-slice-3", "stroke-slice-4",
  "stroke-slice-5", "stroke-slice-6", "stroke-slice-7", "stroke-slice-8",
];
const FILLS = [
  "bg-slice-1", "bg-slice-2", "bg-slice-3", "bg-slice-4",
  "bg-slice-5", "bg-slice-6", "bg-slice-7", "bg-slice-8",
];

export const MAX_SLICES = STROKES.length;

export type DonutSlice = {
  key: string;
  label: string;
  weight: string | null;
  value: string | null;
  mono?: boolean;          // the label is a ticker symbol
  selectable?: boolean;    // a click on the slice calls onSelect
};

// A weight that is absent or 0 has no slice.
const drawn = (weight: string | null) => weight !== null && Number(weight) > 0;

// The fill of slice `index`, for the weight bar of a row and for a segment of the ribbon.
export function sliceFill(index: number): string {
  return FILLS[Math.min(index, FILLS.length - 1)];
}

// The class of the dot of row `index`: the fill of its slice. A row with no slice keeps the space of the dot.
export function dotClass(index: number, weight: string | null): string {
  return drawn(weight) ? sliceFill(index) : "invisible";
}

// One ring with a maximum of eight slices, from the top, clockwise. `active` is the key of the slice that
// the pointer or the focus is on, in the ring or in the list: that slice is thicker, and the center shows
// its label, its weight, and its value. With no active slice, the center shows `rest`.
export function Donut({ label, slices, active = null, onActive, onSelect, rest, locale = "en-US" }: {
  label: string;                                    // the accessible name of the ring
  slices: DonutSlice[];
  active?: string | null;
  onActive?: (key: string | null) => void;
  onSelect?: (key: string) => void;
  rest?: { count: number; caption: string };
  locale?: string;
}) {
  const shown = slices.slice(0, MAX_SLICES);
  const parts = shown.map((s) => (drawn(s.weight) ? Number(s.weight) : 0));
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((sum, w) => sum + w, 0));
  const count = parts.filter((w) => w > 0).length;
  const activeSlice = shown.find((s) => s.key === active && drawn(s.weight)) ?? null;
  const ring = { cx: SIZE / 2, cy: SIZE / 2, r: RADIUS, fill: "none" };

  return (
    <div className="relative size-44 shrink-0 select-none">
      <svg role="img" aria-label={label} viewBox={`0 0 ${SIZE} ${SIZE}`} className="size-44 -rotate-90" onPointerLeave={() => onActive?.(null)}>
        {count === 0 && <circle {...ring} strokeWidth={THICKNESS} className="stroke-bg-subtle" />}
        {shown.map((slice, i) => {
          if (parts[i] === 0) return null;
          // One slice is the full ring. A slice is never shorter than a line that the eye can see.
          const length = count === 1 ? 100 : Math.max(parts[i] - GAP, 0.25);
          const select = slice.selectable && onSelect ? () => onSelect(slice.key) : undefined;
          return (
            <circle
              key={slice.key}
              data-slice={i}
              {...ring}
              strokeWidth={slice === activeSlice ? ACTIVE_THICKNESS : THICKNESS}
              pathLength={100}
              strokeDasharray={`${length} ${100 - length}`}
              strokeDashoffset={-starts[i]}
              pointerEvents="stroke"
              onPointerEnter={() => onActive?.(slice.key)}
              onClick={select}
              className={`${STROKES[i]} ${select ? "cursor-pointer" : ""}`}
            />
          );
        })}
      </svg>
      {/* The center is for the eye only: each row of the list gives the same text. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
        {activeSlice ? (
          <>
            <span className={`${activeSlice.mono ? "type-num-strong" : "type-button"} max-w-full truncate text-ink`}>{activeSlice.label}</span>
            <Num value={toNum(activeSlice.weight)} kind="weight" locale={locale} className="type-num-lg text-ink" />
            <Num value={toNum(activeSlice.value)} kind="money" locale={locale} className="type-num-sm text-ink-muted" />
          </>
        ) : rest ? (
          <>
            <span className="type-num-lg text-ink">{rest.count}</span>
            <span className="type-caption text-ink-muted">{rest.caption}</span>
          </>
        ) : null}
      </div>
    </div>
  );
}
