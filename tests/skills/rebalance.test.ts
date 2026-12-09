import { describe, expect, it } from "vitest";
import { rebalance } from "../../skills/hesptracker-portfolio-audit/rebalance.mjs";

// The portfolio of the tests: the values of get_allocation and the prices of get_portfolio.
// Total 20000.00. The expected values are worked out by hand, not by the code:
// target value = 20000 × target / 100; amount = |target value − value|; units = amount / price.
const assets = [
  { symbol: "VWCE.DE", value: "12040.00", price: "140.00", target: "75" },
  { symbol: "AGGH.MI", value: "1560.00", price: "5.20", target: "10" },
  { symbol: "BTC", value: "4880.00", price: "80000", target: "10" },
  { symbol: "ETH", value: "1520.00", price: "3040", target: "5" },
];

const row = (result: ReturnType<typeof rebalance>, symbol: string) => result.rows.find((r) => r.symbol === symbol);

describe("rebalance", () => {
  it("gives the buys and the sales that bring each asset to its target", () => {
    const result = rebalance({ currency: "EUR", assets });

    expect(result.total).toBe("20000.00");
    expect(row(result, "VWCE.DE")).toMatchObject({ weightNow: "60.20", targetValue: "15000.00", operation: "BUY", amount: "2960.00", units: "21.14285714" });
    expect(row(result, "AGGH.MI")).toMatchObject({ weightNow: "7.80", targetValue: "2000.00", operation: "BUY", amount: "440.00", units: "84.61538461" });
    expect(row(result, "BTC")).toMatchObject({ weightNow: "24.40", targetValue: "2000.00", operation: "SELL", amount: "2880.00", units: "0.036" });
    expect(row(result, "ETH")).toMatchObject({ weightNow: "7.60", targetValue: "1000.00", operation: "SELL", amount: "520.00", units: "0.17105263" });
  });

  it("with no sale, puts the new money only in the assets below their target, in the part of each one that is missing", () => {
    // New total 20500. Missing: VWCE.DE 15375 − 12040 = 3335, AGGH.MI 2050 − 1560 = 490; 3825 in all.
    // VWCE.DE: 500 × 3335 / 3825 = 435.947… → 435.95. AGGH.MI: 500 × 490 / 3825 = 64.052… → 64.05.
    const result = rebalance({ currency: "EUR", cash: "500", mode: "NO_SELL", assets });

    expect(result.total).toBe("20500.00");
    expect(row(result, "VWCE.DE")).toMatchObject({ operation: "BUY", amount: "435.95", units: "3.11392857" });
    expect(row(result, "AGGH.MI")).toMatchObject({ operation: "BUY", amount: "64.05", units: "12.31730769" });
    expect(row(result, "BTC")).toMatchObject({ operation: "NONE", amount: "0.00" });
    expect(row(result, "ETH")).toMatchObject({ operation: "NONE", amount: "0.00" });
  });

  it("with no sale, the buys add up to the new money exactly", () => {
    // 100 split by 1/3 and 2/3: 33.333… and 66.666… round to 33.33 and 66.67.
    const result = rebalance({
      currency: "EUR",
      cash: "100",
      mode: "NO_SELL",
      assets: [
        { symbol: "A", value: "0", price: "1", target: "50" },
        { symbol: "B", value: "50", price: "1", target: "50" },
      ],
    });
    // New total 150. Missing: A 75, B 25. A: 100 × 75 / 100 = 75.00. B: 25.00.
    expect(row(result, "A")?.amount).toBe("75.00");
    expect(row(result, "B")?.amount).toBe("25.00");

    const thirds = rebalance({
      currency: "EUR",
      cash: "100",
      mode: "NO_SELL",
      assets: [
        { symbol: "A", value: "0", price: "1", target: "30" },
        { symbol: "B", value: "0", price: "1", target: "60" },
        { symbol: "C", value: "1000", price: "1", target: "10" },
      ],
    });
    // New total 1100. Missing: A 330, B 660; 990 in all. A: 100 × 330 / 990 = 33.33…, B: 66.66…
    // The rounded buys 33.33 and 66.67 add up to 100.00.
    expect(row(thirds, "A")?.amount).toBe("33.33");
    expect(row(thirds, "B")?.amount).toBe("66.67");
  });

  it("gives no units for an asset with no price", () => {
    const result = rebalance({
      currency: "EUR",
      assets: [
        { symbol: "VWCE.DE", value: "1000", price: "100", target: "50" },
        { symbol: "NEW", value: "0", price: null, target: "50" },
      ],
    });
    expect(row(result, "NEW")).toMatchObject({ operation: "BUY", amount: "500.00", units: null });
  });

  it("gives an asset with a fixed amount that amount, and splits the rest by the target weights", () => {
    // A reserve of 10000 for a house. The rest, 20000 − 10000 = 10000, keeps the targets 75 / 10 / 10 / 5:
    // VWCE.DE 7500 (sell 4540), AGGH.MI 1000 (sell 560), BTC 1000 (sell 3880), ETH 500 (sell 1020).
    const result = rebalance({
      currency: "EUR",
      assets: [...assets, { symbol: "XEON.DE", value: "0", price: null, amount: "10000" }],
    });

    expect(row(result, "XEON.DE")).toMatchObject({ target: null, fixedAmount: "10000.00", targetValue: "10000.00", operation: "BUY", amount: "10000.00", units: null });
    expect(row(result, "VWCE.DE")).toMatchObject({ target: "75", targetValue: "7500.00", operation: "SELL", amount: "4540.00", units: "32.42857142" });
    expect(row(result, "AGGH.MI")).toMatchObject({ targetValue: "1000.00", operation: "SELL", amount: "560.00", units: "107.69230769" });
    expect(row(result, "BTC")).toMatchObject({ targetValue: "1000.00", operation: "SELL", amount: "3880.00", units: "0.0485" });
    expect(row(result, "ETH")).toMatchObject({ targetValue: "500.00", operation: "SELL", amount: "1020.00", units: "0.33552631" });
  });

  it("with no sale, gives no new money to an asset with a fixed amount", () => {
    // The contribution goes to the assets with a target weight only: their values 20000 + 500 = 20500, the
    // same split as with no fixed amount: VWCE.DE 435.95, AGGH.MI 64.05.
    const result = rebalance({
      currency: "EUR",
      cash: "500",
      mode: "NO_SELL",
      assets: [...assets, { symbol: "XEON.DE", value: "0", price: null, amount: "10000" }],
    });

    expect(row(result, "XEON.DE")).toMatchObject({ fixedAmount: "10000.00", operation: "NONE", amount: "0.00" });
    expect(row(result, "VWCE.DE")).toMatchObject({ targetValue: "15375.00", operation: "BUY", amount: "435.95" });
    expect(row(result, "AGGH.MI")).toMatchObject({ targetValue: "2050.00", operation: "BUY", amount: "64.05" });
  });

  it("refuses fixed amounts that are more than the total", () => {
    expect(() =>
      rebalance({ currency: "EUR", assets: [...assets, { symbol: "XEON.DE", value: "0", price: null, amount: "30000" }] }),
    ).toThrow(/more than the total/);
  });

  it("refuses an asset with both a target weight and a fixed amount", () => {
    expect(() =>
      rebalance({ currency: "EUR", assets: [...assets, { symbol: "XEON.DE", value: "0", price: null, target: "0", amount: "1000" }] }),
    ).toThrow(/target or an amount/);
  });

  it("refuses targets that do not add up to 100", () => {
    expect(() => rebalance({ currency: "EUR", assets: assets.map((a) => ({ ...a, target: "20" })) })).toThrow(/100/);
  });

  it("refuses an amount that is not a decimal string", () => {
    expect(() => rebalance({ currency: "EUR", assets: [{ symbol: "A", value: "1e3", price: "1", target: "100" }] })).toThrow(/decimal/);
  });
});
