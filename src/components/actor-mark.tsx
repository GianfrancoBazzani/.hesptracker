// The author of a change (STYLE.md 12.1): `● You` in ink, `◆ CALLSIGN` or `◆ SYNC` in agent.
export function ActorMark({ actor, callsign }: { actor: "HUMAN" | "AGENT" | "SYNC"; callsign?: string | null }) {
  if (actor === "HUMAN") {
    return <span className="inline-flex items-center gap-2 text-ink"><span aria-hidden="true">●</span>You</span>;
  }
  return (
    <span className="type-num-strong inline-flex items-center gap-2 text-agent">
      <span aria-hidden="true">◆</span>{actor === "SYNC" ? "SYNC" : callsign}
    </span>
  );
}
