import type { Display } from "./display";

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

function parts(at: string, display: Display): Record<string, string> {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: display.timeZone ?? "UTC", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  return Object.fromEntries(fmt.formatToParts(new Date(at)).map((p) => [p.type, p.value]));
}

// `2026-12-08 14:02` in the time zone of the user (section 5.6).
export function fullTime(at: string, display: Display): string {
  const p = parts(at, display);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

// `now`, `2m`, `3h`, `2d`, then `Nov 28`, with the year only if it is not this year.
export function relTime(at: string, display: Display): string {
  const age = Date.parse(display.now) - Date.parse(at);
  if (age < MINUTE) return "now";
  if (age < HOUR) return `${Math.floor(age / MINUTE)}m`;
  if (age < DAY) return `${Math.floor(age / HOUR)}h`;
  if (age < 7 * DAY) return `${Math.floor(age / DAY)}d`;
  const timeZone = display.timeZone ?? "UTC";
  const sameYear = parts(at, display).year === parts(display.now, display).year;
  return new Intl.DateTimeFormat(display.locale, { timeZone, month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) })
    .format(new Date(at));
}

export function RelTime({ at, display, full = false }: { at: string; display: Display; full?: boolean }) {
  const long = fullTime(at, display);
  return <time dateTime={at} title={long}>{full ? long : relTime(at, display)}</time>;
}
