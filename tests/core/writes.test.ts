import { beforeEach, describe, expect, it } from "vitest";
import { addOperations, getActivityItem, getSettings, updateSettings, voidOperation } from "@/core";
import type { Actor, AgentActor, Issue, OperationInput } from "@/core";
import { rawQuery } from "@/db/raw";
import { makeAccount, makeAgent, makeTestDeps, makeUser, op, seedPrice, type TestDeps } from "../helpers";

const eth = { source: "KRAKEN", symbol: "ETH" } as const;
const sol = { source: "KRAKEN", symbol: "SOL" } as const;

// The write path of spec 7.3: each error and warning, all or nothing, the repeated call, and the
// author. The clock is at 2026-12-08T10:00:00Z; the time zone of the user is Europe/Madrid.
// Each operation has a different quantity or day, so that the duplicate warning does not start by accident.
describe("the write path of the operations", () => {
  let deps: TestDeps;
  let userId: string;
  let human: Actor;
  let agent: AgentActor;
  let accountId: string;
  let requests = 0;

  beforeEach(async () => {
    deps = await makeTestDeps();
    ({ userId, human } = await makeUser(deps, { timeZone: "Europe/Madrid" }));
    agent = await makeAgent(deps, userId);
    accountId = (await makeAccount(deps, human)).id;
  });

  // A call of the agent with a new request id.
  function tryWrite(...operations: OperationInput[]) {
    return addOperations(deps, agent, { requestId: `req-${++requests}`, operations });
  }

  // A call that must write.
  async function write(...operations: OperationInput[]) {
    const result = await tryWrite(...operations);
    if (result.status !== "written") throw new Error(`The write gave ${JSON.stringify(result)}`);
    return result;
  }

  // The first issue of a call with one operation, or null if the call wrote it.
  async function issueOf(operation: OperationInput): Promise<Issue | null> {
    const result = await tryWrite(operation);
    if (result.status === "rejected") return result.errors[0];
    if (result.status === "warnings") return result.warnings[0];
    return null;
  }

  async function codeOf(operation: OperationInput) {
    return (await issueOf(operation))?.code ?? "WRITTEN";
  }

  async function countOperations(where: { quantity: string }): Promise<number> {
    const rows = await rawQuery(deps.db, "SELECT COUNT(*) AS n FROM operation WHERE user_id = ? AND quantity = ?", [
      userId,
      where.quantity,
    ]);
    return Number(rows[0].n);
  }

  async function countOperationsOfRequest(requestId: string): Promise<number> {
    const rows = await rawQuery(
      deps.db,
      "SELECT COUNT(*) AS n FROM operation o JOIN activity a ON a.id = o.activity_id WHERE o.user_id = ? AND a.request_id = ?",
      [userId, requestId],
    );
    return Number(rows[0].n);
  }

  function sellSol1At(day: string): OperationInput {
    return op({ accountId, asset: sol, type: "SELL", quantity: "1", executedAt: `${day}T10:00:00Z` });
  }

  function buySol1At(day: string): OperationInput {
    return op({ accountId, asset: sol, type: "BUY", quantity: "1", executedAt: `${day}T10:00:00Z` });
  }

  it("gives each error of the table of spec 7.3, with the next step in the message", async () => {
    expect(await codeOf(op({ accountId: "missing" }))).toBe("ACCOUNT_NOT_FOUND");
    expect(await codeOf(op({ accountId, asset: { source: "KRAKEN", symbol: "NOPE" } }))).toBe("UNKNOWN_SYMBOL");
    expect(await codeOf(op({ accountId, asset: { source: "MANUAL", symbol: "ACME" } }))).toBe("ASSET_DETAILS_REQUIRED");
    expect(
      (await tryWrite(op({ accountId, asset: { source: "MANUAL", symbol: "ACME", name: "Acme Inc", assetClass: "STOCK" } }))).status,
    ).toBe("written");
    expect((await tryWrite(op({ accountId, quantity: "2", asset: { source: "MANUAL", symbol: "ACME" } }))).status).toBe("written"); // the asset exists now
    expect(await codeOf(op({ accountId, executedAt: "2026-12-08T10:00:01Z" }))).toBe("DATE_IN_FUTURE");
    expect(
      await addOperations(deps, agent, {
        requestId: "big",
        operations: Array.from({ length: 101 }, (_, i) => op({ accountId, quantity: String(i + 1) })),
      }),
    ).toMatchObject({ status: "rejected", errors: [{ index: -1, code: "TOO_MANY_OPERATIONS" }] });
    expect(await codeOf(op({ accountId, asset: eth, type: "SELL" }))).toBe("SELL_EXCEEDS_HOLDING"); // nothing held

    // the messages tell the agent the next step
    expect((await issueOf(op({ accountId: "missing" })))!.message).toContain("Call get_context to get the accounts, or create_account.");
    expect((await issueOf(op({ accountId, asset: { source: "KRAKEN", symbol: "NOPE" } })))!.message).toContain(
      "Call search_assets to find the symbol.",
    );
    expect((await issueOf(op({ accountId, asset: eth, type: "SELL" })))!.message).toContain("Record the missing purchase first.");

    // R35: an asset of the catalogue in a currency that the provider does not quote
    deps.prices.current("DOT", "USD", "5");
    const usd = await makeUser(deps, { baseCurrency: "USD" });
    const usdAgent = await makeAgent(deps, usd.userId);
    const usdAccount = await makeAccount(deps, usd.human);
    expect(
      (await addOperations(deps, usdAgent, { requestId: "usd-dot", operations: [op({ accountId: usdAccount.id, asset: { source: "KRAKEN", symbol: "DOT" }, currency: "USD" })] })).status,
    ).toBe("written");
    expect(await issueOf(op({ accountId, quantity: "16", asset: { source: "KRAKEN", symbol: "DOT" } }))).toMatchObject({
      code: "UNKNOWN_SYMBOL",
      message: expect.stringContaining("DOT in EUR"),
    });

    // an account of a different user does not exist for this user
    const other = await makeUser(deps);
    const otherAccount = await makeAccount(deps, other.human);
    expect(await codeOf(op({ accountId: otherAccount.id, quantity: "13" }))).toBe("ACCOUNT_NOT_FOUND");
  });

  it("checks a sale against the held quantity at its execution time, without the flag", async () => {
    // the sale check does not use the flag: buy 1, sell 1, void the buy; the history is now incomplete
    const b1 = await write(op({ accountId, asset: eth, quantity: "1", executedAt: "2026-11-01T10:00:00Z" }));
    await write(op({ accountId, asset: eth, type: "SELL", quantity: "1", executedAt: "2026-11-02T10:00:00Z" }));
    await voidOperation(deps, agent, b1.operations[0].id);
    expect(await codeOf(op({ accountId, asset: eth, type: "SELL", quantity: "5", executedAt: "2026-11-03T10:00:00Z" }))).toBe(
      "SELL_EXCEEDS_HOLDING",
    );
    // a sale before its purchase in the list of one call is correct, because the check uses the execution times
    deps.prices.current("SOL", "EUR", "100");
    expect(
      (await addOperations(deps, agent, { requestId: "r5", operations: [sellSol1At("2026-11-05"), buySol1At("2026-11-04")] })).status,
    ).toBe("written");
    // a sale before the purchase in time is an error, also in one call
    expect(
      await addOperations(deps, agent, { requestId: "r6", operations: [buySol1At("2026-11-07"), sellSol1At("2026-11-06")] }),
    ).toMatchObject({ status: "rejected", errors: [{ index: 1, code: "SELL_EXCEEDS_HOLDING" }] });
  });

  // By hand: BUY 1 ETH on 11-01 and SELL 1 ETH on 11-20 are stored. A new SELL 1 on 11-10 has 1 ETH at
  // its own time, but then the stored sale of 11-20 has 0 ETH. This is the mistake of a wrong date, or
  // of a sale that the agent records twice (spec 6.6).
  it("refuses a backdated sale that leaves a later stored sale with less than its quantity", async () => {
    await write(op({ accountId, asset: eth, quantity: "1", executedAt: "2026-11-01T10:00:00Z" }));
    await write(op({ accountId, asset: eth, type: "SELL", quantity: "1", executedAt: "2026-11-20T10:00:00Z" }));
    const backdated = op({ accountId, asset: eth, type: "SELL", quantity: "1", executedAt: "2026-11-10T10:00:00Z" });
    expect(await tryWrite(backdated)).toMatchObject({ status: "rejected", errors: [{ index: 0, code: "SELL_EXCEEDS_HOLDING" }] });
    // With a purchase of 1 ETH on 11-05 in the same call, the two sales have their quantity.
    const withPurchase = await tryWrite(backdated, op({ accountId, asset: eth, quantity: "1", executedAt: "2026-11-05T10:00:00Z" }));
    expect(withPurchase.status).toBe("written");
  });

  // A request id is for one write. A new write with a used request id must not get the result of the
  // old write as its own: the agent then tells the user that the tracker recorded it.
  it("refuses a used request id with different operations, and gives the first result to the same operations", async () => {
    const first = await addOperations(deps, agent, { requestId: "same", operations: [op({ accountId, quantity: "21" })] });
    expect(first.status).toBe("written");
    const different = await addOperations(deps, agent, { requestId: "same", operations: [op({ accountId, asset: eth, quantity: "22" })] });
    expect(different).toMatchObject({ status: "rejected", errors: [{ index: -1, code: "REQUEST_ID_REUSED" }] });
    expect(await countOperations({ quantity: "22" })).toBe(0);
    const more = await addOperations(deps, agent, {
      requestId: "same",
      operations: [op({ accountId, quantity: "21" }), op({ accountId, asset: eth, quantity: "22" })],
    });
    expect(more).toMatchObject({ status: "rejected", errors: [{ index: -1, code: "REQUEST_ID_REUSED" }] });
    // The same operation with a different form of the amount and of the time is a repeat: 10:00Z is 11:00+01:00.
    const repeat = await addOperations(deps, agent, {
      requestId: "same",
      operations: [op({ accountId, quantity: "21.0", executedAt: "2026-12-01T11:00:00+01:00" })],
    });
    expect(repeat).toEqual(first);
    expect(await countOperationsOfRequest("same")).toBe(1);
  });

  it("rejects a retry that changes the account, asset source, or note", async () => {
    const otherAccount = await makeAccount(deps, human, "Other");
    const operation = op({ accountId, note: "Original note" });
    const requestId = "changed-details";
    const first = await addOperations(deps, agent, { requestId, operations: [operation] });
    expect(first.status).toBe("written");

    for (const change of [
      { accountId: otherAccount.id },
      { asset: { source: "MANUAL", symbol: operation.asset.symbol, name: "Bitcoin", assetClass: "CRYPTO" } as const },
      { note: "Changed note" },
    ]) {
      expect(await addOperations(deps, agent, { requestId, operations: [{ ...operation, ...change }] })).toMatchObject({
        status: "rejected",
        errors: [{ code: "REQUEST_ID_REUSED" }],
      });
    }

    expect(await addOperations(deps, agent, { requestId, operations: [operation] })).toEqual(first);
  });

  it("validates retries of older items using the original snapshot and the operation's stable fields", async () => {
    const otherAccount = await makeAccount(deps, human, "Other");
    const operation = op({ accountId, note: "Legacy note" });
    const requestId = "legacy-request";
    const first = await addOperations(deps, agent, { requestId, operations: [operation] });
    if (first.status !== "written") throw new Error("Expected the original write to succeed");

    await rawQuery(deps.db, "UPDATE activity SET data = json_remove(data, '$.requestFingerprint') WHERE id = ?", [first.activityId]);
    // The sync can update the price of an adopted operation after the original request.
    await rawQuery(deps.db, "UPDATE operation SET unit_price = '110' WHERE id = ?", [first.operations[0].id]);

    expect(await addOperations(deps, agent, { requestId, operations: [operation] })).toMatchObject({
      status: "written",
      activityId: first.activityId,
      operations: [{ accountId, unitPrice: "110" }],
    });
    expect(await addOperations(deps, agent, { requestId, operations: [{ ...operation, accountId: otherAccount.id }] }))
      .toMatchObject({ status: "rejected", errors: [{ code: "REQUEST_ID_REUSED" }] });
  });

  // The human sees in the item that the agent wrote in spite of a warning (spec 7.3, 7.5).
  it("records the warnings that a call accepted in its activity item", async () => {
    await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date: "2026-11-10", close: "50000" });
    const cheap = op({ accountId, unitPrice: "500", executedAt: "2026-11-10T10:00:00Z" });
    const accepted = await addOperations(deps, agent, { requestId: "w1", operations: [cheap], acceptWarnings: true });
    if (accepted.status !== "written") throw new Error(`The write gave ${JSON.stringify(accepted)}`);
    expect((await getActivityItem(deps, human, accepted.activityId)).data).toMatchObject({
      acceptedWarnings: [{ index: 0, code: "PRICE_FAR_FROM_MARKET" }],
    });
    // A write with no warning records none, also with acceptWarnings.
    const plain = await addOperations(deps, agent, { requestId: "w2", operations: [op({ accountId, quantity: "23" })], acceptWarnings: true });
    if (plain.status !== "written") throw new Error(`The write gave ${JSON.stringify(plain)}`);
    expect((await getActivityItem(deps, human, plain.activityId)).data).not.toHaveProperty("acceptedWarnings");
  });

  it("writes all the operations or none", async () => {
    const r = await addOperations(deps, agent, {
      requestId: "r1",
      operations: [op({ accountId, quantity: "7" }), op({ accountId, quantity: "8", currency: "USD" })],
    });
    expect(r).toMatchObject({ status: "rejected", errors: [{ index: 1, code: "CURRENCY_MISMATCH" }] });
    expect(await countOperations({ quantity: "7" })).toBe(0);
  });

  it("stops a call with a warning, and gives the first result to a repeated call", async () => {
    // a warning stops the first call and not the call that accepts it
    await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date: "2026-11-10", close: "50000" });
    const cheap = op({ accountId, unitPrice: "500", executedAt: "2026-11-10T10:00:00Z" });
    expect(await addOperations(deps, agent, { requestId: "r2", operations: [cheap] })).toMatchObject({
      status: "warnings",
      warnings: [{ index: 0, code: "PRICE_FAR_FROM_MARKET" }],
    });
    const ok = await addOperations(deps, agent, { requestId: "r2", operations: [cheap], acceptWarnings: true }); // the same request id
    expect(ok.status).toBe("written");
    // the provider has no price for the day: no warning
    expect((await tryWrite(op({ accountId, quantity: "3", unitPrice: "500", executedAt: "2026-10-01T10:00:00Z" }))).status).toBe(
      "written",
    );
    // a backdated operation gets the daily prices first, and then the check finds the unit error
    deps.prices.daily("ETH", "EUR", { "2026-09-01": "3000" });
    expect(await codeOf(op({ accountId, asset: eth, unitPrice: "3", executedAt: "2026-09-01T10:00:00Z" }))).toBe(
      "PRICE_FAR_FROM_MARKET",
    );
    // a unit error on the current day: the fake gives the current price 100 for BTC/EUR
    expect(await codeOf(op({ accountId, quantity: "4", unitPrice: "1", executedAt: "2026-12-08T09:00:00Z" }))).toBe(
      "PRICE_FAR_FROM_MARKET",
    );
    // a repeated call writes nothing and gives the first result
    const again = await addOperations(deps, agent, { requestId: "r2", operations: [cheap], acceptWarnings: true });
    expect(again).toEqual(ok);
    expect(await countOperationsOfRequest("r2")).toBe(1);
    // two calls at the same time with one request id (Review Focus 3)
    const reqR9 = { requestId: "r9", operations: [op({ accountId, quantity: "12" })] };
    const [x, y] = await Promise.all([addOperations(deps, agent, reqR9), addOperations(deps, agent, reqR9)]);
    expect(x.status).toBe("written");
    expect(x).toEqual(y);
    expect(await countOperationsOfRequest("r9")).toBe(1);
  });

  it("gets the close of each day of the call before the price check, also in a gap of the stored prices (R34)", async () => {
    // An older close is stored, and none for the day of the operation: the provider has that day.
    await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date: "2026-06-01", close: "60000" });
    deps.prices.daily("BTC", "EUR", { "2026-12-01": "80000" });
    // 800000 is 10 times the close 80000 of 2026-12-01: the total entered as the unit price
    expect(await issueOf(op({ accountId, quantity: "17", unitPrice: "800000", executedAt: "2026-12-01T10:00:00Z" }))).toMatchObject({
      code: "PRICE_FAR_FROM_MARKET",
      message: expect.stringContaining("80000 EUR of 2026-12-01"),
    });
    expect(deps.prices.calls).toContain("getDailyPrices:BTC/EUR:2026-12-01");

    // A call with an older operation and one of the current day: the current day gets its price too.
    deps.prices.daily("ETH", "EUR", { "2026-12-03": "100" });
    expect(
      await addOperations(deps, agent, {
        requestId: "mixed-days",
        operations: [
          op({ accountId, asset: eth, quantity: "2", unitPrice: "100", executedAt: "2026-12-03T10:00:00Z" }),
          op({ accountId, asset: eth, quantity: "3", unitPrice: "1", executedAt: "2026-12-08T09:00:00Z" }), // the fake gives 100 now
        ],
      }),
    ).toMatchObject({ status: "warnings", warnings: [{ index: 1, code: "PRICE_FAR_FROM_MARKET" }] });
  });

  // The next call of getDailyPrices waits until release(); `reached` resolves when it starts.
  function holdNextDailyPrices() {
    const original = deps.prices.getDailyPrices.bind(deps.prices);
    let held = false;
    let reached!: () => void;
    let release!: () => void;
    const started = new Promise<void>((resolve) => (reached = resolve));
    const gate = new Promise<void>((resolve) => (release = resolve));
    deps.prices.getDailyPrices = async (symbol, currency, fromDay) => {
      if (!held) {
        held = true;
        reached();
        await gate;
      }
      return original(symbol, currency, fromDay);
    };
    return { started, release };
  }

  it("gives the first result to a call that started before the first call wrote (Review Focus 3)", async () => {
    // A waits on the provider after its request id check; B, with the same request id, writes in that time.
    const buy = { requestId: "r10", operations: [op({ accountId, quantity: "13" })] };
    const holdBuy = holdNextDailyPrices();
    const a = addOperations(deps, agent, buy);
    await holdBuy.started;
    const b = await addOperations(deps, agent, buy);
    holdBuy.release();
    expect(b.status).toBe("written");
    expect(await a).toEqual(b); // not POSSIBLE_DUPLICATE
    expect(await countOperationsOfRequest("r10")).toBe(1);

    // a sale: A must not count the sale of B against the held quantity
    await write(op({ accountId, quantity: "2", executedAt: "2026-11-20T10:00:00Z" }));
    const sell = { requestId: "r11", operations: [op({ accountId, type: "SELL", quantity: "2", executedAt: "2026-11-21T10:00:00Z" })] };
    const holdSell = holdNextDailyPrices();
    const c = addOperations(deps, agent, sell);
    await holdSell.started;
    const d = await addOperations(deps, agent, sell);
    holdSell.release();
    expect(d.status).toBe("written");
    expect(await c).toEqual(d); // not SELL_EXCEEDS_HOLDING
    expect(await countOperationsOfRequest("r11")).toBe(1);
  });

  it("checks the base currency again in the transaction of the write (R31, F0)", async () => {
    // The first write of the user waits on the provider; the human sets USD in that time.
    const hold = holdNextDailyPrices();
    const first = addOperations(deps, agent, { requestId: "first-eur", operations: [op({ accountId, quantity: "18" })] });
    await hold.started;
    expect(await updateSettings(deps, human, { baseCurrency: "USD" })).toMatchObject({ baseCurrency: "USD", baseCurrencyLocked: false });
    hold.release();
    expect(await first).toMatchObject({ status: "rejected", errors: [{ index: 0, code: "CURRENCY_MISMATCH" }] });
    expect(await countOperations({ quantity: "18" })).toBe(0);
    expect(await getSettings(deps, human)).toMatchObject({ baseCurrency: "USD", baseCurrencyLocked: false });
  });

  it("runs the checks and the write of parallel calls one after the other (R31, F7)", async () => {
    // (1) Two first writes in different currencies: one writes, the other is a currency error.
    const [a, b] = await Promise.all([
      addOperations(deps, agent, { requestId: "par-eur", operations: [op({ accountId, quantity: "19" })] }),
      addOperations(deps, agent, { requestId: "par-usd", operations: [op({ accountId, asset: eth, quantity: "19", currency: "USD" })] }),
    ]);
    expect([a.status, b.status].sort()).toEqual(["rejected", "written"]);
    expect(a.status === "rejected" ? a : b).toMatchObject({ errors: [{ index: 0, code: "CURRENCY_MISMATCH" }] });
    const currencies = await rawQuery(deps.db, "SELECT DISTINCT currency FROM operation WHERE user_id = ?", [userId]);
    expect(currencies).toEqual([{ currency: (await getSettings(deps, human)).baseCurrency }]);
    const base = currencies[0].currency as string;

    // (2) The user holds 1 BTC: two parallel sales of 1 cannot both pass the held quantity.
    await write(op({ accountId, quantity: "1", currency: base, executedAt: "2026-11-25T10:00:00Z" }));
    const sale = (requestId: string) =>
      addOperations(deps, agent, {
        requestId,
        operations: [op({ accountId, type: "SELL", quantity: "1", currency: base, executedAt: "2026-11-26T10:00:00Z" })],
      });
    const sales = await Promise.all([sale("sell-a"), sale("sell-b")]);
    expect(sales.map((s) => s.status).sort()).toEqual(["rejected", "written"]);
    expect(sales.find((s) => s.status === "rejected")).toMatchObject({ errors: [{ index: 0, code: "SELL_EXCEEDS_HOLDING" }] });

    // (3) Two identical purchases in parallel: the second one sees the first one.
    const buy = (requestId: string) =>
      addOperations(deps, agent, {
        requestId,
        operations: [op({ accountId, quantity: "20", currency: base, executedAt: "2026-11-27T10:00:00Z" })],
      });
    const buys = await Promise.all([buy("dup-a"), buy("dup-b")]);
    expect(buys.map((s) => s.status).sort()).toEqual(["warnings", "written"]);
    expect(buys.find((s) => s.status === "warnings")).toMatchObject({ warnings: [{ index: 0, code: "POSSIBLE_DUPLICATE" }] });
    expect(await countOperations({ quantity: "20" })).toBe(1);
  });

  it("finds a duplicate on the same day of the time zone of the user", async () => {
    // Europe/Madrid is UTC+1 in December
    await write(op({ accountId, quantity: "9", executedAt: "2026-12-07T23:30:00+01:00" }));
    expect(await codeOf(op({ accountId, quantity: "9", executedAt: "2026-12-07T09:00:00+01:00" }))).toBe("POSSIBLE_DUPLICATE"); // same local day
    expect((await tryWrite(op({ accountId, quantity: "9", executedAt: "2026-12-08T00:30:00+01:00" }))).status).toBe("written"); // next local day, same UTC day
    // an earlier operation of the same call counts, and the quantities compare by value
    expect(
      await addOperations(deps, agent, {
        requestId: "dup",
        operations: [op({ accountId, quantity: "14", executedAt: "2026-11-20T10:00:00Z" }), op({ accountId, quantity: "14.0", executedAt: "2026-11-20T12:00:00Z" })],
      }),
    ).toMatchObject({ status: "warnings", warnings: [{ index: 1, code: "POSSIBLE_DUPLICATE" }] });
  });

  it("refuses a malformed input (Review Focus 1 and 2)", async () => {
    for (const quantity of ["1e3", "-1", "0", " 1", "1,5", "NaN", "0.1234567890123456789"])
      expect(await codeOf(op({ accountId, quantity }))).toBe("INVALID_FIELD");
    expect(await codeOf(op({ accountId, quantity: undefined }))).toBe("INVALID_FIELD"); // an absent field
    expect(await codeOf(op({ accountId, unitPrice: "-1" }))).toBe("INVALID_FIELD");
    expect(await codeOf(op({ accountId, fee: "1e2" }))).toBe("INVALID_FIELD");
    expect(await codeOf(op({ accountId, currency: "€" }))).toBe("INVALID_FIELD");
    expect(await codeOf(op({ accountId, executedAt: "2026-12-08T10:00:00" }))).toBe("INVALID_FIELD");
    expect(await codeOf(op({ accountId, note: "x".repeat(501) }))).toBe("INVALID_FIELD");
    expect(await codeOf(op({ accountId, type: "DIVIDEND" as unknown as OperationInput["type"] }))).toBe("INVALID_FIELD");
    expect(await addOperations(deps, agent, { requestId: "", operations: [op({ accountId })] })).toMatchObject({
      status: "rejected",
      errors: [{ index: -1, code: "INVALID_FIELD" }],
    });
    expect(await countOperations({ quantity: "1" })).toBe(0);
    expect((await write(op({ accountId, quantity: "11", asset: { source: "KRAKEN", symbol: "btc" } }))).operations[0].asset.symbol).toBe(
      "BTC",
    );
  });

  it("refuses an executedAt before 1970-01-01T00:00:00Z (R37)", async () => {
    // Year 0000 with a positive offset is a negative ISO year in UTC; a typo year is a valid date.
    for (const executedAt of ["0000-01-01T00:30:00+01:00", "0026-12-01T10:00:00Z", "1969-12-31T23:59:59.999Z", "1970-01-01T00:30:00+01:00"]) {
      const issue = await issueOf(op({ accountId, quantity: "21", executedAt }));
      expect(issue).toMatchObject({ code: "INVALID_FIELD" });
      expect(issue!.message).toContain("1970-01-01T00:00:00Z");
    }
    expect(await countOperations({ quantity: "21" })).toBe(0);
    // the floor itself is a valid time
    expect((await tryWrite(op({ accountId, quantity: "21", executedAt: "1970-01-01T01:00:00+01:00" }))).status).toBe("written");
  });

  it("sets the base currency with the first written operation, and then locks it", async () => {
    expect(await getSettings(deps, human)).toMatchObject({ baseCurrency: null, baseCurrencyLocked: false });
    await write(op({ accountId }));
    // the first written operation sets the base currency, and then the currency is locked
    expect(await getSettings(deps, human)).toMatchObject({ baseCurrency: "EUR", baseCurrencyLocked: true });
    await expect(updateSettings(deps, human, { baseCurrency: "USD" })).rejects.toMatchObject({ code: "BASE_CURRENCY_LOCKED" });
    expect(await updateSettings(deps, human, { baseCurrency: "eur" })).toMatchObject({ baseCurrency: "EUR" }); // the same value is not a change

    // a real user has no row of settings (R12): the first write creates it; a void does not unlock the currency
    const solo = await makeUser(deps);
    const soloAgent = await makeAgent(deps, solo.userId);
    await rawQuery(deps.db, "DELETE FROM user_settings WHERE user_id = ?", [solo.userId]);
    const soloAccount = await makeAccount(deps, solo.human);
    const s1 = await addOperations(deps, soloAgent, {
      requestId: "solo-1",
      operations: [op({ accountId: soloAccount.id })],
      acceptWarnings: true,
    });
    expect(s1.status).toBe("written");
    if (s1.status !== "written") return;
    expect(await getSettings(deps, solo.human)).toMatchObject({ baseCurrency: "EUR", baseCurrencyLocked: true });
    await voidOperation(deps, soloAgent, s1.operations[0].id); // every operation of the user is void now
    expect(await getSettings(deps, solo.human)).toMatchObject({ baseCurrency: "EUR", baseCurrencyLocked: true });
    await expect(updateSettings(deps, solo.human, { baseCurrency: "USD" })).rejects.toMatchObject({ code: "BASE_CURRENCY_LOCKED" });
    expect(await updateSettings(deps, solo.human, { baseCurrency: "eur" })).toMatchObject({ baseCurrency: "EUR" });
  });

  it("gives the written operations, and records the item with its author", async () => {
    // the result, the item, and the author
    const w = await write(op({ accountId, quantity: "0.5", unitPrice: "40000", fee: "2" }));
    expect(w.operations[0]).toMatchObject({
      origin: "AGENT",
      agentCallsign: "TST",
      activityId: w.activityId,
      quantity: "0.5",
      unitPrice: "40000",
      fee: "2",
      amount: "20000",
      asset: { source: "KRAKEN", symbol: "BTC", assetClass: "CRYPTO" },
    });
    expect(await getActivityItem(deps, human, w.activityId)).toMatchObject({
      actor: "AGENT",
      type: "OPERATIONS_ADDED",
      data: {
        activated: [w.operations[0].id],
        voided: [],
        operations: [{ type: "BUY", symbol: "BTC", assetClass: "CRYPTO", quantity: "0.5", unitPrice: "40000", amount: "20000", accountName: "Main" }],
      },
      operations: [{ id: w.operations[0].id, activityId: w.activityId }],
    });

    // the human writes with the origin MANUAL; the sync does not use this function
    const h = await addOperations(deps, human, { requestId: "h1", operations: [op({ accountId, quantity: "6" })] });
    expect(h).toMatchObject({ status: "written", operations: [{ origin: "MANUAL", agentCallsign: null }] });
    if (h.status !== "written") return;
    expect(await getActivityItem(deps, human, h.activityId)).toMatchObject({ actor: "HUMAN", agentCallsign: null });
    const sync: Actor = { kind: "sync", userId, startedBy: "schedule" };
    await expect(addOperations(deps, sync, { requestId: "s1", operations: [op({ accountId, quantity: "15" })] })).rejects.toMatchObject({
      code: "NOT_ALLOWED",
    });
  });
});
