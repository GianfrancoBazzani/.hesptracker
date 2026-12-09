import { CoreError } from "./errors";

// The callsign is the author label of an agent: 3 or 4 uppercase letters, unique for a user
// (spec 7.2). SYNC is the fixed label of the sync, thus no agent has it.
export const RESERVED_CALLSIGN = "SYNC";
// YOU is the label of the human in the dashboard (● You): an agent with it looks like the human.
const NOT_FOR_AGENTS = new Set([RESERVED_CALLSIGN, "YOU"]);

const CALLSIGN_PATTERN = /^[A-Z]{3,4}$/;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
// The base of a client name with fewer than 3 letters.
const FALLBACK_BASE = "AGT";

export function isValidCallsign(value: unknown): value is string {
  return typeof value === "string" && CALLSIGN_PATTERN.test(value) && !NOT_FOR_AGENTS.has(value);
}

// Keeps only the letters A to Z of the name, in uppercase (fewer than 3: AGT). The candidates are the
// first 3 letters, then the first 4 letters, then the first 3 letters with each letter A to Z after
// them. The first candidate that is not taken and is not SYNC or YOU is the callsign. If all are taken, the
// first free value of the sequence AAAA, AAAB, … ZZZZ is the callsign (ruling R17).
export function makeCallsign(clientName: string | null, taken: Set<string>): string {
  const letters = (clientName ?? "").replace(/[^A-Za-z]/g, "").toUpperCase();
  const base = letters.length >= 3 ? letters : FALLBACK_BASE;
  const three = base.slice(0, 3);
  const candidates = [three, ...(base.length >= 4 ? [base.slice(0, 4)] : []), ...[...ALPHABET].map((l) => three + l)];
  for (const candidate of candidates) if (isFree(candidate, taken)) return candidate;
  for (const candidate of fourLetterSequence()) if (isFree(candidate, taken)) return candidate;
  throw new CoreError("INTERNAL", "Every callsign is taken. Remove an agent or change a callsign on the Agents page.");
}

function isFree(candidate: string, taken: Set<string>): boolean {
  return !NOT_FOR_AGENTS.has(candidate) && !taken.has(candidate);
}

// AAAA, AAAB, …, AAAZ, AABA, …, ZZZZ.
function* fourLetterSequence(): Generator<string> {
  for (const a of ALPHABET) for (const b of ALPHABET) for (const c of ALPHABET) for (const d of ALPHABET) yield a + b + c + d;
}
