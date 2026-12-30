import { describe, expect, it } from 'vitest';
import { createLogger } from '../src/utils/logger.js';

function capture() {
  const lines: string[] = [];
  return {
    lines,
    sink: { write: (chunk: string): boolean => { lines.push(chunk); return true; } },
  };
}

describe('createLogger', () => {
  it('writes structured JSON lines and respects level filtering', () => {
    const out = capture();
    const err = capture();
    const logger = createLogger('info', { stdout: out.sink, stderr: err.sink });

    logger.debug('hidden');
    logger.info('server started', { requestId: 'req-1', port: 3001 });
    logger.warn('slow query', { durationMs: 900 });
    logger.error('failed', { code: 'INTERNAL_ERROR' });

    expect(out.lines).toHaveLength(1);
    expect(err.lines).toHaveLength(2);
    const entry = JSON.parse(out.lines[0] ?? '{}') as Record<string, unknown>;
    expect(entry).toMatchObject({ level: 'info', message: 'server started', port: 3001, requestId: 'req-1' });
    expect(typeof entry.timestamp).toBe('string');
  });

  it('redacts sensitive keys including nested ones', () => {
    const out = capture();
    createLogger('debug', { stdout: out.sink }).info('config', {
      OPENAI_API_KEY: 'should-not-appear',
      nested: { Authorization: 'Bearer should-not-appear', safe: 'ok' },
    });
    const line = out.lines[0] ?? '';
    expect(line).not.toContain('should-not-appear');
    expect(line).toContain('[REDACTED]');
    expect(line).toContain('"safe":"ok"');
  });
});
