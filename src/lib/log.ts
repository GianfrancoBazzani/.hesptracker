// stub: plan 1 replaces this file (createLogger of plan 1, Task 1).
import type { Logger } from "@/core";

export function createLogger(requestId: string, sink: (line: string) => void = console.log): Logger {
  const write = (level: string, message: string, fields?: Record<string, unknown>) =>
    sink(JSON.stringify({ level, requestId, message, ...fields }));
  return { info: (m, f) => write("info", m, f), error: (m, f) => write("error", m, f) };
}
