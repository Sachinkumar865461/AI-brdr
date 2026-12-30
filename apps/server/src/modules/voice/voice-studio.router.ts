import {
  AuditionRequestSchema,
  SelectVoiceRequestSchema,
  VoiceStudioStatusSchema,
} from '@ai-brdr/shared';
import express, { type Router } from 'express';
import { ZodError } from 'zod';
import type { VoiceSelectionStore } from '../../config/voice-selection.js';
import { AppError } from '../../utils/app-error.js';
import type { Logger } from '../../utils/logger.js';
import type { VoiceService } from './voice.service.js';

const NOT_CONFIGURED_MESSAGE =
  'Voice service is not configured. Set OPENAI_API_KEY on the server to enable speech.';

export function createVoiceStudioRouter(
  service: VoiceService,
  selectionStore: VoiceSelectionStore,
  logger: Logger,
): Router {
  const router = express.Router();
  const json = express.json({ limit: '16kb' });

  router.get('/voice/studio', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(VoiceStudioStatusSchema.parse(service.studioStatus()));
  });

  /**
   * Generates one real MP3 sample for the exact fixed Hindi or English sentence.
   * No paid OpenAI call happens unless `confirmPaidRequest: true` and a server key exist.
   */
  router.post('/voice/studio/audition', json, async (req, res, next) => {
    try {
      const { voice, language } = AuditionRequestSchema.parse(req.body);
      const status = service.status();
      if (status.ttsProvider === 'browser') {
        throw new AppError(
          409,
          'BROWSER_VOICE_ACTIVE',
          'The approved AI brdr voice uses free browser speech. Switch to OpenAI in the studio to generate paid samples.',
        );
      }
      if (!status.configured) {
        throw new AppError(503, 'SERVICE_UNAVAILABLE', NOT_CONFIGURED_MESSAGE);
      }
      const audio = await service.speakAudition(voice, language);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-AI-Brdr-Voice', voice);
      res.setHeader('X-Audition-Language', language);
      res.status(200).send(audio);
    } catch (error) {
      next(error);
    }
  });

  /** Persists the user-approved voice centrally; makes no paid API call. */
  router.post('/voice/studio/selection', json, async (req, res, next) => {
    try {
      const payload = SelectVoiceRequestSchema.parse(req.body);
      await selectionStore.select(
        'browserVoice' in payload
          ? { provider: 'browser', browserVoice: payload.browserVoice }
          : { provider: 'openai', voice: payload.voice },
      );
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(VoiceStudioStatusSchema.parse(service.studioStatus()));
    } catch (error) {
      if (error instanceof ZodError) {
        next(error);
        return;
      }
      if (error instanceof Error && error.message.includes('not one of the supported')) {
        next(new AppError(400, 'VALIDATION_ERROR', error.message));
        return;
      }
      logger.warn('voice selection could not be saved', {
        stage: 'voice-selection',
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
      next(new AppError(500, 'INTERNAL_ERROR', 'Could not save voice selection.'));
    }
  });

  return router;
}
