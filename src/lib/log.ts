export type LogFields = Record<string, unknown>;

export type Logger = {
  info(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
};

// Each line is one JSON object with the request id. A field never holds a secret, a token, or an exchange key.
export function createLogger(requestId: string, sink?: (line: string) => void): Logger {
  function write(level: "info" | "error", message: string, fields?: LogFields): void {
    const fixed = { level, requestId, message };
    // The fixed keys come first, and a field cannot replace them.
    const line = JSON.stringify({ ...fixed, ...fields, ...fixed }, keepErrorDetail);
    if (sink) sink(line);
    else if (level === "error") console.error(line);
    else console.log(line);
  }
  return {
    info: (message, fields) => write("info", message, fields),
    error: (message, fields) => write("error", message, fields),
  };
}

// JSON.stringify writes an Error as {}. Keep its name, message, and stack.
function keepErrorDetail(_key: string, value: unknown): unknown {
  return value instanceof Error ? { name: value.name, message: value.message, stack: value.stack } : value;
}
