import { describe, expect, it } from 'vitest';
import { ASSISTANT_SPOKEN_NAME, CREATOR_NAME } from './identity.js';
import {
  AuditionRequestSchema,
  SelectVoiceRequestSchema,
  TTS_VOICES,
  TtsVoiceSchema,
  VOICE_AUDITION_SENTENCES,
  VoiceStudioStatusSchema,
} from './voice.js';

describe('Voice Selection Studio shared contracts', () => {
  it('contains only the 13 documented gpt-4o-mini-tts built-in voices', () => {
    expect(TTS_VOICES).toEqual([
      'alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova',
      'onyx', 'sage', 'shimmer', 'verse', 'marin', 'cedar',
    ]);
    expect(new Set(TTS_VOICES).size).toBe(13);
    expect(TtsVoiceSchema.safeParse('sweet-hindi-female').success).toBe(false);
  });

  it('uses the same identity-derived sentences for every voice', () => {
    expect(VOICE_AUDITION_SENTENCES.english).toContain(ASSISTANT_SPOKEN_NAME);
    expect(VOICE_AUDITION_SENTENCES.english).toContain(CREATOR_NAME);
    expect(VOICE_AUDITION_SENTENCES.hindi).toContain(ASSISTANT_SPOKEN_NAME);
    expect(VOICE_AUDITION_SENTENCES.hindi).toContain(CREATOR_NAME);
    expect(VOICE_AUDITION_SENTENCES.hindi).toMatch(/[\u0900-\u097F]/);
  });

  it('requires explicit confirmation flags before any paid call or final selection', () => {
    expect(
      AuditionRequestSchema.safeParse({ voice: 'coral', language: 'hindi', confirmPaidRequest: true }).success,
    ).toBe(true);
    expect(
      AuditionRequestSchema.safeParse({ voice: 'coral', language: 'hindi', confirmPaidRequest: false }).success,
    ).toBe(false);
    expect(
      SelectVoiceRequestSchema.safeParse({ voice: 'marin', confirmSelection: true }).success,
    ).toBe(true);
    expect(
      SelectVoiceRequestSchema.safeParse({ voice: 'marin' }).success,
    ).toBe(false);
  });

  it('validates a full studio status payload without credentials', () => {
    expect(
      VoiceStudioStatusSchema.safeParse({
        configured: false,
        sttModel: 'gpt-4o-mini-transcribe',
        ttsModel: 'gpt-4o-mini-tts',
        ttsVoice: 'nova',
        approvedByUser: false,
        availableVoices: [...TTS_VOICES],
        auditionSentences: VOICE_AUDITION_SENTENCES,
        selectionSource: 'env-default',
        selectedAt: null,
      }).success,
    ).toBe(true);
  });

  it('keeps legacy provider-free payloads valid and defaults them to OpenAI', () => {
    const legacy = VoiceStudioStatusSchema.parse({
      configured: true,
      sttModel: 'gpt-4o-mini-transcribe',
      ttsModel: 'gpt-4o-mini-tts',
      ttsVoice: 'nova',
      approvedByUser: true,
      availableVoices: [...TTS_VOICES],
      auditionSentences: VOICE_AUDITION_SENTENCES,
      selectionSource: 'user-approval',
      selectedAt: '2026-12-29T00:00:00.000Z',
    });
    expect(legacy.ttsProvider).toBe('openai');
    expect(legacy.browserVoice).toBeNull();
  });

  it('validates provider-aware browser voice selections only with explicit approval', () => {
    const browserVoice = {
      voiceName: 'Microsoft Zira - English (United States)',
      voiceURI: 'Microsoft Zira - English (United States)',
      lang: 'en-US',
      localService: true,
    };
    expect(
      SelectVoiceRequestSchema.safeParse({
        provider: 'browser',
        browserVoice,
        confirmSelection: true,
      }).success,
    ).toBe(true);
    expect(
      SelectVoiceRequestSchema.safeParse({ provider: 'browser', browserVoice }).success,
    ).toBe(false);
    expect(
      SelectVoiceRequestSchema.safeParse({
        provider: 'openai',
        voice: 'coral',
        confirmSelection: true,
      }).success,
    ).toBe(true);
  });
});
