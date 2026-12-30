import type { LogLevel } from '../config/env.js';

export type { LogLevel };

export type LogValue = string | number | boolean | null;
export interface LogFields {
  [key: string]: LogValue | LogFields | undefined;
}

export interface LoggerSinks {
  stdout?: Pick<NodeJS.WriteStream, 'write'>;
  stderr?: Pick<NodeJS.WriteStream, 'write'>;
}

export interface Logger {
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
}

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const SENSITIVE_KEY = /(api[-_]?key|authorization|password|secret|credential|private[-_]?key|^token$)/i;
const REDACTED = '[REDACTED]';

function redact(value: LogFields, depth = 0): LogFields {
  if (depth > 4) {
    return { '[truncated]': true };
  }
  const safe: LogFields = {};
  for (const [key, field] of Object.entries(value)) {
    if (field === undefined) {
      continue;
    }
    if (SENSITIVE_KEY.test(key)) {
      safe[key] = REDACTED;
    } else if (field !== null && typeof field === 'object') {
      safe[key] = redact(field, depth + 1);
    } else {
      safe[key] = field;
    }
  }
  return safe;
}

export function createLogger(level: LogLevel, sinks: LoggerSinks = {}): Logger {
  const out = sinks.stdout ?? process.stdout;
  const err = sinks.stderr ?? process.stderr;

  const write = (entryLevel: LogLevel, message: string, fields?: LogFields): void => {
    if (LEVEL_ORDER[entryLevel] < LEVEL_ORDER[level]) {
      return;
    }
    const line = JSON.stringify({
      ...(fields ? redact(fields) : {}),
      timestamp: new Date().toISOString(),
      level: entryLevel,
      message,
    });
    const target = entryLevel === 'warn' || entryLevel === 'error' ? err : out;
    target.write(`${line}\n`);
  };

  return {
    debug: (message, fields) => write('debug', message, fields),
    info: (message, fields) => write('info', message, fields),
    warn: (message, fields) => write('warn', message, fields),
    error: (message, fields) => write('error', message, fields),
  };
}
