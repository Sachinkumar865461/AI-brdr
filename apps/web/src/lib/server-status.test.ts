import { describe, expect, it, vi } from 'vitest';
import {
  createCheckingStatus,
  DEFAULT_API_BASE_URL,
  getServerStatus,
  type ServerStatusState,
} from './server-status';

const HEALTH = {
  status: 'ok',
  service: 'ai-brdr-server',
  version: '0.1.0',
  uptimeSeconds: 42,
  timestamp: '2026-12-28T16:00:00.000Z',
};
const READY = { status: 'ready', database: 'ok' };
const DEGRADED = { status: 'degraded', database: 'error' };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockFetch(handler: (url: string) => Promise<Response>): {
  fetchImpl: typeof fetch;
  calls: string[];
} {
  const calls: string[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    return await handler(url);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

function requireStatus<T extends ServerStatusState['status']>(
  state: ServerStatusState,
  expected: T,
): Extract<ServerStatusState, { status: T }> {
  if (state.status !== expected) {
    throw new Error(`Expected status "${expected}", got "${state.status}"`);
  }
  return state as Extract<ServerStatusState, { status: T }>;
}

describe('getServerStatus', () => {
  it('returns connected from real health and readiness responses', async () => {
    const { fetchImpl, calls } = mockFetch(async (url) => {
      if (url.endsWith('/api/health')) return jsonResponse(HEALTH);
      if (url.endsWith('/api/health/ready')) return jsonResponse(READY);
      return jsonResponse({}, 404);
    });

    const state = requireStatus(await getServerStatus({ baseUrl: 'http://127.0.0.1:3001/', fetchImpl }), 'connected');
    expect(calls).toEqual(['http://127.0.0.1:3001/api/health', 'http://127.0.0.1:3001/api/health/ready']);
    expect(state.health.version).toBe('0.1.0');
    expect(state.health.uptimeSeconds).toBe(42);
    expect(state.readiness.database).toBe('ok');
    expect(state.checkedAt).toBeTruthy();
  });

  it('returns degraded when readiness reports HTTP 503 database error', async () => {
    const { fetchImpl } = mockFetch(async (url) =>
      url.endsWith('/api/health/ready') ? jsonResponse(DEGRADED, 503) : jsonResponse(HEALTH),
    );

    const state = requireStatus(await getServerStatus({ fetchImpl }), 'degraded');
    expect(state.readiness.database).toBe('error');
    expect(state.reason).toContain('503');
  });

  it('returns offline with network failureKind when fetch rejects', async () => {
    const { fetchImpl } = mockFetch(async () => {
      throw new TypeError('fetch failed');
    });

    const state = requireStatus(await getServerStatus({ fetchImpl }), 'offline');
    expect(state.failureKind).toBe('network');
    expect(state.reason).toContain('fetch failed');
  });

  it('returns offline with timeout failureKind when a request hangs', async () => {
    const { fetchImpl } = mockFetch(async () => await new Promise<Response>(() => {}));

    const state = requireStatus(await getServerStatus({ fetchImpl, timeoutMs: 20 }), 'offline');
    expect(state.failureKind).toBe('timeout');
    expect(state.reason).toContain('timed out');
  });

  it('returns offline with invalid-response failureKind for malformed JSON', async () => {
    const { fetchImpl } = mockFetch(
      async () => new Response('{not-json', { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );

    const state = requireStatus(await getServerStatus({ fetchImpl }), 'offline');
    expect(state.failureKind).toBe('invalid-response');
    expect(state.reason).toContain('JSON');
  });

  it('returns offline with invalid-response failureKind for schema mismatch', async () => {
    const { fetchImpl } = mockFetch(async () => jsonResponse({ status: 'ok', service: 'unknown-service' }));

    const state = requireStatus(await getServerStatus({ fetchImpl }), 'offline');
    expect(state.failureKind).toBe('invalid-response');
    expect(state.reason).toContain('/api/health');
  });

  it('rejects a readiness body that contradicts its HTTP status', async () => {
    const { fetchImpl } = mockFetch(async (url) =>
      url.endsWith('/api/health/ready') ? jsonResponse(DEGRADED, 200) : jsonResponse(HEALTH),
    );

    const state = requireStatus(await getServerStatus({ fetchImpl }), 'offline');
    expect(state.failureKind).toBe('invalid-response');
    expect(state.reason).toContain('does not match');
  });

  it('reports structured backend HTTP errors without inventing status', async () => {
    const { fetchImpl } = mockFetch(async () =>
      jsonResponse(
        { error: { code: 'SERVICE_UNAVAILABLE', message: 'Service unavailable', requestId: 'req-1' } },
        503,
      ),
    );

    const state = requireStatus(await getServerStatus({ fetchImpl }), 'offline');
    expect(state.failureKind).toBe('http-error');
    expect(state.reason).toContain('SERVICE_UNAVAILABLE');
  });

  it('creates an honest initial checking state using the default base URL', () => {
    const state = createCheckingStatus();
    expect(state.status).toBe('checking');
    expect(state.baseUrl).toBe(DEFAULT_API_BASE_URL);
    expect(Number.isNaN(Date.parse(state.checkedAt))).toBe(false);
  });
});
