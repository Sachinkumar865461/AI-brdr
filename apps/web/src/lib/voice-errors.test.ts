import { describe, expect, it } from 'vitest';
import {
  classifyMicrophoneError,
  classifyVoiceHttpError,
  VOICE_ERROR_MESSAGES,
} from './voice-errors';

describe('classifyMicrophoneError', () => {
  it.each([
    ['NotAllowedError', 'PERMISSION_DENIED'],
    ['PermissionDeniedError', 'PERMISSION_DENIED'],
    ['NotFoundError', 'NO_MICROPHONE'],
    ['DevicesNotFoundError', 'NO_MICROPHONE'],
    ['NotReadableError', 'MICROPHONE_IN_USE'],
    ['TrackStartError', 'MICROPHONE_IN_USE'],
    ['SecurityError', 'UNSUPPORTED_BROWSER'],
    ['AbortError', 'AUDIO_CAPTURE_FAILED'],
  ] as const)('maps %s to %s', (name, expected) => {
    expect(classifyMicrophoneError(Object.assign(new Error('mic'), { name }))).toBe(expected);
  });

  it('handles non-Error values safely', () => {
    expect(classifyMicrophoneError(null)).toBe('AUDIO_CAPTURE_FAILED');
  });
});

describe('classifyVoiceHttpError', () => {
  it('reports unconfigured server explicitly', () => {
    expect(
      classifyVoiceHttpError('transcribe', 503, 'Voice service is not configured. Set OPENAI_API_KEY.'),
    ).toBe('VOICE_NOT_CONFIGURED');
    expect(
      classifyVoiceHttpError('speak', 503, 'Voice service is not configured. Set OPENAI_API_KEY.'),
    ).toBe('VOICE_NOT_CONFIGURED');
  });

  it('separates transcription and synthesis failures', () => {
    expect(classifyVoiceHttpError('transcribe', 503, 'Speech recognition failed.')).toBe(
      'TRANSCRIPTION_FAILED',
    );
    expect(classifyVoiceHttpError('speak', 500)).toBe('SYNTHESIS_FAILED');
  });

  it('provides a non-empty message for every error kind', () => {
    for (const message of Object.values(VOICE_ERROR_MESSAGES)) {
      expect(message.trim().length).toBeGreaterThan(0);
    }
  });
});
