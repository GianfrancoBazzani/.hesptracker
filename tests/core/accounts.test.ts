import { beforeEach, describe, expect, it } from "vitest";
import type { Actor, AgentActor } from "@/core";
import { createAccount, getSettings, initTimeZone, listAccounts, listActivity, updateSettings } from "@/core";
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
