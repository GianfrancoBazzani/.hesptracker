import { describe, expect, it } from "vitest";
import { computePositions, sortForPositions, type PositionInput, type PositionState } from "@/core/positions";

const t1 = "2026-12-01T10:00:00.000Z";
const t2 = "2026-12-02T10:00:00.000Z";
const t3 = "2026-12-03T10:00:00.000Z";
const t4 = "2026-12-04T10:00:00.000Z";
const t5 = "2026-12-05T10:00:00.000Z";

function operation(
  type: "BUY" | "SELL",
  quantity: string,
  unitPrice: string,
  fee: string,
  executedAt: string,
  accountId = "acc1",
  assetId = "btc",
): PositionInput {
  return { assetId, accountId, type, quantity, unitPrice, fee, executedAt };
}

const buy = (q: string, p: string, f: string, at: string, accountId?: string, assetId?: string) =>
  operation("BUY", q, p, f, at, accountId, assetId);
const sell = (q: string, p: string, f: string, at: string, accountId?: string, assetId?: string) =>
  operation("SELL", q, p, f, at, accountId, assetId);

// The position of a list of operations of one asset.
function one(operations: PositionInput[]): PositionState {
  const positions = computePositions(operations);
  expect(positions).toHaveLength(1);
  return positions[0];
}

// A fixed permutation for each seed (Fisher–Yates with a small linear congruential generator),
// so that a failure can be repeated.
function shuffle<T>(items: T[], seed: number): T[] {
  const out = [...items];
  let state = seed;
  for (let i = out.length - 1; i > 0; i--) {
    state = (state * 1103515245 + 12345) % 2147483648;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const A = [buy("2", "30000", "10", t1), buy("1", "36000", "5", t2), sell("1", "40000", "8", t3)];
const B = [...A, sell("2", "35000", "0", t4), buy("1", "20000", "0", t5)];
const C = [buy("1", "100", "0", t1), sell("3", "150", "3", t2)];

describe("computePositions", () => {
  it("adds the fee to the cost and keeps the average cost on a partial sale", () => {
    // cost 2 × 30000 + 10 = 60010, then + 1 × 36000 + 5 = 96015 for 3; average 96015 ÷ 3 = 32005.
    // realized 1 × 40000 − 8 − 1 × 32005 = 7987; the quantity is 2, invested 2 × 32005 = 64010.
    expect(one(A)).toMatchObject({
      quantity: "2",
      averageCost: "32005",
      invested: "64010",
      realized: "7987",
      historyIncomplete: false,
    });
  });

  it("sets the average cost to 0 after a full sale, and a new purchase starts a new average", () => {
    // 2 × 35000 − 0 − 2 × 32005 = 70000 − 64010 = 5990; 7987 + 5990 = 13977.
    expect(one([...A, sell("2", "35000", "0", t4)])).toMatchObject({
      quantity: "0",
      averageCost: "0",
      invested: "0",
      realized: "13977",
    });
    expect(one(B)).toMatchObject({ quantity: "1", averageCost: "20000", invested: "20000", realized: "13977" });
  });

  it("realizes only the covered quantity of a sale of more than the held quantity, and the flag stays", () => {
    // covered quantity 1 of 3: 1 × 150 − 3 × 1 ÷ 3 − 1 × 100 = 150 − 1 − 100 = 49.
    expect(one(C)).toMatchObject({
      quantity: "0",
      averageCost: "0",
      invested: "0",
      realized: "49",
      historyIncomplete: true,
      byAccount: [{ accountId: "acc1", quantity: "0" }],
    });
    expect(one([...C, buy("2", "200", "0", t3)])).toMatchObject({
      quantity: "2",
      averageCost: "200",
      realized: "49",
      historyIncomplete: true,
    });
  });

  it("sets the quantity of each account to 0 after a sale of more than the held quantity", () => {
    // accA holds 1, accB holds 2; accB sells 4 of the 3 held: each account is 0.
    const position = one([buy("1", "100", "0", t1, "accA"), buy("2", "100", "0", t1, "accB"), sell("4", "100", "0", t2, "accB")]);
    expect(position).toMatchObject({ quantity: "0", historyIncomplete: true });
    expect(position.byAccount).toEqual([
      { accountId: "accA", quantity: "0" },
      { accountId: "accB", quantity: "0" },
    ]);
  });

  it("puts a BUY before a SELL at the same time", () => {
    // BUY 1 at 100, then SELL 1 at 110: realized 110 − 0 − 100 = 10; the sale is covered.
    const Dd = [sell("1", "110", "0", t1), buy("1", "100", "0", t1)];
    expect(one(Dd)).toMatchObject({ quantity: "0", realized: "10", historyIncomplete: false });
  });

  it("adds decimals exactly", () => {
    expect(one([buy("0.1", "1", "0", t1), buy("0.2", "1", "0", t2)]).quantity).toBe("0.3");
  });

  it("adds the accounts into one position and gives the quantity of each account", () => {
    // cost 100 + 200 = 300 for 2: average 150.
    const two = one([buy("1", "100", "0", t1, "accA"), buy("1", "200", "0", t2, "accB")]);
    expect(two).toMatchObject({ quantity: "2", averageCost: "150" });
    expect(two.byAccount).toEqual([
      { accountId: "accA", quantity: "1" },
      { accountId: "accB", quantity: "1" },
    ]);
  });

  it("lets the quantity of an account go below 0 when a different account holds the asset", () => {
    // accA buys 1 at 100; accB sells 1 at 120: the position covers the sale; realized 120 − 100 = 20.
    const position = one([buy("1", "100", "0", t1, "accA"), sell("1", "120", "0", t2, "accB")]);
    expect(position).toMatchObject({ quantity: "0", realized: "20", historyIncomplete: false });
    expect(position.byAccount).toEqual([
      { accountId: "accA", quantity: "1" },
      { accountId: "accB", quantity: "-1" },
    ]);
  });

  it("gives the same result for any sequence of the input", () => {
    expect(computePositions(shuffle(B, 7))).toEqual(computePositions(B));

    const mixed = [
      ...B,
      buy("3", "2000", "1", t1, "accB", "eth"),
      sell("1", "2500", "0", t2, "accA", "eth"),
      buy("1", "100", "0", t3, "accB"),
      sell("1", "39000", "2", t3, "accB"),
      // Two sales at the same time, and only one is covered: the sequence changes the result.
      // The fixed tie-break puts the lower unit price first: 1 × 100 − 0 − 1 × 50 = 50, then 0 held.
      buy("1", "50", "0", t1, "accA", "sol"),
      sell("1", "200", "0", t2, "accA", "sol"),
      sell("1", "100", "0", t2, "accA", "sol"),
    ];
    const expected = computePositions(mixed);
    expect(expected.map((p) => p.assetId)).toEqual(["btc", "eth", "sol"]);
    expect(expected[2]).toMatchObject({ quantity: "0", realized: "50", historyIncomplete: true });
    for (const seed of [1, 2, 3, 42, 1000]) {
      expect(computePositions(shuffle(mixed, seed))).toEqual(expected);
    }
    expect(computePositions([...mixed].reverse())).toEqual(expected);
  });
});

describe("sortForPositions", () => {
  it("sorts by the execution time, with the offset taken into account, then a BUY before a SELL", () => {
    const late = buy("1", "1", "0", "2026-12-01T10:30:00.000Z");
    const early = sell("1", "1", "0", "2026-12-01T11:00:00+01:00"); // 10:00 UTC
    const earlyBuy = buy("2", "1", "0", "2026-12-01T10:00:00.000Z");
    expect(sortForPositions([late, early, earlyBuy])).toEqual([earlyBuy, early, late]);
  });
});
