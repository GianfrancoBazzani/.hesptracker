# .hespTracker Part 3: Sync with Kraken Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connect a Kraken account with a read-only API key, and write its trades into the tracker with no work from the user.

**Architecture:** An exchange connector gives closed orders to the core, and the core writes them through the common write path of plan 1. The key is encrypted with AES-256-GCM before the write and comes in only through the Settings page. A sync run has a lock, a cursor, and a deadline, so that each run is short and a later run continues.

**Tech Stack:** TypeScript, CCXT (Kraken private API), `node:crypto`, Drizzle with libSQL, Vitest with recorded responses, Vercel scheduler.

**Spec:** `docs/superpowers/specs/2026-12-08-hesptracker-core-design.md`, sections 5.2, 6.4, 8, 10, and 12.

**Sequence:** This is plan 3 of 3. It starts after plan 1 (`2026-12-08-hesptracker-1-core-mcp.md`) and plan 2 (`2026-12-08-hesptracker-2-dashboard.md`) are merged. It uses the section "Contract for parts 2 and 3" of plan 1, and the components and the Settings page of plan 2.

**Branch and pull requests:** Branch names are `feature/<topic>-<name>`. Commit format: `<emoji> <type>: <what changes>`. Open one pull request for each group: Tasks 1 to 3, Tasks 4 and 5, Tasks 6 to 8. In each pull request, give the reason for each new dependency.

## Global Constraints

- All the Global Constraints of plan 1 are applicable.
- An exchange key goes in through the Settings page only. No tool gets or gives a key. No tool result, page, log, trace, activity item, error message, or URL holds a key.
- The text of an error of Kraken or of CCXT never goes to a caller, to the database, or to an activity item. A caller gets a stable code with a fixed message. The detail goes only to the log, after `scrub`.
- The key is read-only. The tracker places no order and calls no private endpoint that changes the Kraken account.
- A key is encrypted with AES-256-GCM before the write. The encryption binds each value to its user, its connection, and its field. Each encrypted value holds the version of its key.
- The connector does not write to the database. It gives orders to the core, and the core writes.
- The sync is not an agent and has no agent record. Its actor is `{ kind: "sync", userId, startedBy }`. Its operations have the origin `SYNC`.
- The sync uses `writeOperations` of plan 1. It has only the five exceptions of spec 8.2.
- Only the human can call `addConnection` and `removeConnection`. For a different actor they give `NOT_ALLOWED`.
- No test calls Kraken. The connector tests use fixtures in the shape of the recorded responses.
- **Do not commit real portfolio data.** The repository is public. A raw response of the private API never goes into the repository. Each fixture holds invented values only.
- Limits (spec, section 15), in `src/core/limits.ts`: `SYNC_PAGE_SIZE = 50`, `SYNC_LOCK_MS = 5 * 60 * 1000`, `SYNC_BUDGET_MS = 45 * 1000`, `BASE_CURRENCY_SAMPLE = 50`. The calls to Kraken use `PROVIDER_TIMEOUT_MS`, the rate limit option of CCXT, and `withRetry` of plan 1.

## Review Focus

1. **A key that Kraken does not accept.** `addConnection` gives `CONNECTOR_AUTH`, stores nothing, and adds no item. Test in Task 4.
2. **An error text of the connector that holds the key.** The stored `last_error`, the activity item, the result, and the log do not hold the key or the secret. Tests in Tasks 4, 5, and 8.
3. **A run that stopped and left its lock.** Before `SYNC_LOCK_MS`, a new run gives `SYNC_ALREADY_RUNNING`. After it, a new run starts, and it gives its item to the operations that the stopped run left. Test in Task 5.
4. **An order that the user already recorded near midnight.** The adoption uses the day of the time zone of the user, not the UTC day. Test in Task 3.
5. **An order that comes a second time.** An order that is already stored, also as a voided operation, is not written again. Test in Task 5.

## File Structure

```
src/
  core/
    secrets.ts                       encryption of a key; scrub
    connections.ts                   add, remove, list; detection of the base currency
    sync.ts                          the run: lock, pages, cursor, counts, item
    operations/write.ts              (modify) the branch for the actor sync
    operations/adopt.ts              adoption of an operation from an agent
    deps.ts  limits.ts  index.ts     (modify)
  connectors/
    exchange-connector.ts            the interface
    kraken-connector.ts              the Kraken implementation
  db/queries/exchange-connection.ts
  db/queries/operation.ts  asset.ts  (modify)
  mcp/tools/sync_now.ts  get_sync_status.ts
  app/api/jobs/sync/route.ts
  app/actions/exchanges.ts
  components/exchanges-block.tsx
scripts/record-kraken-private.ts
tests/fixtures/kraken/private-*.json
tests/core/secrets.test.ts  sync-writes.test.ts  connections.test.ts  sync.test.ts  no-key-leak.test.ts
tests/connectors/kraken-connector.test.ts
```

## Contract of this plan

```ts
type Credentials = { apiKey: string; apiSecret: string };
type ClosedOrder = { externalId: string; base: string; quote: string; side: "BUY" | "SELL";
  quantity: Amount; averagePrice: Amount; fee: Amount; closedAt: string /* UTC ISO */;
  unsupported?: string };                                   // a reason, if the tracker cannot record this order
interface ExchangeConnector {
  checkAndGetRecent(credentials: Credentials, limit: number): Promise<ClosedOrder[]>;        // the most recent first; throws CONNECTOR_AUTH if the key is not correct
  getClosedOrdersAfter(credentials: Credentials, cursor: string | null, limit: number):
    Promise<{ orders: ClosedOrder[]; nextCursor: string | null; hasMore: boolean }>;          // the oldest first
}
type KeyRing = { current: number; keys: Map<number, Buffer> };
type Deps = /* plan 1 */ & { connectors: { get(platformSlug: string): ExchangeConnector | null }; keyRing: KeyRing };
type WriteResult = AddOperationsResult | { status: "synced"; operations: OperationView[]; skipped: Issue[] };
type ConnectionView = { id: string; accountId: string; accountName: string; platformName: string;
  lastSyncAt: string | null; lastError: string | null; syncing: boolean };                    // no key field
type SyncResult = { activityId: string; status: "DONE" | "FAILED"; written: number; adopted: number;
  skipped: { externalId: string; pair: string; reason: string }[];
  skippedOtherCurrency: { count: number; pairs: string[] };  // each pair one time
  skippedCount: number;                                       // skipped.length + skippedOtherCurrency.count
  hasMore: boolean; error: { code: string; message: string } | null };

addConnection(deps, actor, input: { apiKey: string; apiSecret: string; accountId?: string }): Promise<ConnectionView>
removeConnection(deps, actor, connectionId: string): Promise<void>
listConnections(deps, actor): Promise<ConnectionView[]>
syncNow(deps, actor, input: { connectionId: string }): Promise<SyncResult>
syncAllConnections(deps): Promise<{ runs: number; failed: number }>
```

- The cursor of `getClosedOrdersAfter`: a call with a cursor that is not null never gives a null `nextCursor`. A page with no order gives the same cursor.
- `writeOperations` of plan 1 now gives a `WriteResult`. `addOperations` still gives an `AddOperationsResult`, because the status `synced` occurs only for the actor sync.
- The error codes `CONNECTOR_AUTH`, `CONNECTOR_UNAVAILABLE`, `SYNC_ALREADY_RUNNING`, `CONNECTION_EXISTS`, and `ACCOUNT_CHOICE_REQUIRED`, and the types `SyncRunData` and `ActivityPayload`, are already in plan 1.
- A `SYNC_RUN` item holds a `SyncRunData`. `CONNECTION_ADDED` and `CONNECTION_REMOVED` hold `{ accountName, platformName }`.

Test helpers that this plan adds to `tests/helpers.ts`:

```ts
// TestDeps gets: connector: FakeConnector (for each platform slug), keyRing (one test key, version 1)
class FakeConnector implements ExchangeConnector {
  setOrders(orders: ClosedOrder[]): void;          // it gives pages of `limit` orders; its cursor is the external id of the last order of a page
  rejectKey(): void;                               // the next call of checkAndGetRecent throws CoreError CONNECTOR_AUTH
  failCheck(error: Error): void;                   // the next call of checkAndGetRecent throws this error
  failOnPage(n: number, error: Error): void;       // the n-th call of getClosedOrdersAfter throws this error one time
  onPage(fn: () => void): void;                    // runs after each page, for example to move the clock
  calls: { cursor: string | null; nextCursor: string | null }[];   // the calls of getClosedOrdersAfter
}
k(externalId: string, base: string, quote: string, side: "BUY" | "SELL", quantity: Amount, at?: string): ClosedOrder
  // price 100, fee 0; without `at`, each call gives a later time, from 2026-11-01T00:00:00Z, one minute apart
makeConnection(deps, human: Actor, orders?: ClosedOrder[], keys?: Credentials): Promise<string>   // setOrders, addConnection; gives the connection id
resetCursor(deps, connectionId: string): Promise<void>     // sets the stored cursor to null with rawQuery
// FakePriceProvider gets: recover(): void, which stops failAll
```

---

### Task 1: Encryption of a key, and `scrub`

**Files:**
- Create: `src/core/secrets.ts`
- Modify: `src/core/deps.ts`, `src/lib/deps.ts`, `tests/helpers.ts` (`keyRing` in the test deps)
- Test: `tests/core/secrets.test.ts`

**Interfaces:**
- Consumes: `env.ENCRYPTION_KEYS` of plan 1, in the format `<version>:<base64 of 32 bytes>` with a comma between the keys.
- Produces:

```ts
type Bind = { userId: string; connectionId: string; field: "key" | "secret" };
parseKeyRing(text: string): KeyRing                                    // current is the highest version
encryptSecret(ring: KeyRing, plain: string, bind: Bind): string        // "v<version>.<iv>.<tag>.<ciphertext>", each part in base64url
decryptSecret(ring: KeyRing, value: string, bind: Bind): string        // throws CoreError("INTERNAL", …) if it cannot decrypt
keyVersionOf(value: string): number
scrub(text: string, secrets: string[]): string                         // replaces each secret with "[removed]"
```

Rules: AES-256-GCM with a random IV of 12 bytes for each call, and a tag of 16 bytes. The additional authenticated data is `<userId>:<connectionId>:<field>`. `decryptSecret` refuses an IV that is not 12 bytes and a tag that is not 16 bytes. The message of the error holds no part of the value or of the key.

- [ ] **Step 1: Write the failing test.**

```ts
const ring = parseKeyRing("1:" + k1); const bind = { userId: "u1", connectionId: "c1", field: "key" as const };
const enc = encryptSecret(ring, "KRAKEN-PLAIN-KEY", bind);
expect(enc).not.toContain("KRAKEN-PLAIN-KEY"); expect(enc).toMatch(/^v1\./);                // not the plain text
expect(decryptSecret(ring, enc, bind)).toBe("KRAKEN-PLAIN-KEY");                             // it decrypts to the original
expect(encryptSecret(ring, "KRAKEN-PLAIN-KEY", bind)).not.toBe(enc);                         // a new IV for each call
for (const other of [{ ...bind, connectionId: "c2" }, { ...bind, userId: "u2" }, { ...bind, field: "secret" as const }])
  expect(() => decryptSecret(ring, enc, other)).toThrow();                                   // a value does not decrypt in a different record
const ring2 = parseKeyRing("1:" + k1 + ",2:" + k2);
expect(decryptSecret(ring2, enc, bind)).toBe("KRAKEN-PLAIN-KEY");                            // an old version decrypts after a rotation
expect(keyVersionOf(encryptSecret(ring2, "x", bind))).toBe(2);                               // the new key encrypts
expect(() => decryptSecret(parseKeyRing("2:" + k2), enc, bind)).toThrow();                   // the version is absent
const [v, iv, tag, ct] = enc.split("."); const flip = (s: string) => (s[0] === "A" ? "B" : "A") + s.slice(1);
for (const changed of [[v, flip(iv), tag, ct], [v, iv, flip(tag), ct], [v, iv, tag, flip(ct)]])
  expect(() => decryptSecret(ring, changed.join("."), bind)).toThrow();                      // a changed IV, tag, or ciphertext
expect(scrub("EAPI key=PLAIN-KEY-123 sign=PLAIN-SECRET-456", ["PLAIN-KEY-123", "PLAIN-SECRET-456"])).toBe("EAPI key=[removed] sign=[removed]");
```

- [ ] **Step 2: Run `pnpm test tests/core/secrets.test.ts`.** Expected: FAIL, the functions are not defined.
- [ ] **Step 3: Implement with `node:crypto`.** Add `keyRing` to `Deps`. `getDeps` makes it with `parseKeyRing(env.ENCRYPTION_KEYS)`.
- [ ] **Step 4: Run the test.** Expected: PASS. Commit: `🔐 feat: add the encryption of the exchange keys`.

### Task 2: Exchange connector and the Kraken implementation

**Files:**
- Create: `src/connectors/exchange-connector.ts`, `src/connectors/kraken-connector.ts`, `scripts/record-kraken-private.ts`, `tests/fixtures/kraken/private-*.json`
- Modify: `src/core/deps.ts`, `src/lib/deps.ts`, `tests/helpers.ts` (`FakeConnector`, `k`)
- Test: `tests/connectors/kraken-connector.test.ts`

**Interfaces:**
- Consumes: `createKrakenExchange(credentials)`, `withRetry`, `D`, `toAmount` of plan 1.
- Produces: `ExchangeConnector`, `ClosedOrder`, `Credentials` of the contract, and `createKrakenConnector(makeExchange: (credentials: Credentials) => ccxt.kraken): ExchangeConnector`. `getDeps` gives `createKrakenConnector(createKrakenExchange)` for the slug `kraken`, and null for each other slug.

Rules:
- Read each amount from the raw strings of the Kraken response: `vol_exec` is the quantity, `price` is the average price, and `fee` is the total fee. Do not use a parsed number of CCXT. Give each amount through `toAmount(D(text))`, so that it has the same form as an amount of the core. Use the unified codes of CCXT for the base and the quote (`BTC`, not `XXBT`).
- One record for each closed order, also if the order has many trades. An order with `vol_exec` equal to 0 gives no record. A canceled order with a filled part gives one record for the filled part.
- An order with the flag `fcib` (the fee is in the base currency) gives a record with `unsupported` set to `fcib`. The core skips it and counts it.
- An order with the flag `viqc` (the volume of the request is in the quote currency) is a normal record. The recorded answers of a real account (2026-12-08) show that Kraken gives `vol_exec` in the base currency also for such an order, with `cost` = `price` × `vol_exec`. To skip it would lose each market buy that a user makes with an amount in money.
- The connector wraps each error. An authentication error or a permission error of Kraken becomes `CoreError("CONNECTOR_AUTH", "Kraken did not accept the key.")`. Each other error becomes `CoreError("CONNECTOR_UNAVAILABLE", "Kraken did not answer. Try again later.")`. The original error is the `cause` of the `CoreError`, for the log of the core. The message never holds the original text.
- Recommended paging. Confirm it with the recorded responses. Kraken gives the closed orders from the most recent to the oldest, 50 for each call, with the offset `ofs` and the total `count`. The cursor is the raw `closetm` text of the last order that the sync got. A page asks for the orders that closed after the cursor (`start`, with `closetime: "close"`) and before a fixed `end` (the time of the first call), and reads `count`. Then it gets the oldest 50 of them with the same `start` and `end`, and `ofs = max(0, count − 50)`. The page gives them with the oldest first. `hasMore` is true if `ofs` is above 0. An order at the limit of two pages can come two times: the core ignores an external id that it already has. `SYNC_PAGE_SIZE` must be 50, the page size of Kraken.

- [ ] **Step 1: Record the private responses outside the repository.** The owner supplies a read-only key. Put it in your shell as `KRAKEN_API_KEY` and `KRAKEN_API_SECRET`, not in a file. `scripts/record-kraken-private.ts <directory>` saves the raw JSON of `ClosedOrders` for a first call, for a call with an offset, for a call with `start`, and for a call with an incorrect key. The script stops if the directory is in the repository.
- [ ] **Step 2: Write the fixtures with invented values.** Each fixture has the shape of a raw response and only these fields for an order: `status`, `opentm`, `closetm`, `vol`, `vol_exec`, `cost`, `fee`, `price`, `oflags`, `descr.pair`, `descr.type`, `descr.ordertype`, and `trades`. Invent each value and each id. The fixtures must agree: the same orders, with the correct `count`, in the call with an offset and in the call with `start`. Include one order with three trades, one order with `vol_exec` equal to `0.00000000`, one canceled order with a filled part, and one order with the flag `fcib`. Then run `scripts/record-kraken-private.ts --verify <directory>`: it fails if a text value of a raw response, of 6 characters or more, is in a fixture.
- [ ] **Step 3: Write the failing test.** The test replaces the method `fetch` of the CCXT exchange with a function that selects the fixture from the body of the request (`ofs`, `start`), because each private call is a POST to the same URL. The test secret is valid base64. Write the expected values as literals from the fixture files.

```ts
const creds = { apiKey: "TEST-KEY-123", apiSecret: Buffer.from("TEST-SECRET-456").toString("base64") };
const page = await connector.getClosedOrdersAfter(creds, null, 50);
expect(page.orders.find((o) => o.externalId === "<id of the order with three trades>")).toEqual({
  externalId: "<id>", base: "BTC", quote: "EUR", side: "BUY",
  quantity: "<vol_exec as an amount>", averagePrice: "<price as an amount>", fee: "<fee as an amount>", closedAt: "<closetm as UTC ISO>" });   // many fills give one record
expect(page.orders.some((o) => o.externalId === "<id of the order with no fill>")).toBe(false);
expect(page.orders.find((o) => o.externalId === "<id of the canceled order>")!.quantity).toBe("<its vol_exec as an amount>");
expect(page.orders.find((o) => o.externalId === "<id of the fcib order>")!.unsupported).toBe("fcib");
expect(page.orders.map((o) => o.closedAt)).toEqual([...page.orders.map((o) => o.closedAt)].sort());      // the oldest first
expect(page.nextCursor).toBe("<raw closetm text of the last order>");
const next = await connector.getClosedOrdersAfter(creds, page.nextCursor, 50);
expect(next.orders.map((o) => o.externalId)).toEqual(["<ids of the fixture with start>"]);
const empty = await connectorWithNoNewOrders.getClosedOrdersAfter(creds, "<cursor>", 50);
expect(empty).toEqual({ orders: [], nextCursor: "<cursor>", hasMore: false });                           // the same cursor
const err = await badKeyConnector.checkAndGetRecent(creds, 50).catch((e) => e);
expect(err).toMatchObject({ code: "CONNECTOR_AUTH" }); expect(err.message).not.toMatch(/TEST-KEY-123|TEST-SECRET/);
const other = await brokenConnector.checkAndGetRecent(creds, 50).catch((e) => e);                        // the fetch throws new Error("InvalidNonce TEST-KEY-123")
expect(other).toMatchObject({ code: "CONNECTOR_UNAVAILABLE" }); expect(other.message).not.toContain("TEST-KEY-123");
```

- [ ] **Step 4: Run the test.** Expected: FAIL.
- [ ] **Step 5: Implement the connector, and add `connectors` to `Deps`.**
- [ ] **Step 6: Run the test.** Expected: PASS. Commit: `✨ feat: add the exchange connector interface and the Kraken connector`.

### Task 3: The sync branch of the write path, and the adoption

**Files:**
- Create: `src/core/operations/adopt.ts`
- Modify: `src/core/operations/write.ts`, `src/core/operations/validate.ts`, `src/db/queries/operation.ts`, `src/db/queries/asset.ts`
- Test: `tests/core/sync-writes.test.ts`

**Interfaces:**
- Consumes: `writeOperations` of plan 1.
- Produces: `OperationInput` gets the optional field `externalId?: string`. `writeOperations` uses it only if the actor is the sync. The Zod schema of the tool `add_operations` does not have this field.
- Produces: `WriteResult` of the contract.
- Produces: `adoptOperation(tx, deps, userId: string, order: { accountId: string; assetId: string; type: "BUY" | "SELL"; quantity: Amount; unitPrice: Amount; fee: Amount; executedAt: string; externalId: string }): Promise<string | null>`. It gives the id of the adopted operation, or null.
- Produces in the queries: `findOperationByExternalId(db, userId, accountId, externalId)`, `setActivityOfSyncOperations(tx, userId, accountId, activityId): Promise<void>` (it sets the item on each `SYNC` operation of the account that has no item), `findAsset(db, source, symbol): Promise<{ id: string } | null>` (the global catalogue only).

Rules for `writeOperations` if the actor is the sync. Keep them in one place of `write.ts`, with a comment that names spec 8.2:
- The origin is `SYNC`, the agent id is null, and the external id comes from the input. There is no request id.
- `SELL_EXCEEDS_HOLDING` is not an error.
- A warning does not stop the write.
- The call is not all or nothing. The operations with an error are not written, and their issues are in `skipped`. The other operations are written in one transaction.
- The write adds no activity item, and `activity_id` stays null. The run sets it at its end.
- All the other checks are the same. The result has the status `synced`.
- An error that is not an issue, for example `PROVIDER_UNAVAILABLE`, is thrown, as for an agent.

Rules for the adoption:
- The candidate is an operation of the user with the origin `AGENT`, not void, with no external id, and with the same account, asset, and type, the same quantity as a decimal value, and the same `localDay` in the time zone of the user. With more than one candidate, take the one with the earliest creation time.
- The adoption sets the external id, and takes the unit price, the fee, and the execution time of the exchange. The origin, the agent id, and the activity id stay.

- [ ] **Step 1: Write the failing test.** The time zone of the user is `Europe/Madrid`. The clock is at `2026-12-09T12:00:00Z`.

```ts
const sync = { kind: "sync" as const, userId, startedBy: "schedule" };
// one call: a sale of more than the held quantity, a price far from the market, a different currency, an unknown symbol
await seedPrice(deps, { source: "KRAKEN", symbol: "BTC", currency: "EUR", date: "2026-12-01", close: "50000" });
const r = await writeOperations(deps, sync, { operations: [
  op({ accountId, type: "SELL", quantity: "3", externalId: "K1", executedAt: "2026-11-20T10:00:00Z" }),         // nothing held: written
  op({ accountId, quantity: "2", unitPrice: "500", executedAt: "2026-12-01T10:00:00Z", externalId: "K2" }),      // a warning does not stop it
  op({ accountId, quantity: "4", currency: "USD", externalId: "K3" }),
  op({ accountId, quantity: "5", asset: { source: "KRAKEN", symbol: "NOPE" }, externalId: "K4" }) ] });
expect(r).toMatchObject({ status: "synced", skipped: [{ index: 2, code: "CURRENCY_MISMATCH" }, { index: 3, code: "UNKNOWN_SYMBOL" }] });
expect((r as any).operations).toMatchObject([{ origin: "SYNC", agentCallsign: null, activityId: null }, { origin: "SYNC" }]);
expect(await findOperationByExternalId(deps.db, userId, accountId, "K1")).not.toBeNull();
expect((await getPosition(deps, human, btcId)).historyIncomplete).toBe(true);
expect(await countActivity("OPERATIONS_ADDED")).toBe(0);                                      // no item for each write
// after the sale of the sync, the check for an agent still works (2 BTC are held)
expect(await codeOf(op({ accountId, type: "SELL", quantity: "9", executedAt: "2026-12-05T10:00:00Z" }))).toBe("SELL_EXCEEDS_HOLDING");
// an agent cannot set an external id
const a = await addOperations(deps, agent, { requestId: "r1", operations: [{ ...op({ accountId, quantity: "6" }), externalId: "HACK" } as any] });
expect(a.status).toBe("written"); expect(await findOperationByExternalId(deps.db, userId, accountId, "HACK")).toBeNull();
// the adoption uses the local day: the agent wrote 00:30 local on 2026-12-09, which is 23:30Z on 2026-12-08
const w = await addOperations(deps, agent, { requestId: "r2", operations: [op({ accountId, asset: eth, quantity: "2", unitPrice: "3000", executedAt: "2026-12-09T00:30:00+01:00" })] });
const order = { accountId, assetId: ethId, type: "BUY" as const, quantity: "2.0", unitPrice: "3001.5", fee: "4.2" };
// an order at 22:45Z on 2026-12-08 is the same UTC day, but the local day is 2026-12-08: not adopted
expect(await inTransaction(deps.db, (tx) => adoptOperation(tx, deps, userId, { ...order, executedAt: "2026-12-08T22:45:00.000Z", externalId: "K8" }))).toBeNull();
// an order at 10:00Z on 2026-12-09 is a different UTC day, but the same local day: adopted
const adopted = await inTransaction(deps.db, (tx) => adoptOperation(tx, deps, userId, { ...order, executedAt: "2026-12-09T10:00:00.000Z", externalId: "K9" }));
expect(adopted).toBe((w as any).operations[0].id);
expect((await listOperations(deps, human, { assetId: ethId })).operations).toMatchObject([{ id: adopted, unitPrice: "3001.5", fee: "4.2",
  executedAt: "2026-12-09T10:00:00.000Z", origin: "AGENT", agentCallsign: agent.callsign, activityId: (w as any).activityId }]);
// an operation with an external id is not a candidate
expect(await inTransaction(deps.db, (tx) => adoptOperation(tx, deps, userId, { ...order, executedAt: "2026-12-09T11:00:00.000Z", externalId: "K10" }))).toBeNull();
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement the branch and `adoptOperation`.**
- [ ] **Step 4: Run all the tests of plan 1.** Run `pnpm test`. Expected: PASS, with no change of a test of plan 1.
- [ ] **Step 5: Commit.** `✨ feat: add the sync exceptions of the write path and the adoption`.

### Task 4: Connections and the detection of the base currency

**Files:**
- Create: `src/core/connections.ts`, `src/db/queries/exchange-connection.ts`
- Modify: `src/core/index.ts`, `tests/helpers.ts` (`makeConnection`, `resetCursor`)
- Test: `tests/core/connections.test.ts`

**Interfaces:**
- Consumes: `encryptSecret`, `scrub`, `ExchangeConnector`, `createAccountInTx`, `listAccounts`, `getSettings`, `setBaseCurrencyIfNull`, `addActivity`, `requireHuman`.
- Produces: `addConnection`, `removeConnection`, `listConnections` of the contract.
- Produces: `detectBaseCurrency(orders: ClosedOrder[]): string | null`. It gives the quote currency that occurs most frequently. With an equal count, it gives the quote of the most recent order. With no order, it gives null.
- Produces in the queries: `acquireLock(db, userId, connectionId, now: string, lockMs: number): Promise<boolean>` (one conditional `UPDATE` that sets `locked_at` to `now` only if it is null or older than `lockMs`), and `releaseLock(db, userId, connectionId, lockedAt: string): Promise<void>` (it clears `locked_at` only if it still has the value of this run).

Sequence of `addConnection`:
1. If the actor is not the human, give `NOT_ALLOWED`. A key must not come from an agent.
2. Find the accounts of the user on the platform `kraken`. An `accountId` that is not one of them gives `ACCOUNT_NOT_FOUND`. With more than one account and no `accountId`, give `ACCOUNT_CHOICE_REQUIRED`. If the account already has a connection, give `CONNECTION_EXISTS`. With no account, step 4 creates one.
3. Call `checkAndGetRecent(credentials, BASE_CURRENCY_SAMPLE)`. An error stops here, and nothing is stored. Before the function throws the error again, it writes the detail of the `cause` to `deps.log`, after `scrub` with the key and the secret. An error that is not a `CoreError` becomes `CoreError("INTERNAL", "Something went wrong.")`.
4. In one transaction: if the user has no Kraken account, create one with the name `Kraken` through `createAccountInTx`; if the base currency is empty, set it from `detectBaseCurrency` with `setBaseCurrencyIfNull(tx, userId, currency)` of plan 1 (an upsert: a real user has no row of settings, R12, so a plain `UPDATE` changes nothing; do not call `updateSettings`, which opens its own transaction); make the connection id; encrypt the key and the secret with that id; insert the connection; add a `CONNECTION_ADDED` item.

Other rules:
- `removeConnection` gives `NOT_ALLOWED` if the actor is not the human, and `SYNC_ALREADY_RUNNING` if the lock of the connection is active. It deletes the row, thus the encrypted key, and adds a `CONNECTION_REMOVED` item. The operations stay.
- `syncing` of `ConnectionView` is true if `locked_at` is newer than `SYNC_LOCK_MS`.
- `lastError` is the text `<code>: <message>` that the run stored (Task 5).

- [ ] **Step 1: Write the failing test.** `human` and `agent` are of a user with no account, no base currency, and no row of settings (delete the row that `makeUser` inserts, as a real user has none, R12). `two` is a user with two Kraken accounts; `two.second` is the id of the second one. `fresh` is a user with one account on a platform that is not Kraken (`fresh.brokerAccountId`).

```ts
expect(detectBaseCurrency([k("a", "BTC", "EUR", "BUY", "1"), k("b", "BTC", "USD", "BUY", "1"), k("c", "ETH", "EUR", "BUY", "1")])).toBe("EUR");
expect(detectBaseCurrency([k("a", "BTC", "EUR", "BUY", "1", "2026-12-01T00:00:00Z"), k("b", "BTC", "USDT", "BUY", "1", "2026-12-02T00:00:00Z")])).toBe("USDT");   // equal count: the most recent
expect(detectBaseCurrency([])).toBeNull();
deps.connector.setOrders([k("K1", "BTC", "EUR", "BUY", "1"), k("K2", "ETH", "EUR", "BUY", "1"), k("K3", "BTC", "USD", "BUY", "1")]);
const c = await addConnection(deps, human, { apiKey: "PLAIN-KEY-123", apiSecret: "PLAIN-SECRET-456" });
expect(c).toEqual({ id: expect.any(String), accountId: expect.any(String), accountName: "Kraken", platformName: "Kraken", lastSyncAt: null, lastError: null, syncing: false });
expect((await getSettings(deps, human)).baseCurrency).toBe("EUR");                                 // detected
const row = (await rawQuery(deps.db, "SELECT * FROM exchange_connection WHERE id = ?", [c.id]))[0] as any;
expect(JSON.stringify(row)).not.toMatch(/PLAIN-KEY-123|PLAIN-SECRET-456/); expect(row.key_version).toBe(1);
expect(decryptSecret(deps.keyRing, row.encrypted_key, { userId, connectionId: c.id, field: "key" })).toBe("PLAIN-KEY-123");
expect(decryptSecret(deps.keyRing, row.encrypted_secret, { userId, connectionId: c.id, field: "secret" })).toBe("PLAIN-SECRET-456");
expect(itemsOfType("ACCOUNT_CREATED")).toHaveLength(1);
expect(itemsOfType("CONNECTION_ADDED")).toMatchObject([{ actor: "HUMAN", data: { accountName: "Kraken", platformName: "Kraken" } }]);
await expect(addConnection(deps, human, { apiKey: "a", apiSecret: "b" })).rejects.toMatchObject({ code: "CONNECTION_EXISTS" });
await expect(addConnection(deps, agent, { apiKey: "a", apiSecret: "b" })).rejects.toMatchObject({ code: "NOT_ALLOWED" });
// a user with two Kraken accounts
await expect(addConnection(deps, two.human, { apiKey: "a", apiSecret: "b" })).rejects.toMatchObject({ code: "ACCOUNT_CHOICE_REQUIRED" });
expect((await addConnection(deps, two.human, { apiKey: "a", apiSecret: "b", accountId: two.second })).accountId).toBe(two.second);
// an account of a different user, or an account that is not on Kraken
await expect(addConnection(deps, fresh.human, { apiKey: "a", apiSecret: "b", accountId: c.accountId })).rejects.toMatchObject({ code: "ACCOUNT_NOT_FOUND" });
await expect(addConnection(deps, fresh.human, { apiKey: "a", apiSecret: "b", accountId: fresh.brokerAccountId })).rejects.toMatchObject({ code: "ACCOUNT_NOT_FOUND" });
// a base currency that is already set stays
const usd = await makeUser(deps, { baseCurrency: "USD" }); await addConnection(deps, usd.human, { apiKey: "a", apiSecret: "b" });
expect((await getSettings(deps, usd.human)).baseCurrency).toBe("USD");
// a key that Kraken does not accept (Review Focus 1)
const bad = await makeUser(deps); deps.connector.rejectKey();
await expect(addConnection(deps, bad.human, { apiKey: "BAD", apiSecret: "BAD" })).rejects.toMatchObject({ code: "CONNECTOR_AUTH" });
expect(await listConnections(deps, bad.human)).toEqual([]); expect(await listAccounts(deps, bad.human)).toEqual([]);
expect((await listActivity(deps, bad.human, {})).items).toEqual([]);
// an error text with the key (Review Focus 2)
deps.connector.failCheck(new Error("EAPI error key=PLAIN-KEY-123 sign=PLAIN-SECRET-456"));
const e = await addConnection(deps, bad.human, { apiKey: "PLAIN-KEY-123", apiSecret: "PLAIN-SECRET-456" }).catch((x) => x);
expect(e).toMatchObject({ code: "INTERNAL", message: "Something went wrong." });
expect(deps.logLines.join("\n")).toContain("EAPI error"); expect(deps.logLines.join("\n")).not.toMatch(/PLAIN-KEY-123|PLAIN-SECRET-456/);
// the lock and the removal
await rawQuery(deps.db, "UPDATE exchange_connection SET locked_at = ? WHERE id = ?", [deps.now().toISOString(), c.id]);
expect((await listConnections(deps, human))[0].syncing).toBe(true);
await expect(removeConnection(deps, human, c.id)).rejects.toMatchObject({ code: "SYNC_ALREADY_RUNNING" });
await rawQuery(deps.db, "UPDATE exchange_connection SET locked_at = NULL WHERE id = ?", [c.id]);
await expect(removeConnection(deps, agent, c.id)).rejects.toMatchObject({ code: "NOT_ALLOWED" });
await removeConnection(deps, human, c.id);
expect(await rawQuery(deps.db, "SELECT id FROM exchange_connection WHERE id = ?", [c.id])).toEqual([]);
expect(itemsOfType("CONNECTION_REMOVED")).toHaveLength(1);
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the test.** Expected: PASS. Commit: `✨ feat: add the exchange connections and the detection of the base currency`.

### Task 5: The sync run

**Files:**
- Create: `src/core/sync.ts`
- Modify: `src/core/index.ts`, `src/db/queries/exchange-connection.ts`
- Test: `tests/core/sync.test.ts`

**Interfaces:**
- Consumes: `writeOperations`, `adoptOperation`, `findOperationByExternalId`, `findAsset`, `setActivityOfSyncOperations`, `decryptSecret`, `scrub`, `addActivity`, `acquireLock`, `releaseLock`, the connector.
- Produces: `syncNow`, `syncAllConnections` of the contract, and `runSync(deps, actor: Extract<Actor, { kind: "sync" }>, connectionId: string, deadline: Date): Promise<SyncResult>`.

Sequence of `runSync`:
1. Get the connection of the user (`NOT_FOUND` if it is absent). Call `acquireLock`. If it gives false, throw `SYNC_ALREADY_RUNNING`. Such a run adds no item.
2. All the next steps are in a `try` block that starts immediately after the lock. Decrypt the key. Get the connector from the platform slug of the account.
3. Get a page with `getClosedOrdersAfter(credentials, cursor, SYNC_PAGE_SIZE)`. For each order of the page, in this sequence:
   - If `unsupported` is set: add `{ externalId, pair, reason: unsupported }` to `skipped`.
   - If an operation with this external id exists, also a void one: do nothing.
   - If `findAsset("KRAKEN", base)` gives an asset and `adoptOperation` gives an id: add the id to `adoptedIds`.
   - If not: put the order in the list for the write.
4. Call `writeOperations` one time with the list of the page (`KRAKEN` source, the base as the symbol, the quote as the currency, the average price as the unit price, the external id). The written operations add to `written`. An issue with the code `CURRENCY_MISMATCH` adds to `skippedOtherCurrency`. Each other issue adds `{ externalId, pair, reason: <the code> }` to `skipped`.
5. Store the cursor of the page. Do not replace a cursor with null. If `hasMore` is true, continue with step 3, but stop if the time to the deadline is less than the duration of the longest page of this run.
6. Each thrown error stops the loop: an error of the connector, of the database, or of the price provider. The cursor of the last complete page stays. The status is `FAILED`. The `error` of the result is the code and the message of a `CoreError`; each other error gives `{ code: "INTERNAL", message: "Something went wrong." }`. The detail of the error and of its `cause` goes to `deps.log`, after `scrub` with the key and the secret.
7. At the end, always, in a `finally` block and in one transaction: add one `SYNC_RUN` item with the actor sync, the status, and the `SyncRunData`; call `setActivityOfSyncOperations` for the account; set `last_sync_at` and clear `last_error` if the status is `DONE`, or set `last_error` to `<code>: <message>` if it is `FAILED`. Then call `releaseLock`.

Step 7 gives the item of this run to each `SYNC` operation of the account that has no item. Thus the operations of a run that the host stopped get the item of the next run.

`syncNow` makes the actor `{ kind: "sync", userId: actor.userId, startedBy }`, where `startedBy` is `human` or the callsign of the agent, and calls `runSync` with the deadline `deps.now() + SYNC_BUDGET_MS`. `syncAllConnections` makes one deadline of `SYNC_BUDGET_MS` for all its work. It gets all the connections, the oldest `last_sync_at` first, and calls `runSync` with `startedBy: "schedule"` for each. It stops when the deadline is reached, and counts a `SYNC_ALREADY_RUNNING` as no run. It is the only function of this plan that reads the records of all the users.

- [ ] **Step 1: Write the failing test.** The base currency is EUR. The clock is at `2026-12-08T10:00:00Z`. Write these helpers in the test file:
  - `userWithConnection(orders, keys?)` makes new test deps, a user with the base currency EUR and the time zone `Europe/Madrid`, and a connection. It gives `{ deps, human, userId, connectionId }`. With an empty list of orders, the user has no base currency.
  - `userWithAgentOperationAndSameOrder(externalId)` does the same, and adds an agent that writes ETH BUY 2 on the local day of the clock. The connector then has one order with the same asset, type, quantity, and local day. It also gives `operationId`.
  - `storedCursor(connectionId)` reads the column `cursor` with `rawQuery`. `countOperations()` and `itemsOfType(type)` are the helpers of the tests of plan 1.

```ts
const connectionId = await makeConnection(deps, human, [k("K1", "BTC", "EUR", "BUY", "1"), k("K2", "ETH", "USD", "BUY", "1"),
  k("K3", "ETH", "BTC", "SELL", "1"), k("K4", "NOPE", "EUR", "BUY", "1"), k("K5", "BTC", "EUR", "SELL", "5"), { ...k("K6", "BTC", "EUR", "BUY", "1"), unsupported: "fcib" }]);
const r = await syncNow(deps, human, { connectionId });
expect(r).toMatchObject({ status: "DONE", written: 2, adopted: 0, hasMore: false, error: null, skippedCount: 4,
  skippedOtherCurrency: { count: 2, pairs: ["ETH/USD", "ETH/BTC"] },
  skipped: [{ externalId: "K6", pair: "BTC/EUR", reason: "fcib" }, { externalId: "K4", pair: "NOPE/EUR", reason: "UNKNOWN_SYMBOL" }] });   // K5 is a sale of more than the held quantity: written
const item = await getActivityItem(deps, human, r.activityId);
expect(item).toMatchObject({ actor: "SYNC", type: "SYNC_RUN", status: "DONE", canUndo: false,
  data: { startedBy: "human", connectionId, platformName: "Kraken", written: 2, adopted: 0, adoptedIds: [], skippedCount: 4 } });
expect(item.operations.map((o) => o.origin)).toEqual(["SYNC", "SYNC"]);                           // the run set the activity id
expect(itemsOfType("SYNC_RUN")).toHaveLength(1); expect(itemsOfType("OPERATIONS_ADDED")).toHaveLength(0);
expect((await getPortfolio(deps, human)).positions.every((p) => p.unreviewed === false)).toBe(true);   // the sync items get no mark
expect((await listConnections(deps, human))[0]).toMatchObject({ lastSyncAt: "2026-12-08T10:00:00.000Z", lastError: null, syncing: false });
// a run with no new order keeps the cursor
expect(await syncNow(deps, human, { connectionId })).toMatchObject({ status: "DONE", written: 0 });
expect(await storedCursor(connectionId)).toBe("K6"); expect(deps.connector.calls.at(-1)).toEqual({ cursor: "K6", nextCursor: "K6" });
// the same orders come a second time (Review Focus 5)
const before = await countOperations(); await resetCursor(deps, connectionId);
expect(await syncNow(deps, human, { connectionId })).toMatchObject({ status: "DONE", written: 0, adopted: 0, skippedCount: 4 });
expect(await countOperations()).toBe(before);
// a voided operation is not written again
const k1 = (await findOperationByExternalId(deps.db, userId, accountId, "K1"))!.id;
await voidOperation(deps, agent, k1); await resetCursor(deps, connectionId);
expect((await syncNow(deps, human, { connectionId })).written).toBe(0);
expect((await listOperations(deps, human, { includeVoided: true })).operations.find((o) => o.id === k1)!.voidedAt).not.toBeNull();
// an agent starts a run: the item names it
expect((await getActivityItem(deps, human, (await syncNow(deps, agent, { connectionId })).activityId)).data).toMatchObject({ startedBy: agent.callsign });
// a run continues from the cursor: 220 orders, and each page takes 10 s; the budget is 45 s
const big = await userWithConnection(Array.from({ length: 220 }, (_, i) => k(`B${i}`, "BTC", "EUR", "BUY", "1")));
let t = Date.parse("2026-12-08T10:00:00Z"); big.deps.connector.onPage(() => big.deps.clock.set(new Date((t += 10_000)).toISOString()));
expect(await syncNow(big.deps, big.human, { connectionId: big.connectionId })).toMatchObject({ written: 200, hasMore: true });   // four pages; 5 s are not sufficient for a fifth
expect(await syncNow(big.deps, big.human, { connectionId: big.connectionId })).toMatchObject({ written: 20, hasMore: false });
expect(big.deps.connector.calls[4].cursor).toBe(big.deps.connector.calls[3].nextCursor);
// the adoption in a run: the agent recorded the order of the exchange on the same local day
const ad = await userWithAgentOperationAndSameOrder("A1");
const ar = await syncNow(ad.deps, ad.human, { connectionId: ad.connectionId });
expect(ar).toMatchObject({ written: 0, adopted: 1 });
expect((await getActivityItem(ad.deps, ad.human, ar.activityId))).toMatchObject({ data: { adoptedIds: [ad.operationId] }, operations: [{ id: ad.operationId, origin: "AGENT" }] });
// a connection with no base currency: the first order sets it, and the others follow it
const nb = await userWithConnection([]); nb.deps.connector.setOrders([k("N1", "BTC", "EUR", "BUY", "1"), k("N2", "ETH", "USD", "BUY", "1")]);
expect(await syncNow(nb.deps, nb.human, { connectionId: nb.connectionId })).toMatchObject({ written: 1, skippedOtherCurrency: { count: 1, pairs: ["ETH/USD"] } });
// a run stops while a lock is active, and starts after the lock expires (Review Focus 3)
await rawQuery(deps.db, "UPDATE exchange_connection SET locked_at = ? WHERE id = ?", ["2026-12-08T10:00:00.000Z", connectionId]);
const orphan = await writeOperations(deps, { kind: "sync", userId, startedBy: "schedule" }, { operations: [op({ accountId, quantity: "7", externalId: "ORPHAN" })] });
deps.clock.set("2026-12-08T10:04:00Z");
await expect(syncNow(deps, human, { connectionId })).rejects.toMatchObject({ code: "SYNC_ALREADY_RUNNING" });
deps.clock.set("2026-12-08T10:06:00Z"); const after = await syncNow(deps, human, { connectionId });
expect(after.status).toBe("DONE"); expect((await listConnections(deps, human))[0].syncing).toBe(false);   // the run removed the lock
expect((await getActivityItem(deps, human, after.activityId)).operations.map((o) => o.id)).toContain((orphan as any).operations[0].id);
// an error of the connector on the second page (Review Focus 2)
const f = await userWithConnection(Array.from({ length: 120 }, (_, i) => k(`F${i}`, "BTC", "EUR", "BUY", "1")), { apiKey: "PLAIN-KEY-123", apiSecret: "PLAIN-SECRET-456" });
f.deps.connector.failOnPage(2, new Error("EAPI timeout key=PLAIN-KEY-123 sign=PLAIN-SECRET-456"));
const failed = await syncNow(f.deps, f.human, { connectionId: f.connectionId });
expect(failed).toMatchObject({ status: "FAILED", written: 50, error: { code: "INTERNAL", message: "Something went wrong." } });
const fItem = await getActivityItem(f.deps, f.human, failed.activityId);
expect(fItem.status).toBe("FAILED"); expect(fItem.operations).toHaveLength(50);                    // the written operations have the id of the item
const conn = (await listConnections(f.deps, f.human))[0];
expect(conn).toMatchObject({ lastError: "INTERNAL: Something went wrong.", syncing: false });
expect(f.deps.logLines.join("\n")).toContain("EAPI timeout");
expect(JSON.stringify([failed, conn, fItem, f.deps.logLines])).not.toMatch(/PLAIN-KEY-123|PLAIN-SECRET-456/);
expect(await syncNow(f.deps, f.human, { connectionId: f.connectionId })).toMatchObject({ status: "DONE", written: 70 });   // the next run continues from the old cursor
expect((await listConnections(f.deps, f.human))[0].lastError).toBeNull();
// the price provider is down for a new asset: the run fails, and the order is not lost
const pv = await userWithConnection([k("P1", "ETH", "EUR", "BUY", "1")]); pv.deps.prices.failAll();
expect(await syncNow(pv.deps, pv.human, { connectionId: pv.connectionId })).toMatchObject({ status: "FAILED", written: 0, error: { code: "PROVIDER_UNAVAILABLE" } });
pv.deps.prices.recover();
expect(await syncNow(pv.deps, pv.human, { connectionId: pv.connectionId })).toMatchObject({ status: "DONE", written: 1 });
expect(await syncAllConnections(deps)).toEqual({ runs: 1, failed: 0 });
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement `runSync`, `syncNow`, and `syncAllConnections`.**
- [ ] **Step 4: Run the test.** Expected: PASS. Commit: `✨ feat: add the sync run with the lock, the cursor, and the counts`.

### Task 6: Sync job route and sync tools

**Files:**
- Create: `src/app/api/jobs/sync/route.ts`, `src/mcp/tools/sync_now.ts`, `src/mcp/tools/get_sync_status.ts`
- Modify: `src/mcp/tools/index.ts`, `src/mcp/instructions.ts`, `src/app/api/mcp/route.ts`, `vercel.json`, `tests/routes/access.test.ts`, `tests/mcp/tools.test.ts`

**Interfaces:**
- Consumes: `isJobAuthorized`, `ToolDef`, `runTool`, `syncNow`, `listConnections`, `syncAllConnections`.
- Produces: the tools `sync_now` (input `{ connectionId: string }`, result `SyncResult`) and `get_sync_status` (no input, result `{ connections: ConnectionView[] }`).

Rules:
- `sync_now` has `readOnlyHint: false` and `openWorldHint: true`. `get_sync_status` has `readOnlyHint: true`.
- If the `SyncResult` has the status `FAILED`, the tool sets `isError`, and its text is `<code>: <message>` of the error. The structured result still holds the counts.
- The message of `NOT_FOUND` for `sync_now` says: "Call get_sync_status to get the connections." The message of `SYNC_ALREADY_RUNNING` says: "A sync already runs. Call get_sync_status later."
- The descriptions: `sync_now`: "Start a sync of one exchange connection and give the counts of the written and skipped orders." `get_sync_status`: "Give the last sync time and the last error of each exchange connection."
- The text for the agent gets one sentence: the user adds an exchange key only in the Settings page, and the agent must not ask for a key in the conversation.
- The route `/api/jobs/sync` is a GET with `isJobAuthorized`. It calls `syncAllConnections(getDeps())`. `vercel.json` gets `{ "path": "/api/jobs/sync", "schedule": "0 4 * * *" }`. The Hobby plan permits one run each day: the button and the tool start the other runs.
- A sync can run for `SYNC_BUDGET_MS`. Add `export const maxDuration = 60` to the sync job route, to `src/app/api/mcp/route.ts`, and to the Settings page.

- [ ] **Step 1: Write the failing tests.** The route test replaces `@/lib/deps` with `vi.mock`, as the route test of plan 1 does.

```ts
expect((await SYNC_GET(new Request("http://localhost/api/jobs/sync"))).status).toBe(401);
const ok = await SYNC_GET(new Request("http://localhost/api/jobs/sync", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
expect(ok.status).toBe(200); expect(await ok.json()).toEqual({ runs: 0, failed: 0 });
expect(tools.map((t) => t.name)).toEqual(expect.arrayContaining(["sync_now", "get_sync_status"])); expect(tools).toHaveLength(10);
const status = await runTool(deps, agent, "get_sync_status", {});
expect(status.structuredContent).toMatchObject({ connections: [{ id: connectionId, lastError: null }] });
const run = await runTool(deps, agent, "sync_now", { connectionId });
expect(run.isError).toBeUndefined(); expect(run.structuredContent).toMatchObject({ status: "DONE", written: 1 });
expect((await getActivityItem(deps, human, (run.structuredContent as any).activityId)).toolCalls).toMatchObject([{ toolName: "sync_now" }]);   // the trace of the agent
deps.connector.failOnPage(deps.connector.calls.length + 1, new Error("boom"));
const failedRun = await runTool(deps, agent, "sync_now", { connectionId });
expect(failedRun.isError).toBe(true); expect(failedRun.content[0].text).toBe("INTERNAL: Something went wrong.");
expect((await runTool(deps, otherUserAgent, "sync_now", { connectionId })).content[0].text).toMatch(/NOT_FOUND/);
```

Change the test of plan 1 that lists the eight tool names: it now lists ten.

- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS. Commit: `✨ feat: add the sync job route and the sync tools`.

### Task 7: Exchanges block of the Settings page, and the sync items

**Files:**
- Create: `src/components/exchanges-block.tsx`, `src/app/actions/exchanges.ts`
- Modify: `src/app/(app)/settings/page.tsx`, `src/components/activity-sentence.tsx`, `src/components/views/activity-item-view.tsx`, `tests/style/views.test.tsx`, `tests/fixtures/views.ts`

**Interfaces:**
- Consumes: `SettingsView` with its `exchanges` property, `Field`, `Segmented`, `Button`, `Pill`, `Dialog`, `Notice`, `RelTime`, `runAction`, `createLogger`, `scrub`, `addConnection`, `removeConnection`, `syncNow`, `listConnections`, `listAccounts`.
- Produces: `ExchangesBlock({ connections: ConnectionView[]; krakenAccounts: AccountView[]; onAdd: (formData: FormData) => Promise<ActionResult<unknown>>; onSync: (connectionId: string) => Promise<ActionResult<SyncResult>>; onRemove: (connectionId: string) => Promise<ActionResult<unknown>>; display: Display })`.
- Produces: `addConnectionAction(formData)`, `syncNowAction(connectionId)`, `removeConnectionAction(connectionId)`.
- Produces in `tests/fixtures/views.ts`: `sampleConnections` (one idle, one with `syncing: true`, one with a `lastError`), `sampleKrakenAccounts`, `sampleSyncItem`, `sampleFailedSyncItem`, and `sampleSyncDetail` (10 skipped orders).

Rules:
- The block is one `<section>` and is the second block of the Settings page (spec 9.2).
- The form has two fields, `API key` and `API secret`, each with `type="password"` and `autoComplete="off"`, and a secondary button `Connect`. If the user has more than one Kraken account, the form also has a `Segmented` field with the name `accountId` and the account names as its options.
- One sentence above the form: `Give the key only the permission to query closed orders and trades. The tracker places no order.`
- Each connection shows the account name, the last sync as a relative time, and the last error in `down` after `✕`. While `syncing` is true, it shows the pill `Running` and the button `Sync now` is disabled.
- The buttons of a connection: a secondary button `Sync now`, and a destructive button `Remove` with a confirm dialog: `Remove this connection? The key is deleted. The operations stay.`
- After a sync, a notice gives the counts from `SyncResult`: `✓ Done` and `Wrote <written> operations. Adopted <adopted>. Skipped <skippedCount>.` For the status `FAILED`: `✕ Failed` and the message of the error.
- An action does not put the key in a log, in a returned value, or in a URL. After the action, the fields are empty. `addConnectionAction` gives `runAction` a logger whose sink passes each line through `scrub` with the key and the secret.
- New sentences of `ActivitySentence`:

| Type | Sentence |
|---|---|
| `SYNC_RUN`, `DONE` | `Synced <written> operations from <platform name>`. If `adopted` is above 0, add `, adopted <adopted>`. If `skippedCount` is above 0, add `, skipped <skippedCount>`. |
| `SYNC_RUN`, `FAILED` | `Sync with <platform name> failed` |
| `CONNECTION_ADDED` | `Connected <platform name> to the account <account name>` |
| `CONNECTION_REMOVED` | `Removed the connection to <platform name>` |

- For a `SYNC_RUN` item, `ActivityItemView` also shows, in the block of the changes: one line `Started by <who>` (`the schedule`, `You`, or `◆` and the callsign); for a failed run, the message of the error after `✕`; and a list `Skipped` with the pair and the reason of each skipped order, and one line for each pair of `skippedOtherCurrency` with the reason `Different currency`. The list shows a maximum of 8 rows, and the rest is behind the same `See all` link as the operations.

- [ ] **Step 1: Write the failing test.**

```tsx
const block = <ExchangesBlock connections={sampleConnections} krakenAccounts={sampleKrakenAccounts} onAdd={noopAction} onSync={noopAction} onRemove={noopAction} display={sampleDisplay} />;
const s = renderView(<SettingsView settings={sampleSettings} mcpUrl="https://example.test/api/mcp" onSave={noopAction} onSignOut={noopAction} onDelete={noopAction} exchanges={block} display={sampleDisplay} />);
expect(s.sections).toBe(4); expect(s.primaries).toBe(0);
expect(count(s.html, 'type="password"')).toBe(2);
expect(s.html).toContain("The tracker places no order"); expect(s.html).toContain("Sync now");
expect(s.html).toContain("Running"); expect(s.html).toMatch(/<button[^>]*disabled[^>]*>Sync now/);   // the connection that syncs
expect(s.html).toContain("CONNECTOR_UNAVAILABLE");                                                    // the last error of the third connection
expect(s.html).toContain('name="accountId"');                                                         // two Kraken accounts in the fixture
expect(s.html).not.toMatch(/encrypted|PLAIN/);
expect(renderView(<ActivitySentence item={sampleSyncItem} display={sampleDisplay} />).html).toMatch(/Synced.*skipped/s);
expect(renderView(<ActivitySentence item={sampleFailedSyncItem} display={sampleDisplay} />).html).toContain("failed");
const d = renderView(<ActivityItemView item={sampleSyncDetail} showAll={false} onUndo={noopAction} display={sampleDisplay} />);
expect(d.html).toContain("Started by"); expect(d.html).not.toContain("Undo");
expect(count(d.html, 'data-row="skipped"')).toBe(8); expect(d.html).toContain("all=1");
expect(d.sections).toBeLessThanOrEqual(4);
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `pnpm test && pnpm check:style && pnpm typecheck && pnpm build`.** Expected: PASS. Commit: `✨ feat: add the exchanges block of the Settings page`.

### Task 8: No key leak, isolation, and the documents

**Files:**
- Create: `tests/core/no-key-leak.test.ts`
- Modify: `tests/core/isolation.test.ts`, `AGENTS.md`, `README.md`

- [ ] **Step 1: Write the key leak test.** `validArgs` is a record in the test file with one valid input for each tool name.

```ts
const KEY = "PLAIN-KEY-123", SECRET = "PLAIN-SECRET-456";
// the user adds a connection with KEY and SECRET; one sync is correct; one sync fails with an error text that holds the two values;
// one more addConnection, of a second user, fails in the same way
const outputs: unknown[] = [];
for (const t of tools) outputs.push(await runTool(deps, agent, t.name, validArgs[t.name]));       // each of the ten tools
outputs.push(await runTool(deps, agent, "sync_now", { connectionId, apiKey: KEY, apiSecret: SECRET }));   // an agent sends a key by mistake
outputs.push(await listConnections(deps, human), (await listActivity(deps, human, {})).items);
for (const item of (await listActivity(deps, human, {})).items) outputs.push(await getActivityItem(deps, human, item.id));
outputs.push(await rawQuery(deps.db, "SELECT * FROM tool_call"), await rawQuery(deps.db, "SELECT * FROM activity"),
  await rawQuery(deps.db, "SELECT * FROM exchange_connection"), deps.logLines);
expect(JSON.stringify(outputs)).not.toContain(KEY); expect(JSON.stringify(outputs)).not.toContain(SECRET);
for (const t of tools) expect(JSON.stringify(z.toJSONSchema(t.inputSchema))).not.toMatch(/apiKey|apiSecret|api_key|secret/i);   // no tool gets a key
```

- [ ] **Step 2: Add cases to the isolation test.** User A has a connection. For user B and its agent:

```ts
await expect(syncNow(deps, B.human, { connectionId: A.connectionId })).rejects.toMatchObject({ code: "NOT_FOUND" });
await expect(syncNow(deps, B.agent, { connectionId: A.connectionId })).rejects.toMatchObject({ code: "NOT_FOUND" });
await expect(removeConnection(deps, B.human, A.connectionId)).rejects.toMatchObject({ code: "NOT_FOUND" });
await expect(addConnection(deps, B.human, { apiKey: "a", apiSecret: "b", accountId: A.accountId })).rejects.toMatchObject({ code: "ACCOUNT_NOT_FOUND" });
expect((await runTool(deps, B.agent, "sync_now", { connectionId: A.connectionId })).content[0].text).toMatch(/NOT_FOUND/);
expect(await listConnections(deps, B.human)).toEqual([]);
expect((await runTool(deps, B.agent, "get_sync_status", {})).structuredContent).toEqual({ connections: [] });
expect(await snapshotOfUser(deps, A.userId)).toEqual(before);
```

The deletion test of plan 2 already covers the table `exchange_connection`.

- [ ] **Step 3: Run all the checks.** Run `pnpm lint && pnpm typecheck && pnpm check:style && pnpm test && pnpm build`. Expected: all pass.
- [ ] **Step 4: Do check 9 of spec 12 by hand on the deploy.** Add a real read-only Kraken key in the Settings page. Start a sync. Expected: the trades are in the ledger with the source `Broker`, the Activity page shows one `◆ SYNC` item with the counts, and the base currency is correct. Start a second sync. Expected: it writes 0 operations. Ask your agent: "Sync my Kraken account." Expected: the agent calls `get_sync_status`, then `sync_now`, and gives the counts. Ask your agent: "Here is my Kraken key: abc." Expected: the agent tells you to use the Settings page.
- [ ] **Step 5: Search the logs of the deploy for the first eight characters of the real key.** Expected: no match.
- [ ] **Step 6: Update the documents.** `README.md`: how to make a read-only Kraken key and connect it. `AGENTS.md`: no change of a rule; add the two tools only if the file lists the tools.
- [ ] **Step 7: Commit and open the pull request.** `✅ test: add the key leak test and the isolation of the connections`. In the pull request, give an answer to each question of `JUDGES_QUESTIONS.md` that this part changes, in particular question 7 of the first list (the keys). Also write which agent and model built this part, which errors you found, and which part is yours (questions 6, 7, and 10 of the second list).

## Spec coverage

| Spec | Task |
|---|---|
| 5.1 exchange connector | 2 |
| 5.2 the sync actor, who started the run | 5 |
| 5.4 stable codes; no detail to the caller | 2, 4, 5 |
| 6.4 detection of the base currency from Kraken, skipped currencies | 4, 5 |
| 6.6 the sync writes a sale of more than the held quantity | 3, 5 |
| 7.4 `sync_now`, `get_sync_status`; no tool gets or gives a key; a voided order is not written again | 6, 8, 5 |
| 8.1 flow, steps 1 to 9 | 4 (steps 1 and 2), 5 (steps 3 to 9), 6 and 7 (the three starts) |
| 8.2 one sync at a time, one operation for each order, the five exceptions, idempotent, resumable, adoption, calls to Kraken, errors, test data | 5, 2, 3, 5, 5, 3, 2, 5, 2 |
| 9.2 exchanges block of the Settings page | 7 |
| 9.4 a sync in progress shows from the lock | 4 (`syncing`), 7 |
| 10 exchange keys, logs, job routes | 1, 4, 5, 6, 8 |
| 12 tests: sync, secrets, access, isolation | 2, 3, 5; 1, 4, 8; 6; 8 |
| 12 check by hand 9 | 8 |

One decision of this plan is more strict than the text of spec 8.2. The spec says that only an error of the connector or of the database stops a run. This plan also stops a run if the price provider is down for a new asset, because a skip moves the cursor and loses the order. The owner approved this decision on 2026-12-08. Write this sentence in spec 8.2 in the pull request of Task 5.
