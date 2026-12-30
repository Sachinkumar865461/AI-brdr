import {
  ApiErrorBodySchema,
  HealthResponseSchema,
  ReadinessResponseSchema,
  type HealthResponse,
  type ReadinessResponse,
} from '@ai-brdr/shared';
import type { CoreStatus } from '@ai-brdr/ui';

export const DEFAULT_API_BASE_URL = 'http://127.0.0.1:3001';
const DEFAULT_TIMEOUT_MS = 3000;

export type ServerFailureKind = 'network' | 'timeout' | 'invalid-response' | 'http-error';

export interface ServerStatusBase {
  readonly status: CoreStatus;
  readonly baseUrl: string;
  readonly checkedAt: string;
}

export type ServerStatusState =
  | ServerStatusBase
  | (ServerStatusBase & {
      readonly status: 'connected';
      readonly health: HealthResponse;
      readonly readiness: Extract<ReadinessResponse, { status: 'ready' }>;
    })
  | (ServerStatusBase & {
      readonly status: 'degraded';
      readonly health: HealthResponse;
      readonly readiness: Extract<ReadinessResponse, { status: 'degraded' }>;
      readonly reason: string;
    })
  | (ServerStatusBase & {
      readonly status: 'offline';
      readonly failureKind: ServerFailureKind;
      readonly reason: string;
    });

export interface GetServerStatusOptions {
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

class RequestTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RequestTimeoutError';
  }
}

class InvalidResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidResponseError';
  }
}

/** Single source of truth for the local backend URL used by all API requests. */
export function resolveBaseUrl(options: GetServerStatusOptions = {}): string {
  const configured = options.baseUrl ?? (import.meta.env.VITE_API_BASE_URL as string | undefined);
  const value = configured && configured.trim().length > 0 ? configured.trim() : DEFAULT_API_BASE_URL;
  return value.replace(/\/+$/, '');
}

export function createCheckingStatus(options: GetServerStatusOptions = {}): ServerStatusState {
  return {
    status: 'checking',
    baseUrl: resolveBaseUrl(options),
    checkedAt: new Date().toISOString(),
  };
}

function describeHttpError(status: number, body: unknown): string {
  const parsed = ApiErrorBodySchema.safeParse(body);
  return parsed.success
    ? `HTTP ${status} (${parsed.data.error.code}): ${parsed.data.error.message}`
    : `HTTP ${status}`;
}

async function requestJson(
  url: string,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<{ status: number; body: unknown }> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new RequestTimeoutError(`Request timed out after ${timeoutMs} ms`));
    }, timeoutMs);
  });

  const request = (async () => {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    });
    const text = await response.text();
    let body: unknown;
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      throw new InvalidResponseError('Response was not valid JSON');
    }
    return { status: response.status, body };
  })();

  // Prevent an unhandled rejection if the timeout wins the race.
  void request.catch(() => {});

  try {
    return await Promise.race([request, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    controller.abort();
  }
}

function offline(
  baseUrl: string,
  failureKind: ServerFailureKind,
  reason: string,
  checkedAt: string,
): ServerStatusState {
  return { status: 'offline', baseUrl, failureKind, reason, checkedAt };
}

function formatIssue(error: { issues: ReadonlyArray<{ path: PropertyKey[]; message: string }> }): string {
  const first = error.issues[0];
  if (!first) return 'schema validation failed';
  return `${first.path.join('.') || '(root)'}: ${first.message}`;
}

/**
 * Queries the real local backend and returns a validated, state-tagged result.
 * Invalid responses and timeouts are reported as 'offline' with a specific failureKind;
 * no status is ever invented or simulated.
 */
export async function getServerStatus(options: GetServerStatusOptions = {}): Promise<ServerStatusState> {
  const baseUrl = resolveBaseUrl(options);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const checkedAt = new Date().toISOString();

  try {
    const healthResponse = await requestJson(`${baseUrl}/api/health`, timeoutMs, fetchImpl);
    if (healthResponse.status !== 200) {
      return offline(
        baseUrl,
        'http-error',
        describeHttpError(healthResponse.status, healthResponse.body),
        checkedAt,
      );
    }
    const health = HealthResponseSchema.safeParse(healthResponse.body);
    if (!health.success) {
      return offline(baseUrl, 'invalid-response', `Invalid /api/health payload: ${formatIssue(health.error)}`, checkedAt);
    }

    const readyResponse = await requestJson(`${baseUrl}/api/health/ready`, timeoutMs, fetchImpl);
    if (readyResponse.status !== 200 && readyResponse.status !== 503) {
      return offline(
        baseUrl,
        'http-error',
        describeHttpError(readyResponse.status, readyResponse.body),
        checkedAt,
      );
    }
    const readiness = ReadinessResponseSchema.safeParse(readyResponse.body);
    if (!readiness.success) {
      return offline(
        baseUrl,
        'invalid-response',
        `Invalid /api/health/ready payload: ${formatIssue(readiness.error)}`,
        checkedAt,
      );
    }
    if (readyResponse.status === 200 && readiness.data.status === 'ready') {
      return { status: 'connected', baseUrl, checkedAt, health: health.data, readiness: readiness.data };
    }
    if (readyResponse.status === 503 && readiness.data.status === 'degraded') {
      return {
        status: 'degraded',
        baseUrl,
        checkedAt,
        health: health.data,
        readiness: readiness.data,
        reason: 'Database readiness check failed (HTTP 503)',
      };
    }

    return offline(
      baseUrl,
      'invalid-response',
      `Readiness HTTP ${readyResponse.status} does not match status "${readiness.data.status}"`,
      checkedAt,
    );
  } catch (error) {
    if (error instanceof RequestTimeoutError) {
      return offline(baseUrl, 'timeout', error.message, checkedAt);
    }
    if (error instanceof InvalidResponseError) {
      return offline(baseUrl, 'invalid-response', error.message, checkedAt);
    }
    const reason = error instanceof Error ? error.message : 'Unknown network error';
    return offline(baseUrl, 'network', reason, checkedAt);
  }
}
