/**
 * Transport contracts for the Phase 1 AI brdr voice assistant and Voice Selection Studio.
 * These schemas contain no credentials or audio payloads.
 */
import { z } from 'zod';
import { ASSISTANT_SPOKEN_PRONUNCIATION, CREATOR_NAME } from './identity.js';

export const VoiceStateSchema = z.enum([
  'idle',
  'requesting-microphone',
  'listening',
  'processing',
  'speaking',
  'error',
]);
export type VoiceState = z.infer<typeof VoiceStateSchema>;

export const VoiceErrorKindSchema = z.enum([
  'UNSUPPORTED_BROWSER',
  'PERMISSION_DENIED',
  'NO_MICROPHONE',
  'MICROPHONE_IN_USE',
  'AUDIO_CAPTURE_FAILED',
  'EMPTY_TRANSCRIPT',
  'VOICE_NOT_CONFIGURED',
  'TRANSCRIPTION_FAILED',
  'SYNTHESIS_FAILED',
  'PLAYBACK_FAILED',
  'BROWSER_TTS_UNAVAILABLE',
  'NO_VOICE_FOR_LANGUAGE',
  'SPEECH_TIMEOUT',
  'SPEECH_SYNTHESIS_FAILED',
  'UNKNOWN',
]);
export type VoiceErrorKind = z.infer<typeof VoiceErrorKindSchema>;

/**
 * All 13 built-in voices documented for `gpt-4o-mini-tts`
 * (OpenAI Text-to-speech guide / Create speech reference, verified 2026-12-29).
 * OpenAI does not publish per-voice gender labels; loudness, softness and
 * female-sounding impressions are subjective and must be judged by listening.
 */
export const TTS_VOICES = [
  'alloy',
  'ash',
  'ballad',
  'coral',
  'echo',
  'fable',
  'nova',
  'onyx',
  'sage',
  'shimmer',
  'verse',
  'marin',
  'cedar',
] as const;
export type TtsVoice = (typeof TTS_VOICES)[number];
export const TtsVoiceSchema = z.enum(TTS_VOICES);

export const TtsProviderSchema = z.enum(['openai', 'browser']);
export type TtsProvider = z.infer<typeof TtsProviderSchema>;

/** A user-approved browser Web Speech voice, resolved on the current machine. */
export const BrowserVoicePreferenceSchema = z.object({
  voiceName: z.string().trim().min(1).max(200),
  voiceURI: z.string().trim().min(1).max(300),
  lang: z.string().trim().min(2).max(35),
  localService: z.boolean(),
});
export type BrowserVoicePreference = z.infer<typeof BrowserVoicePreferenceSchema>;

/** Identical sentences used for every audition (both OpenAI and free browser voices). */
export const VOICE_AUDITION_SENTENCES = {
  english: `Hello, I am ${ASSISTANT_SPOKEN_PRONUNCIATION}, your personal AI assistant created by ${CREATOR_NAME}.`,
  hindi: `नमस्ते, मेरा नाम ${ASSISTANT_SPOKEN_PRONUNCIATION} है। मुझे ${CREATOR_NAME} ने बनाया है।`,
} as const;
export type AuditionLanguage = keyof typeof VOICE_AUDITION_SENTENCES;
export const AuditionLanguageSchema = z.enum(['english', 'hindi']);

export const TranscribeResponseSchema = z.object({
  text: z.string().trim(),
});
export type TranscribeResponse = z.infer<typeof TranscribeResponseSchema>;

export const SpeakRequestSchema = z.object({
  text: z.string().trim().min(1).max(1000),
});
export type SpeakRequest = z.infer<typeof SpeakRequestSchema>;

/** Only non-sensitive configuration flags and model/voice names; never contains keys. */
export const VoiceStatusResponseSchema = z.object({
  configured: z.boolean(),
  sttModel: z.string(),
  ttsModel: z.string(),
  ttsVoice: z.string(),
  /** True only after the user personally approves a voice in the Selection Studio. */
  approvedByUser: z.boolean(),
  ttsProvider: TtsProviderSchema.default('openai'),
  browserVoice: BrowserVoicePreferenceSchema.nullable().default(null),
});
export type VoiceStatusResponse = z.infer<typeof VoiceStatusResponseSchema>;

export const AuditionRequestSchema = z.object({
  voice: TtsVoiceSchema,
  language: AuditionLanguageSchema,
  /** Server-enforced gate: no paid OpenAI call is made unless this is literally true. */
  confirmPaidRequest: z.literal(true),
});
export type AuditionRequest = z.infer<typeof AuditionRequestSchema>;

export const VoiceSelectionSourceSchema = z.enum(['env-default', 'user-approval']);
export type VoiceSelectionSource = z.infer<typeof VoiceSelectionSourceSchema>;

/** Defaults keep previously saved selection files valid without migration. */
export const VoiceSelectionSchema = z.object({
  voice: z.string().trim().min(1),
  provider: TtsProviderSchema.default('openai'),
  browserVoice: BrowserVoicePreferenceSchema.nullable().default(null),
  approvedByUser: z.boolean(),
  source: VoiceSelectionSourceSchema,
  selectedAt: z.string().nullable(),
});
export type VoiceSelection = z.infer<typeof VoiceSelectionSchema>;

/**
 * Backward-compatible: existing `{ voice, confirmSelection: true }` still selects OpenAI,
 * while browser voices are selected with `{ provider: 'browser', browserVoice, confirmSelection: true }`.
 */
export const SelectVoiceRequestSchema = z.union([
  z.object({
    provider: z.literal('openai').optional(),
    voice: TtsVoiceSchema,
    confirmSelection: z.literal(true),
  }),
  z.object({
    provider: z.literal('browser'),
    browserVoice: BrowserVoicePreferenceSchema,
    confirmSelection: z.literal(true),
  }),
]);
export type SelectVoiceRequest = z.infer<typeof SelectVoiceRequestSchema>;

/** Full, non-sensitive Voice Selection Studio state. */
export const VoiceStudioStatusSchema = VoiceStatusResponseSchema.extend({
  availableVoices: z.array(TtsVoiceSchema),
  auditionSentences: z.object({
    english: z.literal(VOICE_AUDITION_SENTENCES.english),
    hindi: z.literal(VOICE_AUDITION_SENTENCES.hindi),
  }),
  selectionSource: VoiceSelectionSourceSchema,
  selectedAt: z.string().nullable(),
});
export type VoiceStudioStatus = z.infer<typeof VoiceStudioStatusSchema>;

/** Maximum accepted audio upload (bytes) and spoken response text length. */
export const MAX_VOICE_AUDIO_BYTES = 5 * 1024 * 1024;
export const MAX_SPEAK_TEXT_CHARS = 1000;
