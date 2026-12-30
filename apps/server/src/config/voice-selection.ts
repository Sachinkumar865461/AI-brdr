import { readFileSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import {
  TtsVoiceSchema,
  VoiceSelectionSchema,
  type BrowserVoicePreference,
  type TtsVoice,
  type VoiceSelection,
} from '@ai-brdr/shared';
import type { Logger } from '../utils/logger.js';

/**
 * Central, server-side voice selection. Persisted locally (never in the browser)
 * so the web dashboard and future Electron client use the exact same voice.
 * The file is gitignored under `apps/server/data/`.
 */
export type SelectionUpdate =
  | { provider: 'openai'; voice: TtsVoice }
  | { provider: 'browser'; browserVoice: BrowserVoicePreference };

export interface VoiceSelectionStore {
  current(): VoiceSelection;
  select(update: SelectionUpdate): Promise<VoiceSelection>;
}

export function defaultSelection(envDefaultVoice: string): VoiceSelection {
  return {
    voice: envDefaultVoice,
    provider: 'openai',
    browserVoice: null,
    approvedByUser: false,
    source: 'env-default',
    selectedAt: null,
  };
}

function validSelection(parsed: VoiceSelection): boolean {
  if (!parsed.approvedByUser || parsed.source !== 'user-approval') return false;
  if (parsed.provider === 'browser') return parsed.browserVoice !== null;
  return TtsVoiceSchema.safeParse(parsed.voice).success;
}

export function createVoiceSelectionStore(
  filePath: string,
  envDefaultVoice: string,
  logger: Logger,
): VoiceSelectionStore {
  let state = defaultSelection(envDefaultVoice);

  // Load any prior user approval synchronously so startup status is accurate.
  // Legacy files without `provider` parse with the schema defaults (openai).
  try {
    const raw = readFileSync(filePath, 'utf8');
    const parsed = VoiceSelectionSchema.safeParse(JSON.parse(raw) as unknown);
    if (parsed.success && validSelection(parsed.data)) {
      state = parsed.data;
    } else {
      logger.warn('ignored invalid voice selection file; using provisional default', {
        stage: 'voice-selection',
      });
    }
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? String(error.code) : 'UnknownError';
    if (code !== 'ENOENT') {
      logger.warn('could not read voice selection file; using provisional default', {
        stage: 'voice-selection',
        errorCode: code,
      });
    }
  }

  return {
    current(): VoiceSelection {
      return { ...state };
    },

    async select(update: SelectionUpdate): Promise<VoiceSelection> {
      let next: VoiceSelection;
      if (update.provider === 'browser') {
        next = {
          voice: update.browserVoice.voiceName,
          provider: 'browser',
          browserVoice: update.browserVoice,
          approvedByUser: true,
          source: 'user-approval',
          selectedAt: new Date().toISOString(),
        };
      } else {
        const parsedVoice = TtsVoiceSchema.safeParse(update.voice);
        if (!parsedVoice.success) {
          throw new Error('Voice is not one of the supported built-in voices.');
        }
        next = {
          voice: parsedVoice.data,
          provider: 'openai',
          browserVoice: null,
          approvedByUser: true,
          source: 'user-approval',
          selectedAt: new Date().toISOString(),
        };
      }
      const validated = VoiceSelectionSchema.parse(next);
      await mkdir(dirname(filePath), { recursive: true });
      const tempPath = `${filePath}.${process.pid}.tmp`;
      await writeFile(tempPath, `${JSON.stringify(validated, null, 2)}\n`, { mode: 0o600 });
      await rename(tempPath, filePath);
      state = validated;
      logger.info('user approved AI brdr voice', {
        stage: 'voice-selection',
        provider: validated.provider,
        voice: validated.voice,
      });
      return { ...state };
    },
  };
}
