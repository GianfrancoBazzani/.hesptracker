// The write path of the operations (spec 7.3). The agents and the human write through
// addOperations; the sync of plan 3 writes through writeOperations. A call writes all its
// operations and one activity item in one transaction, or nothing.
import { randomUUID } from "node:crypto";
import { inTransaction, type Db } from "@/db/client";
import { listAccountRows } from "@/db/queries/account";
import { findActivityIdByRequest, getActivityRow, isRequestIdConflict } from "@/db/queries/activity";
import { getAssetById, insertAssetIfAbsent } from "@/db/queries/asset";
import {
  insertOperations,
  listActiveOperationsOfAssets,
  listOperationRowsByIds,
  listOperationRowsOfItem,
  type NewOperationRow,
} from "@/db/queries/operation";
import { getPriceRow } from "@/db/queries/price";
import { getSettingsRow, setBaseCurrencyIfNull } from "@/db/queries/settings";
import { isPriceSource, type AssetSource } from "@/providers/price-provider";
import { addActivity, type OperationChange, type OperationSnapshot } from "../activity";
import type { Actor, AgentActor } from "../actor";
import { ASSET_CLASS_HINT, findManualAsset, resolveProviderAsset } from "../assets";
import type { Amount } from "../decimal";
import type { Deps } from "../deps";
import { CoreError } from "../errors";
import { MAX_OPERATIONS_PER_WRITE } from "../limits";
import type { PositionInput } from "../positions";
import { ensurePricesOfDays } from "../prices";
import { localDay, utcDay } from "../time";
import { amountOf, toOperationView, type OperationView } from "./read";
import {
  checkCurrencies,
  duplicateMessage,
  farFromMarketMessage,
  heldBeforeSale,
  isFarFromMarket,
  isPossibleDuplicate,
  operationRequestFingerprint,
  parseExternalId,
  parseOperation,
  salesMadeUncovered,
  sameAsSnapshots,
  sellExceedsHolding,
  uncoversLaterSaleMessage,
  type Issue,
  type ParsedOperation,
} from "./validate";

export type { Issue } from "./validate";

// One operation of a call (contract). Each amount is a decimal string; executedAt has its offset.
export type OperationInput = {
  accountId: string;
  asset: { source: AssetSource; symbol: string; name?: string; assetClass?: string };
  type: "BUY" | "SELL";
  quantity: Amount;
  unitPrice: Amount;
  fee?: Amount; // default "0"
  currency: string;
  executedAt: string; // ISO with offset
  note?: string;
  externalId?: string; // the order id of the exchange: only the sync sets it (spec 8.2)
};

export type AddOperationsResult =
  | { status: "written"; activityId: string; operations: OperationView[] }
  | { status: "rejected"; errors: Issue[] }
  | { status: "warnings"; warnings: Issue[] };

// The result of a write of the sync (plan 3): the written operations, and the issues of the
// operations that it skipped.
export type SyncWriteResult = { status: "synced"; operations: OperationView[]; skipped: Issue[] };

export type WriteResult = AddOperationsResult | SyncWriteResult;

type SyncActor = Extract<Actor, { kind: "sync" }>;

// An operation of the call with a correct format, and the asset id once the checks know it.
type Candidate = { index: number; op: ParsedOperation; assetId: string | null; failed: boolean };

// A MANUAL asset that the write creates.
type NewManualAsset = { id: string; symbol: string; name: string; assetClass: string };

const ORIGIN: Record<Actor["kind"], NewOperationRow["origin"]> = { agent: "AGENT", human: "MANUAL", sync: "SYNC" };

// The entry of an agent or the human. The request id is required: a repeated call of an agent
// with the same request id and the same operations writes nothing and gives the first result. The
// same request id with different operations is the error REQUEST_ID_REUSED.
export async function addOperations(
  deps: Deps,
  actor: Actor,
  input: { operations: OperationInput[]; requestId: string; acceptWarnings?: boolean },
): Promise<AddOperationsResult> {
  if (actor.kind === "sync")
    throw new CoreError("NOT_ALLOWED", "The sync writes its operations in its own run. Start a sync with sync_now.");
  if (typeof input.requestId !== "string" || input.requestId.trim() === "")
    return rejected([
      {
        index: -1,
        code: "INVALID_FIELD",
        message: "The requestId is absent. Give a new random text for each new write, and the same text when you repeat a call.",
      },
    ]);
  return writeOperations(deps, actor, input);
}

// Validates the operations and writes them with one OPERATIONS_ADDED item (spec 7.3). Plan 3
// adds the branches of the sync actor: the sync gets a SyncWriteResult (writeSyncOperations).
export function writeOperations(
  deps: Deps,
  actor: SyncActor,
  input: { operations: OperationInput[]; requestId?: string; acceptWarnings?: boolean },
): Promise<SyncWriteResult>;
export function writeOperations(
  deps: Deps,
  actor: Exclude<Actor, SyncActor>,
  input: { operations: OperationInput[]; requestId?: string; acceptWarnings?: boolean },
): Promise<AddOperationsResult>;
export function writeOperations(
  deps: Deps,
  actor: Actor,
  input: { operations: OperationInput[]; requestId?: string; acceptWarnings?: boolean },
): Promise<WriteResult>;
export async function writeOperations(
  deps: Deps,
  actor: Actor,
  input: { operations: OperationInput[]; requestId?: string; acceptWarnings?: boolean },
): Promise<WriteResult> {
  const userId = actor.userId;
  const requestId = input.requestId ?? null;

  // 1. A repeated call of the agent gives the result of its first write. Only an agent sends a request id.
  if (actor.kind === "agent" && requestId !== null) {
    const stored = await storedResult(deps.db, actor, requestId, input.operations);
    if (stored) return stored;
  }

  // 2. The count, the format of each field, and the currency.
  // The sync (spec 8.2, writeSyncOperations): a page with no order to write writes nothing. The sync
  // gives at most one page, thus a list that is not correct is an error of the code.
  if (actor.kind === "sync") {
    if (!Array.isArray(input.operations) || input.operations.length > MAX_OPERATIONS_PER_WRITE)
      throw new CoreError("INTERNAL", `The sync gives a list of at most ${MAX_OPERATIONS_PER_WRITE} operations.`);
    if (input.operations.length === 0) return { status: "synced", operations: [], skipped: [] };
  }
  const inputs: unknown = input.operations;
  if (!Array.isArray(inputs) || inputs.length === 0)
    return rejected([{ index: -1, code: "INVALID_FIELD", message: "Give one or more operations in the list operations." }]);
  if (inputs.length > MAX_OPERATIONS_PER_WRITE)
    return rejected([
      {
        index: -1,
        code: "TOO_MANY_OPERATIONS",
        message: `A call writes at most ${MAX_OPERATIONS_PER_WRITE} operations. Split the operations into calls of ${MAX_OPERATIONS_PER_WRITE} or less, each with its own requestId.`,
      },
    ]);

  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const fail = (candidate: Candidate, code: Issue["code"], message: string) => {
    candidate.failed = true;
    errors.push({ index: candidate.index, code, message });
  };

  const candidates: Candidate[] = [];
  inputs.forEach((value, index) => {
    const parsed = parseOperation(value);
    if ("issues" in parsed) errors.push(...parsed.issues.map((issue) => ({ index, ...issue })));
    else candidates.push({ index, op: parsed.operation, assetId: null, failed: false });
  });

  // A first read of the base currency selects the operations that need the provider, and the
  // currency of their prices. The transaction reads it again (R31).
  const before = await getSettingsRow(deps.db, userId);
  const currencies = checkCurrencies(
    candidates.map((c) => ({ index: c.index, currency: c.op.currency })),
    before?.baseCurrency ?? null,
  );
  for (const issue of currencies.issues) fail(candidates.find((c) => c.index === issue.index)!, issue.code, issue.message);
  const valid = () => candidates.filter((c) => !c.failed);

  // 3. The calls of the providers, before the transaction: the global provider assets (KRAKEN,
  // YAHOO), then the daily prices that the checks need. A provider asset and its prices are global,
  // thus they stay if the call writes nothing.
  const providerIds = new Map<string, string | null>();
  for (const candidate of valid()) {
    const { source, symbol } = candidate.op.asset;
    if (!isPriceSource(source)) continue;
    const key = `${source}:${symbol}`;
    if (!providerIds.has(key)) {
      const resolved = await resolveProviderAsset(deps, source, symbol, candidate.op.currency);
      providerIds.set(key, "id" in resolved ? resolved.id : null);
    }
    const assetId = providerIds.get(key) ?? null;
    if (assetId === null)
      fail(candidate, "UNKNOWN_SYMBOL", `The price provider ${source} does not know ${symbol} in ${candidate.op.currency}. Call search_assets to find the symbol.`);
    else candidate.assetId = assetId;
  }
  // The UTC days of the operations of each asset: the price check needs the close of each (R34).
  const daysOfAsset = new Map<string, string[]>();
  for (const candidate of valid()) {
    if (!isPriceSource(candidate.op.asset.source) || candidate.assetId === null) continue;
    const days = daysOfAsset.get(candidate.assetId) ?? [];
    days.push(utcDay(candidate.op.executedAt));
    daysOfAsset.set(candidate.assetId, days);
  }
  if (currencies.currency !== null)
    for (const [assetId, days] of daysOfAsset) await ensurePricesOfDays(deps, assetId, currencies.currency, days);

  // 4 to 6 run in ONE transaction (R31): each check that reads the stored state, and the write. The
  // Db queue runs the transactions of the process one after the other, and a remote database
  // serializes its write transactions, thus two calls at the same time cannot mix the currencies,
  // sell more than the held quantity, or miss a duplicate. No provider call runs in it.
  try {
    const outcome = await inTransaction(deps.db, async (tx): Promise<{ result: AddOperationsResult } | { activityId: string } | { synced: SyncWritten }> => {
      // A call of the agent with the same request id can have written after step 1: its result.
      if (actor.kind === "agent" && requestId !== null) {
        const first = await storedResult(tx, actor, requestId, input.operations);
        if (first) return { result: first };
      }

      // 4. The checks. The base currency again: a different call can have set it after step 2.
      const settings = await getSettingsRow(tx, userId);
      const current = checkCurrencies(
        valid().map((c) => ({ index: c.index, currency: c.op.currency })),
        settings?.baseCurrency ?? null,
      );
      for (const issue of current.issues) fail(candidates.find((c) => c.index === issue.index)!, issue.code, issue.message);

      const accounts = new Map((await listAccountRows(tx, userId)).map((account) => [account.id, account.name]));
      const newManual = await resolveManualAssets(tx, userId, candidates, fail);
      const now = deps.now().getTime();
      for (const candidate of candidates) {
        if (!accounts.has(candidate.op.accountId))
          fail(
            candidate,
            "ACCOUNT_NOT_FOUND",
            `The account ${candidate.op.accountId} is not an account of the user. Call get_context to get the accounts, or create_account.`,
          );
        if (Date.parse(candidate.op.executedAt) > now)
          fail(
            candidate,
            "DATE_IN_FUTURE",
            `The time ${candidate.op.executedAt} is in the future. Call get_context to get the current time, and give the time of the execution.`,
          );
      }

      // The held quantity and the duplicate compare with the stored operations that are not void and
      // with the other operations of the call, as if they were stored (spec 7.3).
      const withAsset = candidates.filter((c): c is Candidate & { assetId: string } => c.assetId !== null);
      const stored: PositionInput[] = await listActiveOperationsOfAssets(tx, userId, [
        ...new Set(withAsset.map((c) => c.assetId)),
      ]);
      const callInputs = new Map<Candidate, PositionInput>(
        withAsset.map((c) => [
          c,
          {
            assetId: c.assetId,
            accountId: c.op.accountId,
            type: c.op.type,
            quantity: c.op.quantity,
            unitPrice: c.op.unitPrice,
            fee: c.op.fee,
            executedAt: c.op.executedAt,
          },
        ]),
      );
      const all = [...stored, ...callInputs.values()];
      const timeZone = settings?.timeZone ?? null;
      for (const [candidate, operation] of callInputs) {
        // The sync can write a sale of more than the held quantity (spec 8.2, writeSyncOperations).
        if (operation.type === "SELL" && actor.kind !== "sync") {
          const message = sellExceedsHolding(operation, heldBeforeSale(operation, all));
          if (message !== null) fail(candidate, "SELL_EXCEEDS_HOLDING", message);
        }
        const earlier = withAsset.filter((c) => c.index < candidate.index).map((c) => callInputs.get(c)!);
        if ([...stored, ...earlier].some((other) => isPossibleDuplicate(other, operation, timeZone)))
          warnings.push({
            index: candidate.index,
            code: "POSSIBLE_DUPLICATE",
            message: duplicateMessage(localDay(operation.executedAt, timeZone)),
          });
        if (isPriceSource(candidate.op.asset.source)) {
          const day = utcDay(operation.executedAt);
          const close = (await getPriceRow(tx, operation.assetId, candidate.op.currency, day))?.close;
          if (close !== undefined && isFarFromMarket(operation.unitPrice, close))
            warnings.push({
              index: candidate.index,
              code: "PRICE_FAR_FROM_MARKET",
              message: farFromMarketMessage(operation.unitPrice, close, candidate.op.currency, day),
            });
        }
      }

      // A sale of the call can also leave a later stored sale with less than its quantity: a sale with
      // a wrong date, or a sale that is recorded twice (spec 6.6). The sync does not have this check.
      if (actor.kind !== "sync")
        for (const later of salesMadeUncovered(stored, all))
          for (const [candidate, operation] of callInputs)
            if (
              !candidate.failed &&
              operation.type === "SELL" &&
              operation.assetId === later.assetId &&
              Date.parse(operation.executedAt) <= Date.parse(later.executedAt)
            )
              fail(candidate, "SELL_EXCEEDS_HOLDING", uncoversLaterSaleMessage(operation, later));

      // The sync writes the operations with no error, and adds no item (spec 8.2, writeSyncOperations).
      if (actor.kind === "sync")
        return { synced: await writeSyncOperations(tx, deps, actor, input.operations, candidates, fail, errors, current.currency) };

      // 5. An error stops the call; a warning stops it unless the caller accepts the warnings. The
      // transaction then ends with no write.
      if (errors.length > 0) return { result: rejected(errors) };
      if (warnings.length > 0 && input.acceptWarnings !== true) return { result: { status: "warnings", warnings: byIndex(warnings) } };

      // 6. The writes: the new MANUAL assets, the item, the operations, and the base currency.
      const assetIds = new Map<string, string>();
      for (const asset of newManual.values()) {
        await insertAssetIfAbsent(tx, { ...asset, source: "MANUAL", ownerUserId: userId });
        const created = await findManualAsset(tx, userId, asset.symbol);
        if (!created) throw new CoreError("INTERNAL", `The asset ${asset.symbol} could not be created. Try again.`);
        assetIds.set(asset.id, created.id);
      }
      const createdAt = deps.now().toISOString();
      const rows: Omit<NewOperationRow, "activityId">[] = candidates.map((c) => ({
        id: randomUUID(),
        accountId: c.op.accountId,
        assetId: assetIds.get(c.assetId!) ?? c.assetId!,
        type: c.op.type,
        quantity: c.op.quantity,
        unitPrice: c.op.unitPrice,
        fee: c.op.fee,
        currency: c.op.currency,
        executedAt: c.op.executedAt,
        origin: ORIGIN[actor.kind],
        agentId: actor.kind === "agent" ? actor.agentId : null,
        externalId: null,
        note: c.op.note,
        voidedAt: null,
        createdAt,
      }));
      const snapshots: OperationSnapshot[] = [];
      for (const row of rows) {
        const asset = await getAssetById(tx, row.assetId);
        if (!asset) throw new CoreError("INTERNAL", "An asset of the call is absent. Try again.");
        snapshots.push({
          id: row.id,
          type: row.type,
          symbol: asset.symbol,
          assetClass: asset.assetClass,
          quantity: row.quantity,
          unitPrice: row.unitPrice,
          fee: row.fee,
          amount: amountOf(row.quantity, row.unitPrice),
          currency: row.currency,
          accountName: accounts.get(row.accountId)!,
          executedAt: row.executedAt,
        });
      }
      // The item first: the operations refer to it, and a foreign key is checked at once.
      // The item also holds the warnings that the caller accepted, so that the human sees them.
      const data: OperationChange = { activated: rows.map((row) => row.id), voided: [], operations: snapshots };
      if (warnings.length > 0) data.acceptedWarnings = byIndex(warnings);
      if (actor.kind === "agent" && requestId !== null)
        data.requestFingerprint = operationRequestFingerprint(candidates.map((candidate) => candidate.op));
      const itemId = await addActivity(tx, deps, actor, { type: "OPERATIONS_ADDED", data, requestId: requestId ?? undefined });
      await insertOperations(
        tx,
        userId,
        rows.map((row) => ({ ...row, activityId: itemId })),
      );
      await setBaseCurrencyIfNull(tx, userId, current.currency!);
      return { activityId: itemId };
    });
    if ("synced" in outcome) {
      const rows = await listOperationRowsByIds(deps.db, userId, outcome.synced.ids);
      return { status: "synced", operations: rows.map(toOperationView), skipped: outcome.synced.skipped };
    }
    if ("result" in outcome) return outcome.result;
    return writtenResult(deps.db, userId, outcome.activityId);
  } catch (error) {
    // Two calls of the agent with one request id at the same time, on two instances: the first one
    // wrote the item. The transaction of this call rolled back; it gives the result of the first one.
    if (actor.kind === "agent" && requestId !== null && isRequestIdConflict(error)) {
      const first = await storedResult(deps.db, actor, requestId, input.operations);
      if (first) return first;
    }
    throw error;
  }
}

// The ids of the operations that a write of the sync wrote, and the issues of the skipped ones.
type SyncWritten = { ids: string[]; skipped: Issue[] };

// THE EXCEPTIONS OF THE SYNC IN THE WRITE PATH (spec 8.2). All the other checks of writeOperations
// are the same for the sync. writeOperations calls this function in its transaction, after the checks.
// 1. A sale of more than the held quantity is not an error: writeOperations does not check it.
// 2. A warning does not stop the write: this function does not read the warnings.
// 3. An operation in a different currency (CURRENCY_MISMATCH) is skipped, and
// 4. an operation that fails a different check is skipped. The call is not all or nothing: the
//    issues of the skipped operations are in `skipped`, and the others are written together.
// 5. The write adds no activity item: activity_id stays null. The run of the sync adds one item at
//    its end, and gives it to its operations (setActivityOfSyncOperations).
// The origin is SYNC, the agent id is null, the external id is the order id of the exchange, and
// there is no request id. An error that is not an issue, for example PROVIDER_UNAVAILABLE, is
// thrown, as for an agent.
async function writeSyncOperations(
  tx: Db,
  deps: Deps,
  actor: SyncActor,
  inputs: OperationInput[],
  candidates: Candidate[],
  fail: (candidate: Candidate, code: Issue["code"], message: string) => void,
  errors: Issue[],
  currency: string | null,
): Promise<SyncWritten> {
  for (const candidate of candidates) {
    if (candidate.failed) continue;
    if (parseExternalId(inputs[candidate.index].externalId) === null)
      fail(candidate, "INVALID_FIELD", "The operation of the sync has no external id: the order id of the exchange.");
    else if (candidate.op.asset.source !== "KRAKEN")
      fail(candidate, "INVALID_FIELD", "The sync writes only the assets of the source KRAKEN.");
  }
  const createdAt = deps.now().toISOString();
  const rows: NewOperationRow[] = candidates
    .filter((c) => !c.failed)
    .map((c) => ({
      id: randomUUID(),
      accountId: c.op.accountId,
      assetId: c.assetId!,
      type: c.op.type,
      quantity: c.op.quantity,
      unitPrice: c.op.unitPrice,
      fee: c.op.fee,
      currency: c.op.currency,
      executedAt: c.op.executedAt,
      origin: ORIGIN[actor.kind],
      agentId: null,
      activityId: null,
      externalId: parseExternalId(inputs[c.index].externalId),
      note: c.op.note,
      voidedAt: null,
      createdAt,
    }));
  await insertOperations(tx, actor.userId, rows);
  if (rows.length > 0 && currency !== null) await setBaseCurrencyIfNull(tx, actor.userId, currency);
  return { ids: rows.map((row) => row.id), skipped: byIndex(errors) };
}

// Sets the asset id of each MANUAL operation: the asset of the user with the symbol, or a new
// asset with the name and the class of the first operation of the call that gives them. Gives the
// new assets by symbol.
async function resolveManualAssets(
  db: Db,
  userId: string,
  candidates: Candidate[],
  fail: (candidate: Candidate, code: Issue["code"], message: string) => void,
): Promise<Map<string, NewManualAsset>> {
  const manual = candidates.filter((c) => !c.failed && c.op.asset.source === "MANUAL");
  const existing = new Map<string, string | null>();
  const created = new Map<string, NewManualAsset>();
  for (const candidate of manual) {
    const { symbol, name, assetClass } = candidate.op.asset;
    if (name !== null && assetClass !== null && !created.has(symbol))
      created.set(symbol, { id: randomUUID(), symbol, name, assetClass });
  }
  for (const candidate of manual) {
    const symbol = candidate.op.asset.symbol;
    if (!existing.has(symbol)) existing.set(symbol, (await findManualAsset(db, userId, symbol))?.id ?? null);
    const assetId = existing.get(symbol) ?? created.get(symbol)?.id ?? null;
    if (assetId === null)
      fail(
        candidate,
        "ASSET_DETAILS_REQUIRED",
        `The MANUAL asset ${symbol} is new. Give its name and its assetClass, or call search_assets to find an asset that exists. ${ASSET_CLASS_HINT}`,
      );
    else candidate.assetId = assetId;
  }
  for (const [symbol, id] of existing) if (id !== null) created.delete(symbol);
  return created;
}

// The result of the item: its operations in their current state, in the sequence of the call.
async function writtenResult(db: Db, userId: string, activityId: string): Promise<AddOperationsResult> {
  const rows = await listOperationRowsOfItem(db, userId, { activityId, operationIds: [] });
  return { status: "written", activityId, operations: rows.map(toOperationView) };
}

// The result of the write of the agent with this request id, or null if it has none. If the write
// had different operations, the call is not a repeat: it gets an error, and nothing is written.
async function storedResult(db: Db, actor: AgentActor, requestId: string, inputs: unknown): Promise<AddOperationsResult | null> {
  const activityId = await findActivityIdByRequest(db, actor.userId, actor.agentId, requestId);
  if (activityId === null) return null;
  const item = await getActivityRow(db, actor.userId, activityId);
  if (!item) throw new CoreError("INTERNAL", "The item of the request id is absent. Try again.");
  const data = JSON.parse(item.data) as OperationChange;
  const operations: ParsedOperation[] = [];
  if (Array.isArray(inputs) && inputs.length === data.operations.length) {
    for (const input of inputs) {
      const parsed = parseOperation(input);
      if ("issues" in parsed) break;
      operations.push(parsed.operation);
    }
  }
  const legacyRows =
    data.requestFingerprint === undefined && operations.length === data.operations.length
      ? await listOperationRowsOfItem(db, actor.userId, { activityId, operationIds: [] })
      : null;
  const matches =
    operations.length === data.operations.length &&
    (legacyRows === null
      ? operationRequestFingerprint(operations) === data.requestFingerprint
      : sameAsSnapshots(operations, data.operations, legacyRows));
  if (!matches)
    return rejected([
      {
        index: -1,
        code: "REQUEST_ID_REUSED",
        message:
          "A different write already used this requestId. Nothing was written. For a new write, call again with a new random requestId. To repeat the first write, send the same operations.",
      },
    ]);
  return legacyRows === null
    ? writtenResult(db, actor.userId, activityId)
    : { status: "written", activityId, operations: legacyRows.map(toOperationView) };
}

function rejected(errors: Issue[]): AddOperationsResult {
  return { status: "rejected", errors: byIndex(errors) };
}

// The issues by the index of the operation; the issues of one operation keep their sequence.
function byIndex(issues: Issue[]): Issue[] {
  return [...issues].sort((a, b) => a.index - b.index);
}
