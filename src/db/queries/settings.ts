// The queries of the table user_settings, and the check for an operation of the user. Each takes the user id.
import { eq, isNull } from "drizzle-orm";
import type { Db } from "../client";
import { operation, userSettings } from "../schema";

// The stored preferences of a user. A user has no row until the first write (R12).
export type SettingsRow = { baseCurrency: string | null; timeZone: string | null; locale: string };

export type SettingsPatch = Partial<{ baseCurrency: string; timeZone: string; locale: string }>;

// The row of the user, or null if the user has none.
export async function getSettingsRow(db: Db, userId: string): Promise<SettingsRow | null> {
  const rows = await db
    .select({ baseCurrency: userSettings.baseCurrency, timeZone: userSettings.timeZone, locale: userSettings.locale })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);
  return rows[0] ?? null;
}

// True if the user has an operation, void or not. Such a user cannot change the base currency.
export async function hasOperation(db: Db, userId: string): Promise<boolean> {
  const rows = await db.select({ id: operation.id }).from(operation).where(eq(operation.userId, userId)).limit(1);
  return rows.length > 0;
}

// Writes the given fields. It creates the row if it is absent; a field that is absent keeps its value.
export async function upsertSettings(db: Db, userId: string, patch: SettingsPatch): Promise<void> {
  if (Object.keys(patch).length === 0) return;
  await db
    .insert(userSettings)
    .values({ ...patch, userId })
    .onConflictDoUpdate({ target: userSettings.userId, set: patch });
}

// Sets the time zone only if the user has none, in one statement.
export async function setTimeZoneIfNull(db: Db, userId: string, timeZone: string): Promise<void> {
  await db
    .insert(userSettings)
    .values({ userId, timeZone })
    .onConflictDoUpdate({ target: userSettings.userId, set: { timeZone }, setWhere: isNull(userSettings.timeZone) });
}

// Sets the base currency only if the user has none, in one statement. It creates the row if it is
// absent (R12). The write path of the operations calls it inside its transaction.
export async function setBaseCurrencyIfNull(db: Db, userId: string, baseCurrency: string): Promise<void> {
  await db
    .insert(userSettings)
    .values({ userId, baseCurrency })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { baseCurrency },
      setWhere: isNull(userSettings.baseCurrency),
    });
}
