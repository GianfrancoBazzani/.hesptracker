import { beforeEach, describe, expect, it } from "vitest";
import type { Actor, AgentActor } from "@/core";
import { createAccount, getSettings, initTimeZone, listAccounts, listActivity, updateSettings } from "@/core";
import { setBaseCurrencyIfNull } from "@/db/queries/settings";
import { rawQuery } from "@/db/raw";
import { makeAccount, makeAgent, makeTestDeps, makeUser, type TestDeps } from "../helpers";

// The rules of this file: each change adds one item, and a preference adds none.
describe("settings, platforms, and accounts", () => {
  let deps: TestDeps;
  let human: Actor;
  let agent: AgentActor;
  // A user as Better Auth makes it: no row of settings until the first write (R12).
  let fresh: { userId: string; human: Actor };

  beforeEach(async () => {
    deps = await makeTestDeps();
    const user = await makeUser(deps);
    human = user.human;
    agent = await makeAgent(deps, user.userId);
    fresh = await makeUser(deps);
    await rawQuery(deps.db, "DELETE FROM user_settings WHERE user_id = ?", [fresh.userId]);
  });

  it("creates accounts with one item each, and changes the preferences with no item", async () => {
    const acc = await createAccount(deps, agent, { platformName: "Kraken", name: "Main" });
    expect(acc.platform.slug).toBe("kraken"); // the seeded platform, found without regard to case
    const other = await createAccount(deps, agent, { platformName: "Trade Republic", name: "Stocks" });
    expect(other.platform.slug).toBe("trade-republic"); // a new platform is created on demand
    expect(await listAccounts(deps, human)).toEqual([acc, other]);
    expect(await listAccounts(deps, fresh.human)).toEqual([]);

    const created = (await listActivity(deps, human, {})).items;
    expect(created.map((i) => i.type)).toEqual(["ACCOUNT_CREATED", "ACCOUNT_CREATED"]);
    expect(created[1]).toMatchObject({ actor: "AGENT", data: { accountName: "Main", platformName: "Kraken" } });

    expect(await getSettings(deps, human)).toEqual({
      baseCurrency: null,
      baseCurrencyLocked: false,
      timeZone: null,
      locale: "en-US",
    });
    expect((await updateSettings(deps, human, { baseCurrency: "eur", timeZone: "Europe/Madrid" })).baseCurrency).toBe("EUR");
    expect((await updateSettings(deps, human, { baseCurrency: "usdt" })).baseCurrency).toBe("USDT");
    for (const bad of ["EU", "EUROSS", "E1R"])
      await expect(updateSettings(deps, human, { baseCurrency: bad })).rejects.toMatchObject({ code: "INVALID_FIELD" });
    await expect(updateSettings(deps, human, { timeZone: "Mars/Olympus" })).rejects.toMatchObject({ code: "INVALID_FIELD" });
    await expect(updateSettings(deps, agent, { locale: "es-ES" })).rejects.toMatchObject({ code: "NOT_ALLOWED" });

    await initTimeZone(deps, human, "America/Lima"); // the time zone is already set: no change
    expect((await getSettings(deps, human)).timeZone).toBe("Europe/Madrid");
    await initTimeZone(deps, fresh.human, "America/Lima");
    expect((await getSettings(deps, fresh.human)).timeZone).toBe("America/Lima");
    expect((await listActivity(deps, human, {})).items).toHaveLength(2); // a preference adds no item
  });

  // An agent can repeat create_account after a network error. No function deletes an account, thus a
  // second account with the same platform and the same name would stay for ever.
  it("gives the existing account for the same platform and name, with no second account and no second item", async () => {
    const first = await createAccount(deps, agent, { platformName: "Kraken", name: "Main" });
    const again = await createAccount(deps, agent, { platformName: " kraken ", name: " Main " });
    expect(again).toEqual(first);
    expect(await listAccounts(deps, human)).toEqual([first]);
    expect((await listActivity(deps, human, {})).items.map((i) => i.type)).toEqual(["ACCOUNT_CREATED"]);

    // A different name, the same name on a different platform, and the same name of a different user are new accounts.
    const second = await createAccount(deps, agent, { platformName: "Kraken", name: "Savings" });
    const elsewhere = await createAccount(deps, agent, { platformName: "Trade Republic", name: "Main" });
    const theirs = await createAccount(deps, fresh.human, { platformName: "Kraken", name: "Main" });
    expect(new Set([first.id, second.id, elsewhere.id, theirs.id]).size).toBe(4);
  });

  it("gives the defaults for a user with no row of settings, and writes the first row", async () => {
    expect(await getSettings(deps, fresh.human)).toEqual({
      baseCurrency: null,
      baseCurrencyLocked: false,
      timeZone: null,
      locale: "en-US",
    });
    expect(await updateSettings(deps, fresh.human, { locale: "es-ES" })).toEqual({
      baseCurrency: null,
      baseCurrencyLocked: false,
      timeZone: null,
      locale: "es-ES",
    });
    await expect(initTimeZone(deps, fresh.human, "Mars/Olympus")).rejects.toMatchObject({ code: "INVALID_FIELD" });
    await expect(initTimeZone(deps, agent, "America/Lima")).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    expect((await getSettings(deps, fresh.human)).timeZone).toBeNull();
  });

  // Task 10 writes the operations. Here one row is written directly, then voided: a void does not
  // unlock the base currency, or a user could mix amounts of two currencies with no visible error.
  it("locks the base currency after the first operation, also when every operation is voided", async () => {
    await updateSettings(deps, human, { baseCurrency: "EUR" });
    const acc = await makeAccount(deps, human);
    const assetId = "test-asset-btc";
    await rawQuery(deps.db, "INSERT INTO asset (id, source, symbol, name, asset_class) VALUES (?, 'KRAKEN', 'BTC', 'Bitcoin', 'CRYPTO')", [
      assetId,
    ]);
    const at = deps.now().toISOString();
    await rawQuery(
      deps.db,
      `INSERT INTO operation (id, user_id, account_id, asset_id, type, quantity, unit_price, fee, currency, executed_at, origin, voided_at, created_at)
       VALUES (?, ?, ?, ?, 'BUY', '1', '100', '0', 'EUR', ?, 'MANUAL', ?, ?)`,
      ["test-op-1", human.userId, acc.id, assetId, at, at, at],
    );
    expect((await rawQuery(deps.db, "SELECT COUNT(*) AS n FROM operation WHERE voided_at IS NULL"))[0].n).toBe(0);

    expect(await getSettings(deps, human)).toMatchObject({ baseCurrency: "EUR", baseCurrencyLocked: true });
    await expect(updateSettings(deps, human, { baseCurrency: "USD" })).rejects.toMatchObject({ code: "BASE_CURRENCY_LOCKED" });
    // the same value, in any case, is not a change
    expect(await updateSettings(deps, human, { baseCurrency: "eur" })).toMatchObject({ baseCurrency: "EUR", baseCurrencyLocked: true });
    // the lock is of this user only
    expect((await getSettings(deps, fresh.human)).baseCurrencyLocked).toBe(false);
  });

  // The write path (Task 10, and the sync of plan 3) sets the base currency with this query. A real
  // user has no row of settings (R12): an UPDATE alone would change nothing for that user.
  it("sets the base currency only if it is empty, also for a user with no row of settings", async () => {
    await setBaseCurrencyIfNull(deps.db, fresh.userId, "EUR");
    expect((await getSettings(deps, fresh.human)).baseCurrency).toBe("EUR");
    await setBaseCurrencyIfNull(deps.db, fresh.userId, "USD"); // already set: no change
    expect((await getSettings(deps, fresh.human)).baseCurrency).toBe("EUR");

    await updateSettings(deps, human, { timeZone: "Europe/Madrid" });
    await setBaseCurrencyIfNull(deps.db, human.userId, "USDT"); // a row with no base currency: the other fields stay
    expect(await getSettings(deps, human)).toMatchObject({ baseCurrency: "USDT", timeZone: "Europe/Madrid" });
  });

  it("finds a platform by its slug, and refuses a blank name", async () => {
    const first = await makeAccount(deps, human); // "Main" on Kraken
    const second = await createAccount(deps, human, { platformName: " KRAKEN ", name: "Savings" });
    expect(second.platform).toEqual(first.platform); // the same platform, with its stored name
    expect((await listActivity(deps, human, {})).items[0]).toMatchObject({
      actor: "HUMAN",
      data: { accountName: "Savings", platformName: "Kraken" },
    });
    expect((await rawQuery(deps.db, "SELECT slug FROM platform")).map((row) => row.slug)).toEqual(["kraken"]);

    for (const input of [
      { platformName: "Kraken", name: " " },
      { platformName: "", name: "Main" },
      { platformName: "--", name: "Main" }, // no letter or digit: no slug
    ])
      await expect(createAccount(deps, human, input)).rejects.toMatchObject({ code: "INVALID_FIELD" });
    expect(await listAccounts(deps, human)).toHaveLength(2); // a refused call writes nothing
    expect((await listActivity(deps, human, {})).items).toHaveLength(2);
  });
});
