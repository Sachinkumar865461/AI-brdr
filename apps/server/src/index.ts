import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Server } from 'node:http';
import { createApp } from './app.js';
import { loadEnv, publicEnvSummary, type AppEnv } from './config/env.js';
import { closeDatabase, initializeDatabase } from './db/connection.js';
import { runMigrations } from './db/migrations.js';
import { createLogger } from './utils/logger.js';

export interface RunningServer {
  server: Server;
  stop(): Promise<void>;
}

export function startServer(env: AppEnv = loadEnv()): RunningServer {
  const logger = createLogger(env.LOG_LEVEL);

  try {
    const db = initializeDatabase(env.DATABASE_PATH);
    runMigrations(db);
    const app = createApp({ env, db, logger });

    const server = app.listen(env.PORT, env.HOST, () => {
      logger.info('server listening', {
        ...publicEnvSummary(env),
        CORS_ORIGINS: env.CORS_ORIGINS.join(','),
      });
    });

    let stopping = false;
    const stop = async (): Promise<void> => {
      if (stopping) return;
      stopping = true;
      const timer = setTimeout(() => {
        logger.error('graceful shutdown timed out');
        process.exit(1);
      }, env.SHUTDOWN_TIMEOUT_MS);
      timer.unref();

      try {
        await new Promise<void>((done, fail) => {
          server.close((err) => (err ? fail(err) : done()));
        });
      } finally {
        closeDatabase();
        clearTimeout(timer);
        logger.info('server stopped');
      }
    };

    return { server, stop };
  } catch (error) {
    closeDatabase();
    logger.error('server startup failed', {
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
    throw error;
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (invokedDirectly) {
  try {
    const { stop } = startServer();
    let shuttingDown = false;
    const shutdown = (): void => {
      if (shuttingDown) return;
      shuttingDown = true;
      void stop()
        .then(() => process.exit(0))
        .catch((error: unknown) => {
          process.stderr.write(`Shutdown failed: ${error instanceof Error ? error.message : String(error)}\n`);
          process.exit(1);
        });
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    process.on('uncaughtException', (error) => {
      process.stderr.write(`Uncaught exception: ${error.message}\n`);
      shutdown();
    });
    process.on('unhandledRejection', (reason) => {
      process.stderr.write(`Unhandled rejection: ${String(reason)}\n`);
      shutdown();
    });
  } catch {
    process.exit(1);
  }
}
