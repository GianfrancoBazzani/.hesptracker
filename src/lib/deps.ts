// stub: plan 1 replaces this file. No database and no price provider until plan 1.
import type { Deps } from "@/core";
import { createLogger } from "./log";

export function getDeps(requestId: string = crypto.randomUUID()): Deps {
  return { db: null, prices: null, now: () => new Date(), log: createLogger(requestId) };
}
