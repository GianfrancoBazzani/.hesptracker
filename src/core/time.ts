// Times and days. Each time of the database is a UTC ISO text ("2026-12-08T14:02:00.000Z").
// A day is "YYYY-MM-DD": a price day is in UTC, a day of the user is in the time zone of the user.

// ISO 8601 with an offset: "Z" or "±HH:MM". The seconds and their fraction are optional.
const INSTANT_TEXT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(?:(Z)|([+-])(\d{2}):(\d{2}))$/;

const DAY_TEXT = /^(\d{4})-(\d{2})-(\d{2})$/;

function daysInMonth(year: number, month: number): number {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

// The UTC ISO text of a time that has an offset, or null: a text with no offset, a date that does
// not exist (2026-02-30), or a text that is not this form of ISO 8601. A fraction of more than
// 3 digits keeps its milliseconds.
export function parseInstant(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const match = INSTANT_TEXT.exec(text);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1, 6).map(Number);
  const second = Number(match[6] ?? "0");
  const millisecond = Number((match[7] ?? "").padEnd(3, "0").slice(0, 3));
  const offsetHours = Number(match[10] ?? "0");
  const offsetMinutes = Number(match[11] ?? "0");
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  if (hour > 23 || minute > 59 || second > 59 || offsetHours > 23 || offsetMinutes > 59) return null;

  // setUTCFullYear, because Date.UTC reads a year from 0 to 99 as 1900 to 1999.
  const local = new Date(0);
  local.setUTCFullYear(year, month - 1, day);
  local.setUTCHours(hour, minute, second, millisecond);
  const sign = match[9] === "-" ? -1 : 1;
  const offsetMs = match[8] ? 0 : sign * (offsetHours * 60 + offsetMinutes) * 60_000;
  return new Date(local.getTime() - offsetMs).toISOString();
}

// The UTC day of a time.
export function utcDay(utcIso: string): string {
  return new Date(utcIso).toISOString().slice(0, 10);
}

// The day of a time in a time zone of the IANA database. A null zone is UTC.
export function localDay(utcIso: string, timeZone: string | null): string {
  if (timeZone === null) return utcDay(utcIso);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(utcIso));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year").padStart(4, "0")}-${part("month")}-${part("day")}`;
}

// The day before a day.
export function dayBefore(day: string): string {
  return addDays(day, -1);
}

// The day after a day.
export function dayAfter(day: string): string {
  return addDays(day, 1);
}

// The day `days` days after a day; a negative number gives a day before it.
export function addDays(day: string, days: number): string {
  const match = DAY_TEXT.exec(day);
  if (!match) throw new Error(`Not a day (YYYY-MM-DD): ${day}`);
  const date = new Date(0);
  date.setUTCFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days);
  return date.toISOString().slice(0, 10);
}
