import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { getDb } from '../src/db/connection.js';
import { startServer } from '../src/index.js';

describe('startServer', () => {
  it('initializes the database, serves health, and shuts down cleanly', async () => {
    const env = loadEnv({ HOST: '127.0.0.1', PORT: '0', DATABASE_PATH: ':memory:', LOG_LEVEL: 'error' });
    const { server, stop } = startServer(env);

    await new Promise<void>((resolve) => {
      if (server.listening) resolve();
      else server.once('listening', resolve);
    });

    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const response = await fetch(`http://127.0.0.1:${port}/api/health`);
    expect(response.status).toBe(200);
    expect(getDb().pragma('foreign_keys', { simple: true })).toBe(1);

    await stop();
    expect(() => getDb()).toThrow(/not been initialized/);
  });
});
