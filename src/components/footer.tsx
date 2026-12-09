import type { Display } from "./display";

export function Footer({ agents, display }: { agents: number; display: Display }) {
  const time = new Intl.DateTimeFormat(display.locale, {
    timeZone: display.timeZone ?? "UTC", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short",
  }).format(new Date(display.now));
  return (
    <footer className="type-caption flex justify-between border-t border-line pt-4 text-ink-muted max-sm:mb-14">
      <span>{agents} {agents === 1 ? "agent" : "agents"}</span>
      <time dateTime={display.now} className="type-num-sm">{time}</time>
    </footer>
  );
}
