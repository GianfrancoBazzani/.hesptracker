// One page of a list in the sequence of a time: the limit of a page, and the cursor of the next page.
import { CoreError } from "./errors";
import { PAGE_SIZE_DEFAULT, PAGE_SIZE_MAX } from "./limits";

// The position after which the next page starts: the time and the SQLite rowid of the last row.
export type PagePosition = { time: string; rowid: number };

// The limit of a page: PAGE_SIZE_DEFAULT if it is absent, else a whole number from 1 to PAGE_SIZE_MAX.
export function pageLimit(limit: number | undefined): number {
  const value = limit ?? PAGE_SIZE_DEFAULT;
  if (!Number.isInteger(value) || value < 1 || value > PAGE_SIZE_MAX)
    throw new CoreError("INVALID_FIELD", `The limit must be a whole number from 1 to ${PAGE_SIZE_MAX}.`);
  return value;
}

// The cursor is opaque to the caller.
export function encodeCursor(position: PagePosition): string {
  return Buffer.from(JSON.stringify([position.time, position.rowid])).toString("base64url");
}

export function decodeCursor(cursor: string): PagePosition {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    value = null;
  }
  if (Array.isArray(value) && value.length === 2 && typeof value[0] === "string" && Number.isSafeInteger(value[1]))
    return { time: value[0], rowid: value[1] };
  throw new CoreError("INVALID_FIELD", "The cursor is not valid. Give the nextCursor of the previous page, or no cursor.");
}
