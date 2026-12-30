import type { HealthResponse, ReadinessResponse } from '@ai-brdr/shared';
import type { AppEnv } from '../../config/env.js';
import type { SqliteDb } from '../../db/connection.js';

export interface HealthService {
  getHealth(): HealthResponse;
  checkDatabase(): boolean;
  getReadiness(): ReadinessResponse;
}

export function createHealthService(db: SqliteDb, env: AppEnv, startedAt: number = Date.now()): HealthService {
  const checkDatabase = (): boolean => {
    try {
      db.prepare('SELECT 1').get();
      return true;
    } catch {
      return false;
    }
  };

  return {
    getHealth: () => ({
      status: 'ok',
      service: 'ai-brdr-server',
      version: env.SERVICE_VERSION,
      uptimeSeconds: Math.max(0, Math.floor((Date.now() - startedAt) / 1000)),
      timestamp: new Date().toISOString(),
    }),
    checkDatabase,
    getReadiness: () => (checkDatabase() ? { status: 'ready', database: 'ok' } : { status: 'degraded', database: 'error' }),
  };
}
