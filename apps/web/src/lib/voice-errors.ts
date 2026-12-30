import type { VoiceErrorKind } from '@ai-brdr/shared';

/** Maps real DOMException names from getUserMedia to an honest, specific error kind. */
export function classifyMicrophoneError(error: unknown): VoiceErrorKind {
  const name = error instanceof Error ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'PERMISSION_DENIED';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'NO_MICROPHONE';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'MICROPHONE_IN_USE';
    case 'SecurityError':
      return 'UNSUPPORTED_BROWSER';
    default:
      return 'AUDIO_CAPTURE_FAILED';
  }
}

/** Maps a real HTTP failure from the voice API to an honest error kind. */
export function classifyVoiceHttpError(
  operation: 'transcribe' | 'speak',
  status: number,
  message?: string,
): VoiceErrorKind {
  if (status === 503 && /not configured/i.test(message ?? '')) {
    return 'VOICE_NOT_CONFIGURED';
  }
  return operation === 'transcribe' ? 'TRANSCRIPTION_FAILED' : 'SYNTHESIS_FAILED';
}

export const VOICE_ERROR_MESSAGES: Readonly<Record<VoiceErrorKind, string>> = {
  UNSUPPORTED_BROWSER: 'This browser does not support secure microphone access.',
  PERMISSION_DENIED: 'Microphone permission was denied. Allow it in browser settings and retry.',
  NO_MICROPHONE: 'No microphone was found on this device.',
  MICROPHONE_IN_USE: 'The microphone is unavailable or in use by another application.',
  AUDIO_CAPTURE_FAILED: 'Audio capture failed. Check your microphone and try again.',
  EMPTY_TRANSCRIPT: 'No speech was recognized. Please speak closer to the microphone and retry.',
  VOICE_NOT_CONFIGURED:
    'Voice service is not configured. Set OPENAI_API_KEY on the server to enable speech.',
  TRANSCRIPTION_FAILED: 'Speech recognition failed. No transcript was produced.',
  SYNTHESIS_FAILED: 'Speech synthesis failed. No audio was generated.',
  PLAYBACK_FAILED: 'Audio playback failed on this device.',
  BROWSER_TTS_UNAVAILABLE:
    'This browser does not support Web Speech synthesis (window.speechSynthesis).',
  NO_VOICE_FOR_LANGUAGE:
    'No matching speech voice is installed in this browser. Install the language/voice pack in Windows Settings → Time & language → Speech, or choose an available voice.',
  SPEECH_TIMEOUT:
    'Browser speech stopped before finishing. Long utterances can be cut off by Chrome; try a shorter line or retry.',
  SPEECH_SYNTHESIS_FAILED: 'Browser speech synthesis failed to start.',
  UNKNOWN: 'An unexpected voice error occurred.',
};
