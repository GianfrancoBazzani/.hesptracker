import { describe, expect, it } from "vitest";
import { isAllowed } from "@/lib/allowlist";

// A user who is not in the list must not register (spec 10).
describe("isAllowed", () => {
  it("lets all users register when the list is empty", () => {
    expect(isAllowed("ana", [])).toBe(true);
  });

  it("compares the GitHub login without case", () => {
    expect(isAllowed("Ana", ["ana", "bob"])).toBe(true);
  });

  it("refuses a login that is not in the list", () => {
    expect(isAllowed("eve", ["ana", "bob"])).toBe(false);
  });

  it("refuses a user with no login when the list is not empty", () => {
    expect(isAllowed(undefined, ["ana"])).toBe(false);
  });
});
