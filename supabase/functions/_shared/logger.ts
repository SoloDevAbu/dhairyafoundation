const SENSITIVE_KEY_PATTERN =
  /authorization|apikey|api_key|secret|password|token|private_key|signature/i;

export type LogLevel = "info" | "warn" | "error";

export interface LogEntry {
  level: LogLevel;
  timestamp: string;
  request_id: string;
  event: string;
  [key: string]: unknown;
}

/**
 * Recursively redacts sensitive keys before structured log serialization.
 */
export function redactSensitiveData(
  value: unknown,
  seen: WeakSet<object> = new WeakSet(),
): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value !== "object") {
    return value;
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
    };
  }

  if (seen.has(value)) {
    return "[Circular]";
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, seen));
  }

  const output: Record<string, unknown> = {};
  for (const [key, entryValue] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      output[key] = "[REDACTED]";
    } else {
      output[key] = redactSensitiveData(entryValue, seen);
    }
  }
  return output;
}

export function formatLogEntry(
  level: LogLevel,
  requestId: string,
  event: string,
  meta?: Record<string, unknown>,
): string {
  const sanitizedMeta = meta
    ? (redactSensitiveData(meta) as Record<string, unknown>)
    : {};

  const payload: LogEntry = {
    ...sanitizedMeta,
    level,
    timestamp: new Date().toISOString(),
    request_id: requestId,
    event,
  };

  return JSON.stringify(payload);
}

export interface EdgeLogger {
  info: (event: string, meta?: Record<string, unknown>) => void;
  warn: (event: string, meta?: Record<string, unknown>) => void;
  error: (event: string, meta?: Record<string, unknown>) => void;
}

export function createLogger(
  requestId: string,
  sink: (level: LogLevel, line: string) => void = (level, line) => {
    if (level === "error") {
      console.error(line);
    } else if (level === "warn") {
      console.warn(line);
    } else {
      console.info(line);
    }
  },
): EdgeLogger {
  return {
    info: (event, meta) =>
      sink("info", formatLogEntry("info", requestId, event, meta)),
    warn: (event, meta) =>
      sink("warn", formatLogEntry("warn", requestId, event, meta)),
    error: (event, meta) =>
      sink("error", formatLogEntry("error", requestId, event, meta)),
  };
}
