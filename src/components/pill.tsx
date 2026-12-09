type Tone = "accent" | "agent" | "up" | "down";

const tones: Record<Tone, string> = {
  accent: "bg-accent-wash text-accent-ink",
  agent:  "bg-agent-wash text-agent",
  up:     "bg-up-wash text-up",
  down:   "bg-down-wash text-down",
};

export function Pill({ tone, small, children }: { tone: Tone; small?: boolean; children: React.ReactNode }) {
  return (
    <span
      className={`type-pill inline-flex items-center gap-1.5 rounded-full whitespace-nowrap ${
        small ? "h-5 px-2 text-[11px]" : "h-6 px-2.5"
      } ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
