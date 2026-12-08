import { describe, expect, it } from "vitest";
import { dayAfter, dayBefore, localDay, parseInstant, utcDay } from "@/core/time";

describe("parseInstant", () => {
  it("gives the UTC ISO text of a time with an offset", () => {
    expect(parseInstant("2026-12-08T10:00:00+01:00")).toBe("2026-12-08T09:00:00.000Z");
    expect(parseInstant("2026-12-08T10:00:00Z")).toBe("2026-12-08T10:00:00.000Z");
    expect(parseInstant("2026-12-08T10:00Z")).toBe("2026-12-08T10:00:00.000Z");
    expect(parseInstant("2026-12-08T10:00:00.25-05:30")).toBe("2026-12-08T15:30:00.250Z");
    expect(parseInstant("2026-12-08T00:30:00+01:00")).toBe("2026-12-07T23:30:00.000Z"); // the day before in UTC
  });

  it("refuses a time without an offset, a date that does not exist, and a text that is not ISO 8601", () => {
    expect(parseInstant("2026-12-08T10:00:00")).toBeNull();
    for (const bad of [
      "2026-02-30T10:00:00Z",
      "2026-13-01T10:00:00Z",
      "2026-12-08T24:00:00Z",
      "2026-12-08T10:60:00Z",
      "2026-12-08T10:00:00+0100",
      "2026-12-08 10:00:00Z",
      "2026-12-08",
      "Tue, 08 Dec 2026 10:00:00 GMT",
      "",
      1765188000000,
      null,
    ])
      expect(parseInstant(bad)).toBeNull();
  });

  it("accepts the 29th of February only in a leap year", () => {
    expect(parseInstant("2028-02-29T12:00:00Z")).toBe("2028-02-29T12:00:00.000Z");
    expect(parseInstant("2026-02-29T12:00:00Z")).toBeNull();
  });
});

describe("days", () => {
  it("gives the local day in the time zone of the user, or the UTC day for a null zone", () => {
    expect(localDay("2026-12-08T23:30:00.000Z", "Europe/Madrid")).toBe("2026-12-09");
    expect(localDay("2026-12-08T23:30:00.000Z", null)).toBe("2026-12-08");
    expect(localDay("2026-12-08T03:00:00.000Z", "America/Lima")).toBe("2026-12-07");
  });

  it("gives the UTC day, the day before, and the day after", () => {
    expect(utcDay("2026-12-08T23:30:00.000Z")).toBe("2026-12-08");
    expect(dayBefore("2026-03-01")).toBe("2026-02-28");
    expect(dayBefore("2028-03-01")).toBe("2028-02-29");
    expect(dayBefore("2027-01-01")).toBe("2026-12-31");
    expect(dayAfter("2028-02-28")).toBe("2028-02-29");
    expect(dayAfter("2026-12-31")).toBe("2027-01-01");
  });
});
