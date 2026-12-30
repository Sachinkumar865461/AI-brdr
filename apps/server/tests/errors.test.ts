import type { Server } from 'node:http';
import type { ApiErrorBody } from '@ai-brdr/shared';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createDatabase, type SqliteDb } from '../src/db/connection.js';
import { errorHandler } from '../src/middleware/error-handler.js';
import { requestContext } from '../src/middleware/request-context.js';
import { validateBody } from '../src/middleware/validate.js';
import { createLogger, type LoggerSinks } from '../src/utils/logger.js';

const silent: LoggerSinks = {
  stdout: { write: () => true },
  stderr: { write: () => true },
};

let db: SqliteDb | undefined;
let server: Server | undefined;

async function start(app: express.Express): Promise<string> {
  return new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const address = server?.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve(`http://127.0.0.1:${port}`);
    });
  });
}

function defaultApp(): express.Express {
  db = createDatabase(':memory:');
  return createApp({ env: loadEnv({}), db, logger: createLogger('error', silent) });
}

afterEach(async () => {
  if (server) {
    await new Promise<void>((done) => server?.close(() => done()));
    server = undefined;
  }
  db?.close();
  db = undefined;
});

describe('security and error handling', () => {
  it('allows configured CORS origins and rejects others', async () => {
    const baseUrl = await start(defaultApp());
    const allowed = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'http://localhost:5173' } });
    expect(allowed.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');

    const denied = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'http://evil.example' } });
    expect(denied.status).toBe(403);
    expect(((await denied.json()) as ApiErrorBody).error.code).toBe('BAD_REQUEST');
  });

  it('returns 400 for malformed JSON', async () => {
    const baseUrl = await start(defaultApp());
    const response = await fetch(`${baseUrl}/api/health`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-json',
    });
    expect(response.status).toBe(400);
    expect(((await response.json()) as ApiErrorBody).error.code).toBe('BAD_REQUEST');
  });

  it('validates request bodies with Zod and reports field details', async () => {
    const logger = createLogger('error', silent);
    const app = express();
    app.use(requestContext(logger));
    app.use(express.json());
    app.post('/test', validateBody(z.object({ name: z.string().min(2) })), (_req, res) => {
      res.status(200).json({ ok: true });
    });
    app.use(errorHandler(logger));

    const baseUrl = await start(app);
    const response = await fetch(`${baseUrl}/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'a' }),
    });
    expect(response.status).toBe(400);
    const body = (await response.json()) as ApiErrorBody;
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details?.[0]?.path).toBe('name');
  });

  it('does not leak internal error messages to clients', async () => {
    const logger = createLogger('error', silent);
    const app = express();
    app.use(requestContext(logger));
    app.get('/boom', () => {
      throw new Error('INTERNAL_SECRET_STACK_DETAIL');
    });
    app.use(errorHandler(logger));

    const baseUrl = await start(app);
    const response = await fetch(`${baseUrl}/boom`);
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).not.toContain('INTERNAL_SECRET_STACK_DETAIL');
    expect(((JSON.parse(text) as ApiErrorBody).error.code)).toBe('INTERNAL_ERROR');
  });
});
