import {
  ASSISTANT_SPOKEN_PRONUNCIATION,
  CREATOR_NAME,
  TTS_VOICES,
  VOICE_AUDITION_SENTENCES,
  type AuditionLanguage,
  type TtsVoice,
  type VoiceSelection,
  type VoiceStatusResponse,
  type VoiceStudioStatus,
} from '@ai-brdr/shared';
import OpenAI from 'openai';
import { toFile } from 'openai';
import type { AppEnv } from '../../config/env.js';
import { defaultSelection, type VoiceSelectionStore } from '../../config/voice-selection.js';
import { AppError } from '../../utils/app-error.js';
import type { Logger } from '../../utils/logger.js';

/**
 * Central voice instructions: spoken identity always comes from @ai-brdr/shared
 * so text UI, transcript handling and TTS agree on 'AI brdr' and the creator name.
 * Audition samples use these exact same instructions for a fair comparison.
 */
export const VOICE_INSTRUCTIONS =
  `You are ${ASSISTANT_SPOKEN_PRONUNCIATION}, a warm, respectful personal AI assistant created by ${CREATOR_NAME}. ` +
  'Speak in a pleasant, sweet, natural voice with a calm and friendly delivery. ' +
  'Match the language of the input naturally in Hindi, English, or Hinglish with clear pronunciation. ' +
  `Always introduce yourself as ${ASSISTANT_SPOKEN_PRONUNCIATION} and never use any other name.`;

const NOT_CONFIGURED_MESSAGE =
  'Voice service is not configured. Set OPENAI_API_KEY on the server to enable speech.';

const MIME_EXTENSIONS: Readonly<Record<string, string>> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/flac': 'flac',
};

export const SUPPORTED_AUDIO_TYPES: readonly string[] = [
  ...Object.keys(MIME_EXTENSIONS),
  'application/octet-stream',
];

export interface VoiceService {
  status(): VoiceStatusResponse;
  studioStatus(): VoiceStudioStatus;
  selection(): VoiceSelection;
  transcribe(audio: Buffer, contentType: string): Promise<string>;
  speak(text: string): Promise<Buffer>;
  speakAudition(voice: TtsVoice, language: AuditionLanguage): Promise<Buffer>;
}

export function createVoiceService(
  env: AppEnv,
  logger: Logger,
  client?: OpenAI,
  selectionStore: VoiceSelectionStore = {
    current: () => defaultSelection(env.OPENAI_TTS_VOICE),
    select: async () => defaultSelection(env.OPENAI_TTS_VOICE),
  },
): VoiceService {
  const getClient = (): OpenAI => {
    if (client) return client;
    if (!env.OPENAI_API_KEY) {
      throw new AppError(503, 'SERVICE_UNAVAILABLE', NOT_CONFIGURED_MESSAGE);
    }
    return new OpenAI({ apiKey: env.OPENAI_API_KEY });
  };

  const synthesize = async (text: string, voice: string, stage: 'tts' | 'audition'): Promise<Buffer> => {
    if (env.OPENAI_API_KEY === undefined && !client) {
      throw new AppError(503, 'SERVICE_UNAVAILABLE', NOT_CONFIGURED_MESSAGE);
    }
    const openai = getClient();
    const startedAt = Date.now();
    try {
      const response = await openai.audio.speech.create({
        model: env.OPENAI_TTS_MODEL,
        voice,
        input: text,
        instructions: VOICE_INSTRUCTIONS,
        response_format: 'mp3',
      });
      const audio = Buffer.from(await response.arrayBuffer());
      logger.info('voice synthesis completed', {
        stage,
        model: env.OPENAI_TTS_MODEL,
        voice,
        audioBytes: audio.byteLength,
        durationMs: Date.now() - startedAt,
      });
      return audio;
    } catch (error) {
      logger.warn('voice synthesis failed', {
        stage,
        model: env.OPENAI_TTS_MODEL,
        voice,
        errorName: error instanceof Error ? error.name : 'UnknownError',
        durationMs: Date.now() - startedAt,
      });
      throw new AppError(
        503,
        'SERVICE_UNAVAILABLE',
        'Speech synthesis failed. Please check the server configuration and try again.',
      );
    }
  };

  const publicStatus = (): VoiceStatusResponse => {
    const selection = selectionStore.current();
    return {
      configured: env.OPENAI_API_KEY !== undefined || client !== undefined,
      sttModel: env.OPENAI_STT_MODEL,
      ttsModel: env.OPENAI_TTS_MODEL,
      ttsVoice: selection.voice,
      approvedByUser: selection.approvedByUser,
      ttsProvider: selection.provider,
      browserVoice: selection.browserVoice,
    };
  };

  return {
    selection(): VoiceSelection {
      return selectionStore.current();
    },

    status: publicStatus,

    studioStatus(): VoiceStudioStatus {
      const selection = selectionStore.current();
      return {
        ...publicStatus(),
        availableVoices: [...TTS_VOICES],
        auditionSentences: { ...VOICE_AUDITION_SENTENCES },
        selectionSource: selection.source,
        selectedAt: selection.selectedAt,
      };
    },

    async transcribe(audio: Buffer, contentType: string): Promise<string> {
      if (env.OPENAI_API_KEY === undefined && !client) {
        throw new AppError(503, 'SERVICE_UNAVAILABLE', NOT_CONFIGURED_MESSAGE);
      }
      const openai = getClient();
      const baseType = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
      const extension = MIME_EXTENSIONS[baseType] ?? 'webm';
      const file = await toFile(audio, `speech.${extension}`, { type: baseType || 'audio/webm' });

      const startedAt = Date.now();
      try {
        const result = await openai.audio.transcriptions.create({
          file,
          model: env.OPENAI_STT_MODEL,
          response_format: 'json',
        });
        logger.info('voice transcription completed', {
          stage: 'stt',
          model: env.OPENAI_STT_MODEL,
          audioBytes: audio.byteLength,
          durationMs: Date.now() - startedAt,
        });
        return typeof result.text === 'string' ? result.text.trim() : '';
      } catch (error) {
        logger.warn('voice transcription failed', {
          stage: 'stt',
          model: env.OPENAI_STT_MODEL,
          errorName: error instanceof Error ? error.name : 'UnknownError',
          durationMs: Date.now() - startedAt,
        });
        throw new AppError(
          503,
          'SERVICE_UNAVAILABLE',
          'Speech recognition failed. Please check the server configuration and try again.',
        );
      }
    },

    speak(text: string): Promise<Buffer> {
      const selection = selectionStore.current();
      if (selection.provider === 'browser') {
        throw new AppError(
          409,
          'BROWSER_VOICE_ACTIVE',
          'The approved AI brdr voice is a free browser voice; speech is synthesized locally in the browser.',
        );
      }
      return synthesize(text, selection.voice, 'tts');
    },

    speakAudition(voice: TtsVoice, language: AuditionLanguage): Promise<Buffer> {
      return synthesize(VOICE_AUDITION_SENTENCES[language], voice, 'audition');
    },
  };
}
