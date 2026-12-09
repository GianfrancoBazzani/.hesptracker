import { describe, expect, it } from "vitest";
import { D, parseAmount, toAmount } from "@/core/decimal";

describe("toAmount", () => {
  it("adds exactly, where the number type gives 0.30000000000000004", () => {
    expect(toAmount(D("0.1").plus(D("0.2")))).toBe("0.3");
  });

  it("rounds to 18 decimals, half up, with no trailing zeros", () => {
    // 100 / 3 at 40 significant digits is 33.33…3 (38 decimals); × 3 it is 99.99…9 (38 decimals),
    // which rounds up to 100.000000000000000000 at 18 decimals.
    expect(toAmount(D("100").div(D("3")).times(D("3")))).toBe("100");
    expect(toAmount(D("100").div(D("3")))).toBe("33.333333333333333333");
    // The 19th decimal is 5: half up gives …1 at the 18th decimal; for a negative value, away from zero.
    expect(toAmount(D("0.0000000000000000005"))).toBe("0.000000000000000001");
    expect(toAmount(D("-0.0000000000000000005"))).toBe("-0.000000000000000001");
    expect(toAmount(D("0.0000000000000000004"))).toBe("0");
  });

  it("writes no exponent and no negative zero", () => {
    expect(toAmount(D("0.00000001"))).toBe("0.00000001"); // decimal.js writes 1e-8 by default
    expect(toAmount(D("1").times(D("1e25")))).toBe("10000000000000000000000000");
    expect(toAmount(D("-0.0000000000000000004"))).toBe("0");
    expect(toAmount(D("5").minus(D("5")).negated())).toBe("0");
  });
});

describe("parseAmount", () => {
  it("gives the normalized amount", () => {
    expect(parseAmount("1.50", "positive")).toBe("1.5");
    expect(parseAmount("007", "positive")).toBe("7");
    expect(parseAmount("0.000000000000000001", "positive")).toBe("0.000000000000000001");
  });

  it("refuses an exponent, a sign, zero, a space, a comma, NaN, an empty text, a non-text, and more than 18 decimals", () => {
    for (const bad of ["1e3", "-1", "0", " 1", "1,5", "NaN", "", 5, null, "1." + "1".repeat(19)])
      expect(parseAmount(bad, "positive")).toBeNull();
    for (const bad of ["+1", "1.", ".5", "1 ", "Infinity", "0.000", "1".repeat(19), undefined])
      expect(parseAmount(bad, "positive")).toBeNull();
  });

  it("accepts zero only for the rule nonNegative", () => {
    expect(parseAmount("0", "nonNegative")).toBe("0");
    expect(parseAmount("0.00", "nonNegative")).toBe("0");
    expect(parseAmount("-1", "nonNegative")).toBeNull();
  });
});
