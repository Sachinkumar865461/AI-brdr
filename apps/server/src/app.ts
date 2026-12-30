import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import type { AppEnv } from './config/env.js';
import { createVoiceSelectionStore } from './config/voice-selection.js';
import type { SqliteDb } from './db/connection.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { requestContext } from './middleware/request-context.js';
import { securityMiddleware } from './middleware/security.js';
import { createHealthRouter } from './modules/health/health.router.js';
import { createHealthService } from './modules/health/health.service.js';
import { createVoiceRouter } from './modules/voice/voice.router.js';
import { createVoiceStudioRouter } from './modules/voice/voice-studio.router.js';
import { createVoiceService } from './modules/voice/voice.service.js';
import type { Logger } from './utils/logger.js';

export interface CreateAppOptions {
  readonly env: AppEnv;
  readonly db: SqliteDb;
  readonly logger: Logger;
}

export function createApp({ env, db, logger }: CreateAppOptions): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);

  app.use(requestContext(logger));
  app.use(securityMiddleware(env));

  const selectionStore = createVoiceSelectionStore(
    fileURLToPath(new URL('../../data/voice-selection.json', import.meta.url)),
    env.OPENAI_TTS_VOICE,
    logger,
  );
  const voiceService = createVoiceService(env, logger, undefined, selectionStore);

  app.use('/api', createHealthRouter(createHealthService(db, env)));
  app.use('/api', createVoiceRouter(voiceService));
  app.use('/api', createVoiceStudioRouter(voiceService, selectionStore, logger));

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
