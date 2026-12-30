import {
  MAX_VOICE_AUDIO_BYTES,
  SpeakRequestSchema,
  TranscribeResponseSchema,
  VoiceStatusResponseSchema,
} from '@ai-brdr/shared';
import express, { type RequestHandler, type Router } from 'express';
import { AppError } from '../../utils/app-error.js';
import { SUPPORTED_AUDIO_TYPES, type VoiceService } from './voice.service.js';

const NOT_CONFIGURED_MESSAGE =
  'Voice service is not configured. Set OPENAI_API_KEY on the server to enable speech.';

function requireConfigured(service: VoiceService): void {
  if (!service.status().configured) {
    throw new AppError(503, 'SERVICE_UNAVAILABLE', NOT_CONFIGURED_MESSAGE);
  }
}

/**
 * Parses raw audio only after an explicit user action. No multipart dependency,
 * no disk writes, and a hard byte cap before any data reaches OpenAI.
 */
function parseAudio(): RequestHandler {
  const raw = express.raw({
    type: [...SUPPORTED_AUDIO_TYPES],
    limit: MAX_VOICE_AUDIO_BYTES,
  });
  return (req, res, next) => {
    raw(req, res, (error: unknown) => {
      if (error) {
        const tooLarge =
          typeof error === 'object' &&
          error !== null &&
          'type' in error &&
          (error as { type?: unknown }).type === 'entity.too.large';
        next(
          tooLarge
            ? new AppError(400, 'BAD_REQUEST', 'Audio recording exceeds the 5 MB limit.')
            : new AppError(400, 'BAD_REQUEST', 'Unsupported audio payload.'),
        );
        return;
      }
      next();
    });
  };
}

export function createVoiceRouter(service: VoiceService): Router {
  const router = express.Router();

  router.get('/voice/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(VoiceStatusResponseSchema.parse(service.status()));
  });

  router.post('/voice/transcribe', parseAudio(), async (req, res, next) => {
    try {
      const audio = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (audio.byteLength === 0) {
        throw new AppError(400, 'BAD_REQUEST', 'Empty audio recording.');
      }
      requireConfigured(service);
      const text = await service.transcribe(audio, req.get('content-type') ?? 'audio/webm');
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(TranscribeResponseSchema.parse({ text }));
    } catch (error) {
      next(error);
    }
  });

  router.post('/voice/speak', express.json({ limit: '16kb' }), async (req, res, next) => {
    try {
      const { text } = SpeakRequestSchema.parse(req.body);
      if (service.status().ttsProvider === 'browser') {
        throw new AppError(
          409,
          'BROWSER_VOICE_ACTIVE',
          'The approved AI brdr voice is a free browser voice; speech is synthesized locally in the browser.',
        );
      }
      requireConfigured(service);
      const audio = await service.speak(text);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'audio/mpeg');
      res.status(200).send(audio);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
