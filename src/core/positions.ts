// The positions: the quantity, the average cost, and the results of each asset, calculated from the
// operations (spec 6.6). Pure functions: no database, no clock. The caller gives only the operations
// that are not voided, all in the base currency of the user.
import { D, toAmount, type Amount, type Decimal } from "./decimal";

export type PositionInput = {
  assetId: string;
  accountId: string;
  type: "BUY" | "SELL";
  quantity: Amount;
  unitPrice: Amount;
  fee: Amount;
  executedAt: string;
};

export type PositionState = {
  assetId: string;
  quantity: Amount;
  averageCost: Amount;
  invested: Amount;
  realized: Amount;
  historyIncomplete: boolean; // a sale was larger than the held quantity; the flag stays
  byAccount: { accountId: string; quantity: Amount }[];
};

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// The sequence of the calculation: the execution time, then a BUY before a SELL at the same time
// (spec 6.6). The other fields break each remaining tie, so that any input sequence gives the same
// sequence. The held-quantity check of a write uses this function too.
export function sortForPositions(operations: PositionInput[]): PositionInput[] {
  return [...operations].sort(
    (a, b) =>
      Date.parse(a.executedAt) - Date.parse(b.executedAt) ||
      (a.type === b.type ? 0 : a.type === "BUY" ? -1 : 1) ||
      compareText(a.assetId, b.assetId) ||
      compareText(a.accountId, b.accountId) ||
      D(a.quantity).comparedTo(D(b.quantity)) ||
      D(a.unitPrice).comparedTo(D(b.unitPrice)) ||
      D(a.fee).comparedTo(D(b.fee)) ||
      compareText(a.executedAt, b.executedAt),
  );
}

type Running = {
  quantity: Decimal;
  cost: Decimal; // the total cost of the held quantity; the average cost is cost ÷ quantity
  realized: Decimal;
  historyIncomplete: boolean;
  byAccount: Map<string, Decimal>;
};

function averageCost(state: Running): Decimal {
  return state.quantity.isZero() ? D("0") : state.cost.div(state.quantity);
}

function apply(state: Running, op: PositionInput): void {
  const quantity = D(op.quantity);
  const unitPrice = D(op.unitPrice);
  const fee = D(op.fee);
  const accountQuantity = state.byAccount.get(op.accountId) ?? D("0");

  if (op.type === "BUY") {
    state.quantity = state.quantity.plus(quantity);
    state.cost = state.cost.plus(quantity.times(unitPrice)).plus(fee);
    state.byAccount.set(op.accountId, accountQuantity.plus(quantity));
    return;
  }

  const held = state.quantity;
  const average = averageCost(state);
  if (quantity.lte(held)) {
    // realized += q × unitPrice − fee − q × averageCost; the average cost stays.
    state.realized = state.realized.plus(quantity.times(unitPrice)).minus(fee).minus(quantity.times(average));
    state.quantity = held.minus(quantity);
    state.cost = state.quantity.isZero() ? D("0") : state.quantity.times(average);
    // A different account can hold the asset: the quantity of this account can go below 0.
    state.byAccount.set(op.accountId, accountQuantity.minus(quantity));
    return;
  }

  // A sale of more than the held quantity: only the held quantity h has a known cost, and it takes
  // its share h ÷ q of the fee. realized += h × unitPrice − fee × h ÷ q − h × averageCost.
  state.realized = state.realized
    .plus(held.times(unitPrice))
    .minus(fee.times(held).div(quantity))
    .minus(held.times(average));
  state.quantity = D("0");
  state.cost = D("0");
  state.historyIncomplete = true;
  state.byAccount.set(op.accountId, D("0"));
  for (const accountId of state.byAccount.keys()) state.byAccount.set(accountId, D("0"));
}

// One position for each asset, with the operations of all the accounts. The result is sorted by the
// asset id, and the accounts of each position by the account id.
export function computePositions(operations: PositionInput[]): PositionState[] {
  const states = new Map<string, Running>();
  for (const op of sortForPositions(operations)) {
    let state = states.get(op.assetId);
    if (!state) {
      state = { quantity: D("0"), cost: D("0"), realized: D("0"), historyIncomplete: false, byAccount: new Map() };
      states.set(op.assetId, state);
    }
    apply(state, op);
  }

  return [...states.entries()]
    .sort(([a], [b]) => compareText(a, b))
    .map(([assetId, state]) => {
      const average = averageCost(state);
      return {
        assetId,
        quantity: toAmount(state.quantity),
        averageCost: toAmount(average),
        invested: toAmount(state.quantity.times(average)),
        realized: toAmount(state.realized),
        historyIncomplete: state.historyIncomplete,
        byAccount: [...state.byAccount.entries()]
          .sort(([a], [b]) => compareText(a, b))
          .map(([accountId, quantity]) => ({ accountId, quantity: toAmount(quantity) })),
      };
    });
}
