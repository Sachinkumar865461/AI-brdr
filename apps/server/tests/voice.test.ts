import {
  ASSISTANT_SPOKEN_NAME,
  CREATOR_NAME,
  VoiceStatusResponseSchema,
  type ApiErrorBody,
} from '@ai-brdr/shared';
import express from 'express';
import type OpenAI from 'openai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import { loadEnv } from '../src/config/env.js';
import { createVoiceRouter } from '../src/modules/voice/voice.router.js';
import { createVoiceService, VOICE_INSTRUCTIONS } from '../src/modules/voice/voice.service.js';
import { errorHandler, notFoundHandler } from '../src/middleware/error-handler.js';
import { requestContext } from '../src/middleware/request-context.js';
import { createLogger, type LoggerSinks } from '../src/utils/logger.js';

const SECRET = 'sk-test-only-placeholder-not-real';

function makeLogger(): { logger: ReturnType<typeof createLogger>; lines: string[] } {
  const lines: string[] = [];
  const sink = { write: (chunk: string) => { lines.push(chunk); return true; } };
  const sinks: LoggerSinks = { stdout: sink, stderr: sink };
  return { logger: createLogger('debug', sinks), lines };
}

let activeServer: Server | undefined;

function listen(client?: OpenAI): Promise<{ baseUrl: string; lines: string[] }> {
  const { logger, lines } = makeLogger();
  const env = loadEnv({ OPENAI_API_KEY: client ? SECRET : undefined });
  const service = createVoiceService(env, logger, client);
  const app = express();
  app.use(requestContext(logger));
  app.use('/api', createVoiceRouter(service));
  app.use(notFoundHandler);
  app.use(errorHandler(logger));

  return new Promise((resolve) => {
    activeServer = app.listen(0, '127.0.0.1', () => {
      const address = activeServer?.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({ baseUrl: `http://127.0.0.1:${port}`, lines });
    });
  });
}

afterEach(async () => {
  if (activeServer) {
    await new Promise<void>((done) => activeServer?.close(() => done()));
    activeServer = undefined;
  }
});

describe('voice status and unconfigured behavior', () => {
  it('reports non-sensitive configuration without an API key', async () => {
    const { baseUrl } = await listen();
    const response = await fetch(`${baseUrl}/api/voice/status`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(VoiceStatusResponseSchema.safeParse(body).success).toBe(true);
    expect(body).toEqual({
      configured: false,
      sttModel: 'gpt-4o-mini-transcribe',
      ttsModel: 'gpt-4o-mini-tts',
      ttsVoice: 'nova',
      approvedByUser: false,
      ttsProvider: 'openai',
      browserVoice: null,
    });
  });

  it('refuses transcription and synthesis when no API key is configured', async () => {
    const { baseUrl } = await listen();
    const transcribe = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'content-type': 'audio/webm' },
      body: Buffer.from([1, 2, 3]),
    });
    expect(transcribe.status).toBe(503);
    expect(((await transcribe.json()) as ApiErrorBody).error.code).toBe('SERVICE_UNAVAILABLE');

    const speak = await fetch(`${baseUrl}/api/voice/speak`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Hello' }),
    });
    expect(speak.status).toBe(503);
  });
});

describe('voice validation', () => {
  it('rejects empty audio and oversized audio', async () => {
    const { baseUrl } = await listen();
    const empty = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'content-type': 'audio/webm' },
      body: Buffer.alloc(0),
    });
    expect(empty.status).toBe(400);

    const oversized = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'content-type': 'audio/webm' },
      body: Buffer.alloc(5 * 1024 * 1024 + 10),
    });
    expect(oversized.status).toBe(400);
  });

  it('rejects empty or too-long synthesis text', async () => {
    const { baseUrl } = await listen();
    const empty = await fetch(`${baseUrl}/api/voice/speak`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: '   ' }),
    });
    expect(empty.status).toBe(400);
    expect(((await empty.json()) as ApiErrorBody).error.code).toBe('VALIDATION_ERROR');

    const tooLong = await fetch(`${baseUrl}/api/voice/speak`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'a'.repeat(1001) }),
    });
    expect(tooLong.status).toBe(400);
  });
});

describe('voice service with configured OpenAI client', () => {
  function stubClient(): {
    client: OpenAI;
    transcribeCreate: ReturnType<typeof vi.fn>;
    speechCreate: ReturnType<typeof vi.fn>;
  } {
    const transcribeCreate = vi.fn(async () => ({ text: `  ${ASSISTANT_SPOKEN_NAME}  ` }));
    const speechCreate = vi.fn(async () => ({
      arrayBuffer: async () => new Uint8Array([0x49, 0x44, 0x33]).buffer,
    }));
    const client = {
      audio: {
        transcriptions: { create: transcribeCreate },
        speech: { create: speechCreate },
      },
    } as unknown as OpenAI;
    return { client, transcribeCreate, speechCreate };
  }

  it('uses centralized AI brdr identity in TTS instructions', () => {
    expect(VOICE_INSTRUCTIONS).toContain(ASSISTANT_SPOKEN_NAME);
    expect(VOICE_INSTRUCTIONS).toContain(CREATOR_NAME);
    expect(VOICE_INSTRUCTIONS).not.toMatch(/AI Brother|एआई ब्रदर/i);
  });

  it('transcribes audio using the configured STT model and returns trimmed text', async () => {
    const { client, transcribeCreate } = stubClient();
    const { baseUrl } = await listen(client);
    const response = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'content-type': 'audio/webm' },
      body: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ text: ASSISTANT_SPOKEN_NAME });
    expect(transcribeCreate).toHaveBeenCalledTimes(1);
    const params = transcribeCreate.mock.calls[0]?.[0] as { model: string; response_format: string };
    expect(params.model).toBe('gpt-4o-mini-transcribe');
    expect(params.response_format).toBe('json');
  });

  it('synthesizes MP3 with gpt-4o-mini-tts and a female Hindi/English voice', async () => {
    const { client, speechCreate } = stubClient();
    const { baseUrl } = await listen(client);
    const response = await fetch(`${baseUrl}/api/voice/speak`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Mera naam AI brdr hai.' }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('audio/mpeg');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(Buffer.from(await response.arrayBuffer()).toString('utf8')).toBe('ID3');
    expect(speechCreate).toHaveBeenCalledTimes(1);
    const params = speechCreate.mock.calls[0]?.[0] as {
      model: string;
      voice: string;
      input: string;
      instructions: string;
      response_format: string;
    };
    expect(params.model).toBe('gpt-4o-mini-tts');
    expect(params.voice).toBe('nova');
    expect(params.input).toBe('Mera naam AI brdr hai.');
    expect(params.instructions).toBe(VOICE_INSTRUCTIONS);
    expect(params.response_format).toBe('mp3');
  });

  it('never leaks the API key, transcript or audio in logs or responses', async () => {
    const { client, speechCreate } = stubClient();
    speechCreate.mockRejectedValueOnce(new Error(`upstream failure with ${SECRET}`));
    const { baseUrl, lines } = await listen(client);
    const response = await fetch(`${baseUrl}/api/voice/speak`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Private spoken line' }),
    });
    expect(response.status).toBe(503);
    const body = JSON.stringify(await response.json());
    expect(body).not.toContain(SECRET);
    expect(body).not.toContain('Private spoken line');
    expect(lines.join('')).not.toContain(SECRET);
    expect(lines.join('')).not.toContain('Private spoken line');
  });
});
