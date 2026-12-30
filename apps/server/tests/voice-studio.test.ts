import {
  ASSISTANT_SPOKEN_NAME,
  CREATOR_NAME,
  TTS_VOICES,
  VOICE_AUDITION_SENTENCES,
  VoiceStudioStatusSchema,
  type ApiErrorBody,
} from '@ai-brdr/shared';
import express from 'express';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type OpenAI from 'openai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { createVoiceSelectionStore } from '../src/config/voice-selection.js';
import { errorHandler, notFoundHandler } from '../src/middleware/error-handler.js';
import { requestContext } from '../src/middleware/request-context.js';
import { createVoiceRouter } from '../src/modules/voice/voice.router.js';
import { createVoiceStudioRouter } from '../src/modules/voice/voice-studio.router.js';
import { createVoiceService, VOICE_INSTRUCTIONS } from '../src/modules/voice/voice.service.js';
import { createLogger, type LoggerSinks } from '../src/utils/logger.js';

const SECRET = 'sk-test-only-placeholder-not-real';
let activeServer: Server | undefined;
let tempDir: string | undefined;

async function listen(client?: OpenAI): Promise<{
  baseUrl: string;
  selectionFile: string;
  lines: string[];
}> {
  tempDir = await mkdtemp(join(tmpdir(), 'aibrdr-studio-'));
  const selectionFile = join(tempDir, 'voice-selection.json');
  const lines: string[] = [];
  const sink = { write: (chunk: string) => { lines.push(chunk); return true; } };
  const sinks: LoggerSinks = { stdout: sink, stderr: sink };
  const logger = createLogger('debug', sinks);
  const env = loadEnv({ OPENAI_API_KEY: client ? SECRET : undefined });
  const selectionStore = createVoiceSelectionStore(selectionFile, env.OPENAI_TTS_VOICE, logger);
  const service = createVoiceService(env, logger, client, selectionStore);

  const app = express();
  app.use(requestContext(logger));
  app.use('/api', createVoiceRouter(service));
  app.use('/api', createVoiceStudioRouter(service, selectionStore, logger));
  app.use(notFoundHandler);
  app.use(errorHandler(logger));

  return new Promise((resolve) => {
    activeServer = app.listen(0, '127.0.0.1', () => {
      const address = activeServer?.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({ baseUrl: `http://127.0.0.1:${port}`, selectionFile, lines });
    });
  });
}

afterEach(async () => {
  if (activeServer) {
    await new Promise<void>((done) => activeServer?.close(() => done()));
    activeServer = undefined;
  }
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = undefined;
  }
});

function stubClient(): {
  client: OpenAI;
  speechCreate: ReturnType<typeof vi.fn>;
} {
  const speechCreate = vi.fn(async () => ({
    arrayBuffer: async () => new Uint8Array([0x49, 0x44, 0x33]).buffer,
  }));
  return {
    client: { audio: { speech: { create: speechCreate } } } as unknown as OpenAI,
    speechCreate,
  };
}

describe('Voice Selection Studio catalog', () => {
  it('publishes exactly the 13 documented gpt-4o-mini-tts voices and identical test sentences', async () => {
    const { baseUrl } = await listen();
    const response = await fetch(`${baseUrl}/api/voice/studio`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(VoiceStudioStatusSchema.safeParse(body).success).toBe(true);
    expect(body).toEqual({
      configured: false,
      sttModel: 'gpt-4o-mini-transcribe',
      ttsModel: 'gpt-4o-mini-tts',
      ttsVoice: 'nova',
      approvedByUser: false,
      ttsProvider: 'openai',
      browserVoice: null,
      availableVoices: [...TTS_VOICES],
      auditionSentences: VOICE_AUDITION_SENTENCES,
      selectionSource: 'env-default',
      selectedAt: null,
    });
    expect(body.auditionSentences.english).toContain(ASSISTANT_SPOKEN_NAME);
    expect(body.auditionSentences.hindi).toContain(CREATOR_NAME);
  });
});

describe('paid audition confirmation gate', () => {
  it('rejects unconfirmed sample generation before touching OpenAI', async () => {
    const { client, speechCreate } = stubClient();
    const { baseUrl } = await listen(client);
    const response = await fetch(`${baseUrl}/api/voice/studio/audition`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ voice: 'coral', language: 'hindi', confirmPaidRequest: false }),
    });
    expect(response.status).toBe(400);
    expect(((await response.json()) as ApiErrorBody).error.code).toBe('VALIDATION_ERROR');
    expect(speechCreate).not.toHaveBeenCalled();
  });

  it('rejects invented voices and unknown languages', async () => {
    const { client, speechCreate } = stubClient();
    const { baseUrl } = await listen(client);
    const invented = await fetch(`${baseUrl}/api/voice/studio/audition`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ voice: 'sweet-hindi-female', language: 'hindi', confirmPaidRequest: true }),
    });
    expect(invented.status).toBe(400);
    expect(speechCreate).not.toHaveBeenCalled();
  });

  it('returns 503 without an API key even when confirmed', async () => {
    const { baseUrl } = await listen();
    const response = await fetch(`${baseUrl}/api/voice/studio/audition`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ voice: 'coral', language: 'english', confirmPaidRequest: true }),
    });
    expect(response.status).toBe(503);
    expect(((await response.json()) as ApiErrorBody).error.message).toContain('OPENAI_API_KEY');
  });

  it('generates real MP3 audio using the exact voice, fixed sentence and shared instructions', async () => {
    const { client, speechCreate } = stubClient();
    const { baseUrl } = await listen(client);
    const response = await fetch(`${baseUrl}/api/voice/studio/audition`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ voice: 'coral', language: 'hindi', confirmPaidRequest: true }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('audio/mpeg');
    expect(response.headers.get('x-ai-brdr-voice')).toBe('coral');
    expect(response.headers.get('x-audition-language')).toBe('hindi');
    expect(Buffer.from(await response.arrayBuffer()).toString('utf8')).toBe('ID3');
    expect(speechCreate).toHaveBeenCalledTimes(1);
    expect(speechCreate.mock.calls[0]?.[0]).toEqual({
      model: 'gpt-4o-mini-tts',
      voice: 'coral',
      input: VOICE_AUDITION_SENTENCES.hindi,
      instructions: VOICE_INSTRUCTIONS,
      response_format: 'mp3',
    });
  });

  it('never leaks the API key in responses or logs when synthesis fails', async () => {
    const { client, speechCreate } = stubClient();
    speechCreate.mockRejectedValueOnce(new Error(`upstream failed with ${SECRET}`));
    const { baseUrl, lines } = await listen(client);
    const response = await fetch(`${baseUrl}/api/voice/studio/audition`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ voice: 'marin', language: 'english', confirmPaidRequest: true }),
    });
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain(SECRET);
    expect(lines.join('')).not.toContain(SECRET);
  });
});

describe('central voice selection', () => {
  it('requires explicit confirmation and rejects unknown voices', async () => {
    const { baseUrl } = await listen();
    const unconfirmed = await fetch(`${baseUrl}/api/voice/studio/selection`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ voice: 'marin', confirmSelection: false }),
    });
    expect(unconfirmed.status).toBe(400);

    const invented = await fetch(`${baseUrl}/api/voice/studio/selection`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ voice: 'not-a-real-voice', confirmSelection: true }),
    });
    expect(invented.status).toBe(400);
  });

  it('persists user-approved selection centrally and marks it approved', async () => {
    const { baseUrl, selectionFile } = await listen();
    const response = await fetch(`${baseUrl}/api/voice/studio/selection`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ voice: 'marin', confirmSelection: true }),
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ttsVoice).toBe('marin');
    expect(body.approvedByUser).toBe(true);
    expect(body.selectionSource).toBe('user-approval');
    expect(typeof body.selectedAt).toBe('string');

    const saved = JSON.parse(await readFile(selectionFile, 'utf8')) as { voice: string; approvedByUser: boolean };
    expect(saved.voice).toBe('marin');
    expect(saved.approvedByUser).toBe(true);
  });

  it('uses the centrally selected voice for normal speech synthesis', async () => {
    const { client, speechCreate } = stubClient();
    const { baseUrl, selectionFile } = await listen(client);
    await fetch(`${baseUrl}/api/voice/studio/selection`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ voice: 'shimmer', confirmSelection: true }),
    });
    const stored = createVoiceSelectionStore(selectionFile, 'nova', createLogger('error'));
    const service = createVoiceService(loadEnv({ OPENAI_API_KEY: SECRET }), createLogger('error'), client, stored);
    await service.speak('Hello');
    expect(speechCreate.mock.calls.at(-1)?.[0]).toMatchObject({ voice: 'shimmer' });
  });

  it('reads legacy OpenAI-only selection files without losing approval', async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'aibrdr-legacy-'));
    const selectionFile = join(tempDir, 'voice-selection.json');
    await (await import('node:fs/promises')).writeFile(
      selectionFile,
      JSON.stringify({
        voice: 'coral',
        approvedByUser: true,
        source: 'user-approval',
        selectedAt: '2026-12-29T00:00:00.000Z',
      }),
    );
    const store = createVoiceSelectionStore(selectionFile, 'nova', createLogger('error'));
    expect(store.current()).toMatchObject({
      voice: 'coral',
      provider: 'openai',
      browserVoice: null,
      approvedByUser: true,
    });
  });
});

describe('free browser voice selection', () => {
  const browserVoice = {
    voiceName: 'Microsoft Zira - English (United States)',
    voiceURI: 'Microsoft Zira - English (United States)',
    lang: 'en-US',
    localService: true,
  };

  it('persists an approved browser voice centrally with no paid OpenAI call', async () => {
    const { client, speechCreate } = stubClient();
    const { baseUrl, selectionFile } = await listen(client);
    const response = await fetch(`${baseUrl}/api/voice/studio/selection`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'browser', browserVoice, confirmSelection: true }),
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ttsProvider).toBe('browser');
    expect(body.browserVoice).toEqual(browserVoice);
    expect(body.approvedByUser).toBe(true);
    expect(body.selectionSource).toBe('user-approval');
    expect(speechCreate).not.toHaveBeenCalled();

    const saved = JSON.parse(await readFile(selectionFile, 'utf8')) as {
      provider: string;
      browserVoice: typeof browserVoice;
    };
    expect(saved.provider).toBe('browser');
    expect(saved.browserVoice).toEqual(browserVoice);
  });

  it('refuses server-side OpenAI speech and paid auditions while browser voice is active', async () => {
    const { client, speechCreate } = stubClient();
    const { baseUrl } = await listen(client);
    await fetch(`${baseUrl}/api/voice/studio/selection`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'browser', browserVoice, confirmSelection: true }),
    });

    const speak = await fetch(`${baseUrl}/api/voice/speak`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Hello' }),
    });
    expect(speak.status).toBe(409);

    const audition = await fetch(`${baseUrl}/api/voice/studio/audition`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ voice: 'coral', language: 'hindi', confirmPaidRequest: true }),
    });
    expect(audition.status).toBe(409);
    expect(speechCreate).not.toHaveBeenCalled();
  });

  it('rejects browser selection without explicit approval', async () => {
    const { baseUrl } = await listen();
    const response = await fetch(`${baseUrl}/api/voice/studio/selection`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'browser', browserVoice, confirmSelection: false }),
    });
    expect(response.status).toBe(400);
  });
});
