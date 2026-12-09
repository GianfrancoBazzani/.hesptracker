import type { ActionResult } from "@/components/display";
import { CoreError, type Logger } from "@/core";

// One core call of an action. A CoreError gives its code and message; another error gives no detail to the browser.
export async function runAction<T>(fn: () => Promise<T>, log: Logger): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    if (error instanceof CoreError) return { ok: false, code: error.code, message: error.message };
    log.error("action failed", { error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) });
    return { ok: false, code: "INTERNAL", message: "Something went wrong." };
  }
}
