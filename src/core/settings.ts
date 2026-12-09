import { inTransaction, type Db } from "@/db/client";
import { hasOperation } from "@/db/queries/operation";
import { getSettingsRow, setTimeZoneIfNull, upsertSettings, type SettingsPatch } from "@/db/queries/settings";
import { requireHuman, type Actor } from "./actor";
import type { Deps } from "./deps";
import { CoreError } from "./errors";

// The preferences of a user (spec 6.4, 6.5). A change of a preference adds no activity item.
export type Settings = { baseCurrency: string | null; baseCurrencyLocked: boolean; timeZone: string | null; locale: string };

// The values of a user with no row of settings (R12).
const DEFAULT_LOCALE = "en-US";

// A currency code: 3 to 5 letters, stored in uppercase (EUR, USDT).
const CURRENCY_TEXT = /^[A-Za-z]{3,5}$/;

// Any actor reads the settings of its user.
export async function getSettings(deps: Deps, actor: Actor): Promise<Settings> {
  return readSettings(deps.db, actor.userId);
}

// Only the human changes a preference. The base currency is locked while the user has an operation,
// void or not: then only the same value is accepted.
export async function updateSettings(
  deps: Deps,
  actor: Actor,
  patch: Partial<{ baseCurrency: string; timeZone: string; locale: string }>,
): Promise<Settings> {
  requireHuman(actor);
  const values: SettingsPatch = {};
  if (patch.baseCurrency !== undefined) values.baseCurrency = toCurrency(patch.baseCurrency);
  if (patch.timeZone !== undefined) values.timeZone = toTimeZone(patch.timeZone);
  if (patch.locale !== undefined) values.locale = toLocale(patch.locale);
  return inTransaction(deps.db, async (tx) => {
    const current = await readSettings(tx, actor.userId);
    if (values.baseCurrency !== undefined && values.baseCurrency !== current.baseCurrency && current.baseCurrencyLocked)
      throw new CoreError(
        "BASE_CURRENCY_LOCKED",
        `The base currency is ${current.baseCurrency ?? "not set"}. It cannot change after the first operation, also a voided one. Keep the base currency.`,
      );
    await upsertSettings(tx, actor.userId, values);
    return readSettings(tx, actor.userId);
  });
}

// The browser gives the time zone at the first login. It is set only if the user has none.
export async function initTimeZone(deps: Deps, actor: Actor, timeZone: string): Promise<void> {
  requireHuman(actor);
  await setTimeZoneIfNull(deps.db, actor.userId, toTimeZone(timeZone));
}

async function readSettings(db: Db, userId: string): Promise<Settings> {
  const row = await getSettingsRow(db, userId);
  return {
    baseCurrency: row?.baseCurrency ?? null,
    baseCurrencyLocked: await hasOperation(db, userId),
    timeZone: row?.timeZone ?? null,
    locale: row?.locale ?? DEFAULT_LOCALE,
  };
}

function toCurrency(value: unknown): string {
  if (typeof value !== "string" || !CURRENCY_TEXT.test(value))
    throw new CoreError("INVALID_FIELD", "The base currency must be a code of 3 to 5 letters, for example EUR or USDT.");
  return value.toUpperCase();
}

// A time zone of the IANA database that Intl knows. A name that differs only in case gets the
// case of Intl; an alias keeps its name (Intl gives "Asia/Calcutta" for "Asia/Kolkata").
function toTimeZone(value: unknown): string {
  const message = "The time zone must be a name of the IANA database, for example Europe/Madrid.";
  if (typeof value !== "string") throw new CoreError("INVALID_FIELD", message);
  let resolved: string;
  try {
    resolved = new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    throw new CoreError("INVALID_FIELD", message);
  }
  return resolved.toLowerCase() === value.toLowerCase() ? resolved : value;
}

// A BCP 47 locale, in its canonical form ("en-us" becomes "en-US").
function toLocale(value: unknown): string {
  const message = "The locale must be a BCP 47 tag, for example en-US or es-ES.";
  if (typeof value !== "string") throw new CoreError("INVALID_FIELD", message);
  try {
    return Intl.getCanonicalLocales(value)[0];
  } catch {
    throw new CoreError("INVALID_FIELD", message);
  }
}
