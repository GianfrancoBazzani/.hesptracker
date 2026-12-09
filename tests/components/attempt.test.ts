import { redirect } from "next/navigation";
import { expect, test } from "vitest";
import { attempt, REQUEST_FAILED } from "@/components/display";

test("attempt turns a rejected request into a failed result", async () => {
  expect(await attempt(() => Promise.reject(new TypeError("Failed to fetch")))).toEqual({ ok: false, code: "REQUEST_FAILED", message: REQUEST_FAILED });
  expect(await attempt(async () => ({ ok: true, data: 1 }))).toEqual({ ok: true, data: 1 });
});

test("attempt lets a redirect go on to the router", async () => {
  await expect(attempt(async () => redirect("/sign-in"))).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });
});
