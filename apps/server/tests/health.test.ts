import type { Server } from 'node:http';
import { HealthResponseSchema, ReadinessResponseSchema, type ApiErrorBody } from '@ai-brdr/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createDatabase, type SqliteDb } from '../src/db/connection.js';
import { runMigrations } from '../src/db/migrations.js';
import { createLogger, type LoggerSinks } from '../src/utils/logger.js';

const silent: LoggerSinks = {
  stdout: { write: () => true },
  stderr: { write: () => true },
};

let db: SqliteDb | undefined;
let server: Server | undefined;

async function start(): Promise<string> {
  db = createDatabase(':memory:');
  runMigrations(db);
  const app = createApp({ env: loadEnv({}), db, logger: createLogger('error', silent) });
  return new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const address = server?.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve(`http://127.0.0.1:${port}`);
    });
  });
}

afterEach(async () => {
  if (server) {
    await new Promise<void>((done) => server?.close(() => done()));
    server = undefined;
  }
  db?.close();
  db = undefined;
});

describe('health API', () => {
  it('returns a valid liveness response with a request id', async () => {
    const baseUrl = await start();
    const response = await fetch(`${baseUrl}/api/health`);
    expect(response.status).toBe(200);
    expect(response.headers.get('x-request-id')).toBeTruthy();
    expect(HealthResponseSchema.safeParse(await response.json()).success).toBe(true);
  });

  it('returns ready when the database is reachable', async () => {
    const baseUrl = await start();
    const response = await fetch(`${baseUrl}/api/health/ready`);
    expect(response.status).toBe(200);
    expect(ReadinessResponseSchema.safeParse(await response.json()).success).toBe(true);
  });

  it('returns 503 degraded when the database is closed', async () => {
    const baseUrl = await start();
    db?.close();
    const response = await fetch(`${baseUrl}/api/health/ready`);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: 'degraded', database: 'error' });
  });

  it('returns a structured 404 for unknown routes', async () => {
    const baseUrl = await start();
    const response = await fetch(`${baseUrl}/api/missing`);
    expect(response.status).toBe(404);
    const body = (await response.json()) as ApiErrorBody;
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.error.requestId).toBeTruthy();
  });
});
