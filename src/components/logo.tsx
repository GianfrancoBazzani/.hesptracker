import { useId } from "react";

// Brand wordmark SVG: gold leading dot, tracked monospace HESPTRACKER, and fading gold underline.
// Uses CSS custom properties from globals.css so it adapts to dark and light themes with no raw colors.
export function Logo({ className = "block h-6 w-auto" }: { className?: string }) {
  const id = useId();
  const gradId = `logo-rule-${id}`;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 164 24"
      role="img"
      aria-label=".hespTracker"
      className={className}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.9" />
          <stop offset="40%" stopColor="var(--accent)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--line-strong)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx="3.5" cy="14" r="2.2" fill="var(--accent)" />
      <text
        x="11"
        y="16"
        fill="var(--ink)"
        fontFamily="var(--font-mono)"
        fontSize="15.5"
        fontWeight="500"
        letterSpacing="2.4"
      >
        HESPTRACKER
      </text>
      <rect x="1" y="21.5" width="162" height="1.2" fill={`url(#${gradId})`} />
    </svg>
  );
}
