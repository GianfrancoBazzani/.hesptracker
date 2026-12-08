import { expect, test } from "vitest";
import { runAction } from "@/app/actions/run-action";
import { CoreError } from "@/core";
import { createLogger } from "@/lib/log";

test("runAction gives the code of the core, and no detail of an unknown error", async () => {
  const lines: string[] = [];
  const log = createLogger("t", (line) => lines.push(line));
  expect(await runAction(async () => 7, log)).toEqual({ ok: true, data: 7 });
  expect(await runAction(async () => { throw new CoreError("NOTHING_TO_UNDO", "This change is already undone."); }, log))
    .toEqual({ ok: false, code: "NOTHING_TO_UNDO", message: "This change is already undone." });
  const r = await runAction(async () => { throw new Error("SQLITE_ERROR: no such column secret_x"); }, log);
  expect(r).toEqual({ ok: false, code: "INTERNAL", message: "Something went wrong." });
  expect(lines.join("\n")).toContain("SQLITE_ERROR");
});
