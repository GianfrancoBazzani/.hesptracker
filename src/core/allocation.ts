// The allocation of the portfolio (allocation design, section 5): the value and the weight of each
// asset class, each asset, each account, and each platform. Nothing of it is stored: each number
// comes from the portfolio of the request.
import { listAccounts, type AccountView } from "./accounts";
import type { Actor } from "./actor";
import { D, toAmount, type Amount, type Decimal } from "./decimal";
import type { Deps } from "./deps";
import { CoreError } from "./errors";
import { ALLOCATION_ROWS } from "./limits";
import { getPortfolio, type Portfolio, type PositionView } from "./portfolio";

export type AllocationBasis = "MARKET" | "INVESTED";

const BASES: readonly AllocationBasis[] = ["MARKET", "INVESTED"];

// The key and the label of the row of the positions that have no account.
const UNASSIGNED = "UNASSIGNED";
const NOT_ASSIGNED = "Not assigned";

export type AllocationInput = { basis?: AllocationBasis; accountId?: string };

export type AllocationRow = {
  key: string; // the class, the asset id, the account id, the platform id, or "UNASSIGNED"
  label: string; // the class, the symbol, the account name, the platform name, or "Not assigned"
  detail: string | null; // class: the symbols of its assets, the largest first. asset: its name. account: the name of its platform. platform: null
  value: Amount | null; // null: only for an account or a platform that has holdings, and none of them has a value (no price, or no account)
  weight: Amount | null; // percent of the total of the list; null with no value or a total of 0
  positions: number; // the positions of the group that have a value
};

export type AllocationGroup = {
  rows: AllocationRow[]; // each group, the largest value first
  other: { count: number; value: Amount; weight: Amount | null } | null; // the rows after row 7, if there are more than 8
};

export type Allocation = {
  currency: string | null;
  asOf: string;
  basis: AllocationBasis; // the basis of the values, also if the input gave none
  scope: { accountId: string; accountName: string; platformName: string } | null; // null: all the accounts
  total: Amount; // the sum of the values of the scope; "0" if nothing has a value
  positions: number; // the positions of the scope that have a value
  byClass: AllocationGroup;
  byAsset: AllocationGroup;
  byAccount: AllocationGroup; // always all the accounts of the user
  byPlatform: AllocationGroup; // always all the accounts of the user, by their platform
  unpriced: { count: number; symbols: string[]; invested: Amount } | null; // the positions of the scope with no price
  unassigned: string[]; // the symbols of the positions with no account
  stale: boolean; // a price of the scope is stale (basis MARKET only)
};

// The quantity of one asset in one account. accountId null: the tracker cannot say which account
// holds the position.
type Holding = { position: PositionView; accountId: string | null; accountName: string; quantity: Decimal };

type Bucket = {
  key: string;
  label: string;
  detail: string | null;
  value: Decimal | null; // null until a holding with a value is added
  assets: Set<string>; // the assets that have a value
  holdings: number;
};

// Two classes that differ only in case, spaces, and underscores are one class (design 5.3): the key is
// trimmed, in capital letters, with each run of spaces and underscores as one underscore.
function classKey(position: PositionView): string {
  return position.asset.assetClass.trim().toUpperCase().replace(/[\s_]+/g, "_");
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// The account of the input, or null for all the accounts. Throws before a read of the portfolio.
function checkInput(accounts: AccountView[], input: AllocationInput): AccountView | null {
  if (input.basis !== undefined && !BASES.includes(input.basis))
    throw new CoreError("INVALID_FIELD", `The basis must be one of ${BASES.join(", ")}.`);
  if (input.accountId === undefined) return null;
  const account = accounts.find((a) => a.id === input.accountId);
  if (!account)
    throw new CoreError(
      "ACCOUNT_NOT_FOUND",
      `The account ${input.accountId} is not an account of the user. Call get_context to get the accounts.`,
    );
  return account;
}

// One holding for each account of a position with a quantity above 0. If an account of the position
// has a quantity below 0, an account sold more than it bought: the full position is one holding
// with no account (design 5.1).
function holdingsOf(portfolio: Portfolio): Holding[] {
  return portfolio.positions
    .filter((position) => D(position.quantity).gt(0))
    .flatMap((position): Holding[] => {
      const assigned = position.byAccount.length > 0 && position.byAccount.every((a) => D(a.quantity).gt(0));
      return assigned
        ? position.byAccount.map((a) => ({ position, accountId: a.accountId, accountName: a.accountName, quantity: D(a.quantity) }))
        : [{ position, accountId: null, accountName: NOT_ASSIGNED, quantity: D(position.quantity) }];
    });
}

// The part of the invested amount of the position that the quantity of the holding is of the
// quantity of the position. Not quantity × averageCost: the average cost of a PositionView is rounded.
function investedOf(holding: Holding): Decimal {
  return D(holding.position.invested).times(holding.quantity).div(D(holding.position.quantity));
}

function valueOf(holding: Holding, basis: AllocationBasis): Decimal | null {
  if (basis === "INVESTED") return investedOf(holding);
  return holding.position.price === null ? null : holding.quantity.times(D(holding.position.price));
}

function sum(values: (Decimal | null)[]): Decimal {
  return values.reduce<Decimal>((total, value) => (value === null ? total : total.plus(value)), D("0"));
}

// The basis of a request that gives none (design 5.2): the invested amount if the positions with no
// price hold more than half of the invested amount, and the market value if not.
function defaultBasis(holdings: Holding[]): AllocationBasis {
  const noPrice = sum(holdings.filter((holding) => holding.position.price === null).map(investedOf));
  return noPrice.times(2).gt(sum(holdings.map(investedOf))) ? "INVESTED" : "MARKET";
}

function addTo(buckets: Map<string, Bucket>, head: Pick<Bucket, "key" | "label" | "detail">, holding: Holding, value: Decimal | null): void {
  let bucket = buckets.get(head.key);
  if (!bucket) {
    bucket = { ...head, value: null, assets: new Set(), holdings: 0 };
    buckets.set(head.key, bucket);
  }
  bucket.holdings += 1;
  if (value === null) return;
  bucket.value = (bucket.value ?? D("0")).plus(value);
  bucket.assets.add(holding.position.asset.id);
}

// The rows of a list, the largest value first; the label, then the key, break a tie; a row with no
// value is last. keepAll (the lists by account and by platform): a bucket with no holding has the
// value 0, and a bucket that has only holdings with no value has no value. Without it, such buckets
// give no row.
function toGroup(buckets: Map<string, Bucket>, keepAll: boolean): AllocationGroup {
  const valued = [...buckets.values()]
    .map((bucket) => ({ ...bucket, value: bucket.value ?? (bucket.holdings === 0 ? D("0") : null) }))
    .filter((bucket) => keepAll || bucket.value !== null)
    .sort(
      (a, b) =>
        (a.value === null ? 1 : 0) - (b.value === null ? 1 : 0) ||
        (a.value !== null && b.value !== null ? b.value.comparedTo(a.value) : 0) ||
        compareText(a.label, b.label) ||
        compareText(a.key, b.key),
    );
  const total = sum(valued.map((bucket) => bucket.value));
  const weight = (value: Decimal | null) => (value === null || total.isZero() ? null : toAmount(value.div(total).times(100)));
  const rest = valued.slice(ALLOCATION_ROWS - 1);
  const restValue = sum(rest.map((bucket) => bucket.value));
  return {
    rows: valued.map((bucket) => ({
      key: bucket.key,
      label: bucket.label,
      detail: bucket.detail,
      value: bucket.value === null ? null : toAmount(bucket.value),
      weight: weight(bucket.value),
      positions: bucket.assets.size,
    })),
    other: valued.length > ALLOCATION_ROWS ? { count: rest.length, value: toAmount(restValue), weight: weight(restValue) } : null,
  };
}

// The allocation of a portfolio. Pure: no database, no clock. `accounts` are all the accounts of
// the user of the portfolio.
export function computeAllocation(portfolio: Portfolio, accounts: AccountView[], input: AllocationInput = {}): Allocation {
  const account = checkInput(accounts, input);
  const all = holdingsOf(portfolio);
  // The rule uses the holdings of all the accounts: the basis stays if the user selects an account.
  const basis = input.basis ?? defaultBasis(all);
  const inScope = account ? all.filter((holding) => holding.accountId === account.id) : all;

  // The lists by account and by platform start with each account of the user, also one with no holding.
  const empty = () => ({ value: null, assets: new Set<string>(), holdings: 0 });
  const byAccount = new Map<string, Bucket>(accounts.map((a) => [a.id, { key: a.id, label: a.name, detail: a.platform.name, ...empty() }]));
  const byPlatform = new Map<string, Bucket>(accounts.map((a) => [a.platform.id, { key: a.platform.id, label: a.platform.name, detail: null, ...empty() }]));
  const platformOf = new Map(accounts.map((a) => [a.id, a.platform]));
  for (const holding of all) {
    const value = valueOf(holding, basis);
    const platform = holding.accountId === null ? undefined : platformOf.get(holding.accountId);
    addTo(byAccount, { key: holding.accountId ?? UNASSIGNED, label: holding.accountName, detail: null }, holding, value);
    addTo(byPlatform, { key: platform?.id ?? UNASSIGNED, label: platform?.name ?? NOT_ASSIGNED, detail: null }, holding, value);
    if (holding.accountId !== null) continue;
    // One of the accounts of the position holds it, and the tracker cannot say which (design 5.1).
    // Thus each of these accounts, and its platform, has a holding with no value: its value is not 0.
    for (const part of holding.position.byAccount) {
      const partPlatform = platformOf.get(part.accountId);
      addTo(byAccount, { key: part.accountId, label: part.accountName, detail: partPlatform?.name ?? null }, holding, null);
      if (partPlatform) addTo(byPlatform, { key: partPlatform.id, label: partPlatform.name, detail: null }, holding, null);
    }
  }

  const byClass = new Map<string, Bucket>();
  const byAsset = new Map<string, Bucket>();
  for (const holding of inScope) {
    const value = valueOf(holding, basis);
    const asset = holding.position.asset;
    const assetClass = classKey(holding.position);
    addTo(byClass, { key: assetClass, label: assetClass, detail: null }, holding, value);
    addTo(byAsset, { key: asset.id, label: asset.symbol, detail: asset.name }, holding, value);
  }

  const noPrice = inScope.filter((holding) => holding.position.price === null);
  const noPriceSymbols = [...new Map(noPrice.map((holding) => [holding.position.asset.id, holding.position.asset.symbol])).values()];
  const assetGroup = toGroup(byAsset, false);
  // Each row of a class gets the symbols of its assets, in the sequence of the list by asset. The
  // user and the agent then see which assets a class holds.
  const classOf = new Map(inScope.map((holding) => [holding.position.asset.id, classKey(holding.position)]));
  const classGroup = toGroup(byClass, false);
  const classRows = classGroup.rows.map((row) => ({
    ...row,
    detail: assetGroup.rows.filter((asset) => classOf.get(asset.key) === row.key).map((asset) => asset.label).join(", "),
  }));
  return {
    currency: portfolio.currency,
    asOf: portfolio.asOf,
    basis,
    scope: account ? { accountId: account.id, accountName: account.name, platformName: account.platform.name } : null,
    total: toAmount(sum(inScope.map((holding) => valueOf(holding, basis)))),
    positions: assetGroup.rows.length,
    byClass: { rows: classRows, other: classGroup.other },
    byAsset: assetGroup,
    byAccount: toGroup(byAccount, true),
    byPlatform: toGroup(byPlatform, true),
    unpriced:
      noPrice.length === 0
        ? null
        : { count: noPriceSymbols.length, symbols: noPriceSymbols.sort(compareText), invested: toAmount(sum(noPrice.map(investedOf))) },
    unassigned: all
      .filter((holding) => holding.accountId === null)
      .map((holding) => holding.position.asset.symbol)
      .sort(compareText),
    stale: basis === "MARKET" && inScope.some((holding) => holding.position.price !== null && holding.position.priceStale),
  };
}

// The allocation of the portfolio of the actor. The input is checked before the read of the
// portfolio, which can call the price provider.
export async function getAllocation(deps: Deps, actor: Actor, input: AllocationInput = {}): Promise<Allocation> {
  const accounts = await listAccounts(deps, actor);
  checkInput(accounts, input);
  return computeAllocation(await getPortfolio(deps, actor), accounts, input);
}
