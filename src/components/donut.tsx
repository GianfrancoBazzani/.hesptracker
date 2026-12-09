// Donut (STYLE.md 14.3). The exception of the chart line (STYLE.md 14.1): the ring changes each weight to a
// number for the length of its arc. No number of this geometry shows as text; the list next to the donut
// shows the weights, which come from the core.
const SIZE = 160;      // the width of the ring, in px
const THICKNESS = 24;  // the width of its stroke, in px
const RADIUS = (SIZE - THICKNESS) / 2;
const GAP = (2 / (2 * Math.PI * RADIUS)) * 100;   // 2px between two slices, as a part of the circle (its length is 100)

// The tints of the slices and of the dots of their rows, the darkest first (STYLE.md 14.3). Row 9 and the
// rows after it use the last tint.
const STROKES = ["stroke-ink", "stroke-ink/85", "stroke-ink/72", "stroke-ink/60", "stroke-ink/50", "stroke-ink/42", "stroke-ink/35", "stroke-ink/28"];
const DOTS = ["bg-ink", "bg-ink/85", "bg-ink/72", "bg-ink/60", "bg-ink/50", "bg-ink/42", "bg-ink/35", "bg-ink/28"];

export const MAX_SLICES = STROKES.length;

// A weight that is absent or 0 has no slice.
const drawn = (weight: string | null) => weight !== null && Number(weight) > 0;

// The class of the dot of row `index`: the tint of its slice. A row with no slice keeps the space of the dot.
export function dotClass(index: number, weight: string | null): string {
  return drawn(weight) ? DOTS[Math.min(index, DOTS.length - 1)] : "invisible";
}

// One ring with a maximum of eight slices, from the top, clockwise. `weights` are the percents of the rows of
// the list, in the sequence of the list. With no slice, the ring is empty.
export function Donut({ label, weights }: { label: string; weights: (string | null)[] }) {
  const parts = weights.slice(0, MAX_SLICES).map((w) => (drawn(w) ? Number(w) : 0));
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((sum, w) => sum + w, 0));
  const slices = parts.filter((w) => w > 0).length;
  const ring = { cx: SIZE / 2, cy: SIZE / 2, r: RADIUS, fill: "none", strokeWidth: THICKNESS };
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${SIZE} ${SIZE}`} className="size-40 shrink-0 -rotate-90">
      {slices === 0 && <circle {...ring} className="stroke-bg-subtle" />}
      {parts.map((w, i) => {
        if (w === 0) return null;
        // One slice is the full ring. A slice is never shorter than a line that the eye can see.
        const length = slices === 1 ? 100 : Math.max(w - GAP, 0.25);
        return (
          <circle key={i} data-slice {...ring} pathLength={100}
            strokeDasharray={`${length} ${100 - length}`} strokeDashoffset={-starts[i]} className={STROKES[i]} />
        );
      })}
    </svg>
  );
}
