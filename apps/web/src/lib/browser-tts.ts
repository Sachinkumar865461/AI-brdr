import {
  ASSISTANT_SPOKEN_PRONUNCIATION,
  type AuditionLanguage,
  type BrowserVoicePreference,
  type VoiceErrorKind,
} from '@ai-brdr/shared';
import { VOICE_ERROR_MESSAGES } from './voice-errors';

function logTtsDebug(
  event: string,
  status: string,
  meta: Readonly<Record<string, string | number | boolean | null | undefined>> = {},
): void {
  const parts = [
    `[VOICE_DEBUG] [TTS] ${event}`,
    `status=${status}`,
    `timestamp=${new Date().toISOString()}`,
    ...Object.entries(meta)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => `${key}=${value === null ? 'null' : String(value)}`),
  ];
  console.warn(parts.join(' | '));
}

/** Ensures TTS engines pronounce the assistant name naturally as "AI Brother". */
export function normalizeSpokenAssistantName(text: string): string {
  return text
    .replace(/\bAI[- ]brdr\b/gi, ASSISTANT_SPOKEN_PRONUNCIATION)
    .replace(/\bbrdr\b/gi, 'Brother')
    .replace(/बी[\s.-]*आर[\s.-]*डी[\s.-]*आर/g, ASSISTANT_SPOKEN_PRONUNCIATION);
}

/** Splits multi-sentence text into short chunks to avoid Chrome desktop truncation. */
export function splitIntoSpeechChunks(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const parts = trimmed
    .match(/[^.!?।]+(?:[.!?।]+|$)/g)
    ?.map((part) => part.trim())
    .filter(Boolean);
  return parts && parts.length > 0 ? parts : [trimmed];
}

/** Language tags tried in priority order for each audition sentence. */
export const AUDITION_LANG_TAGS: Readonly<Record<AuditionLanguage, readonly string[]>> = {
  english: ['en-IN', 'en-US', 'en-GB', 'en'],
  hindi: ['hi-IN', 'hi'],
};

export interface BrowserVoiceInfo {
  readonly preference: BrowserVoicePreference;
  readonly label: string;
  /** True when the browser omitted voiceURI and a display-only name fallback was used. */
  readonly voiceURIFallback: boolean;
}

export interface SpeakOptions {
  /** Exact voiceURI of the user-approved browser voice; never silently substituted. */
  readonly preferredVoiceURI?: string;
  /** Ordered language tags (e.g. ['hi-IN', 'hi']). */
  readonly langTags?: readonly string[];
  /** Prefer on-device voices to keep local-first policy (default true). */
  readonly localOnly?: boolean;
}

export interface BrowserTts {
  supported(): boolean;
  listVoices(): Promise<BrowserVoiceInfo[]>;
  /** Subscribe to async voice-list updates (Chrome fires `voiceschanged`). Returns an unsubscribe fn. */
  onVoicesChanged(listener: () => void): () => void;
  findVoice(voiceURI: string): Promise<BrowserVoiceInfo | null>;
  /** Resolves with the voice spoken, or null when stopped before completion. */
  speak(text: string, options: SpeakOptions): Promise<BrowserVoiceInfo | null>;
  cancel(): void;
}

/** Named error so callers can display an honest, specific browser TTS message. */
export class BrowserTtsError extends Error {
  readonly kind: VoiceErrorKind;

  constructor(kind: VoiceErrorKind, message?: string) {
    super(message ?? VOICE_ERROR_MESSAGES[kind]);
    this.name = 'BrowserTtsError';
    this.kind = kind;
  }
}

export interface BrowserTtsDeps {
  readonly synthesis?: SpeechSynthesis | null;
  readonly Utterance?: typeof SpeechSynthesisUtterance | null;
  /** Watchdog for Chrome's ~15s abrupt-stop bug; defaults to 20s. */
  readonly watchdogMs?: number;
  /** Wait for async `voiceschanged` on first enumeration; defaults to 1500ms. */
  readonly voicesTimeoutMs?: number;
}

function normalizeVoice(voice: SpeechSynthesisVoice): BrowserVoiceInfo | null {
  const name = voice.name?.trim();
  const lang = voice.lang?.trim();
  if (!name || !lang) return null;
  const rawURI = voice.voiceURI?.trim() ?? '';
  const voiceURI = rawURI || name;
  const localService = Boolean(voice.localService);
  return {
    preference: {
      voiceName: name,
      voiceURI,
      lang,
      localService,
    },
    label: `${name} (${lang}${localService ? ', local' : ', online'})`,
    voiceURIFallback: rawURI.length === 0,
  };
}

function matchesLangTags(voice: BrowserVoiceInfo, langTags: readonly string[]): boolean {
  const lang = voice.preference.lang.toLowerCase();
  return langTags.some((tag) => {
    const wanted = tag.toLowerCase();
    return lang === wanted || lang.startsWith(`${wanted}-`);
  });
}

function findVoiceForLangTags(
  candidates: readonly BrowserVoiceInfo[],
  langTags: readonly string[],
): BrowserVoiceInfo | null {
  // Local voices first, then online voices (only when the caller allowed them).
  const ordered = [...candidates].sort(
    (a, b) => Number(b.preference.localService) - Number(a.preference.localService),
  );
  for (const tag of langTags) {
    const wanted = tag.toLowerCase();
    const exact = ordered.find((v) => v.preference.lang.toLowerCase() === wanted);
    if (exact) return exact;
    const prefix = ordered.find((v) => v.preference.lang.toLowerCase().startsWith(`${wanted}-`));
    if (prefix) return prefix;
  }
  return null;
}

/** Honest summary of what the browser actually exposes, used in diagnostics and fallback errors. */
export function describeAvailableVoices(voices: readonly BrowserVoiceInfo[]): string {
  const byLang = new Map<string, string[]>();
  for (const voice of voices) {
    const list = byLang.get(voice.preference.lang) ?? [];
    list.push(voice.preference.voiceName);
    byLang.set(voice.preference.lang, list);
  }
  return [...byLang.entries()]
    .map(([lang, names]) => `${lang} (${names.join(', ')})`)
    .join('; ');
}

/**
 * Pure voice resolution. Exact approved voiceURI is never replaced silently;
 * local-first policy applies even to a preferred voice unless online voices are allowed.
 * When the reply language is specified, an incompatible approved voice is never forced.
 */
export function pickBrowserVoice(
  voices: readonly BrowserVoiceInfo[],
  options: SpeakOptions,
): BrowserVoiceInfo | null {
  const pool = options.localOnly === false ? voices : voices.filter((v) => v.preference.localService);
  const langTags = options.langTags ?? [];
  if (options.preferredVoiceURI) {
    const preferred =
      pool.find((item) => item.preference.voiceURI === options.preferredVoiceURI) ??
      pool.find((item) => item.preference.voiceName === options.preferredVoiceURI) ??
      null;
    if (!preferred) return null;
    if (langTags.length === 0 || matchesLangTags(preferred, langTags)) return preferred;
    // Approved voice speaks another language: use a matching voice if available,
    // otherwise report NO_VOICE_FOR_LANGUAGE instead of silently mismatching.
    return findVoiceForLangTags(pool, langTags);
  }
  return findVoiceForLangTags(pool, langTags);
}

export function createBrowserTts(deps: BrowserTtsDeps = {}): BrowserTts {
  const getSynthesis = (): SpeechSynthesis | null => {
    if (deps.synthesis !== undefined) return deps.synthesis;
    if (typeof window === 'undefined') return null;
    return window.speechSynthesis ?? null;
  };
  const getUtterance = (): (typeof SpeechSynthesisUtterance | null) => {
    if (deps.Utterance !== undefined) return deps.Utterance;
    if (typeof window === 'undefined') return null;
    return typeof SpeechSynthesisUtterance === 'undefined' ? null : SpeechSynthesisUtterance;
  };

  let watchdog: ReturnType<typeof setTimeout> | null = null;
  let activeDone: (() => void) | null = null;
  let generation = 0;

  const clearWatchdog = (): void => {
    if (watchdog !== null) {
      clearTimeout(watchdog);
      watchdog = null;
    }
  };

  const cancel = (): void => {
    generation += 1;
    clearWatchdog();
    const done = activeDone;
    activeDone = null;
    const synthesis = getSynthesis();
    if (synthesis && (done !== null || synthesis.speaking || synthesis.pending)) {
      synthesis.cancel();
    }
    if (done) done();
  };

  const supported = (): boolean => {
    const synthesis = getSynthesis();
    return (
      typeof synthesis?.getVoices === 'function' &&
      typeof synthesis?.speak === 'function' &&
      typeof synthesis?.cancel === 'function' &&
      typeof getUtterance() === 'function'
    );
  };

  const listVoices = async (): Promise<BrowserVoiceInfo[]> => {
    const synthesis = getSynthesis();
    if (!supported() || !synthesis) return [];
    const read = (): BrowserVoiceInfo[] =>
      synthesis
        .getVoices()
        .map(normalizeVoice)
        .filter((voice): voice is BrowserVoiceInfo => voice !== null);

    const initial = read();
    if (initial.length > 0) return initial;

    // Chrome loads voice lists asynchronously via `voiceschanged`.
    const timeoutMs = deps.voicesTimeoutMs ?? 1500;
    await new Promise<void>((resolve) => {
      let finished = false;
      const finish = (): void => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        if (typeof synthesis.removeEventListener === 'function') {
          synthesis.removeEventListener('voiceschanged', finish);
        }
        resolve();
      };
      const timer = setTimeout(finish, timeoutMs);
      if (typeof synthesis.addEventListener === 'function') {
        synthesis.addEventListener('voiceschanged', finish, { once: true });
      } else {
        finish();
      }
    });
    return read();
  };

  return {
    supported,
    listVoices,

    onVoicesChanged(listener: () => void): () => void {
      const synthesis = getSynthesis();
      if (!synthesis || typeof synthesis.addEventListener !== 'function') return () => {};
      synthesis.addEventListener('voiceschanged', listener);
      return () => {
        if (typeof synthesis.removeEventListener === 'function') {
          synthesis.removeEventListener('voiceschanged', listener);
        }
      };
    },

    async findVoice(voiceURI: string): Promise<BrowserVoiceInfo | null> {
      const voices = await listVoices();
      return pickBrowserVoice(voices, { preferredVoiceURI: voiceURI });
    },

    async speak(text: string, options: SpeakOptions): Promise<BrowserVoiceInfo | null> {
      const synthesis = getSynthesis();
      const Utterance = getUtterance();
      if (!supported() || !synthesis || !Utterance) {
        throw new BrowserTtsError('BROWSER_TTS_UNAVAILABLE');
      }
      const spokenText = normalizeSpokenAssistantName(text).trim();
      if (!spokenText) {
        throw new BrowserTtsError('SPEECH_SYNTHESIS_FAILED', 'No text was provided for speech.');
      }
      const runId = ++generation;
      const isCurrentRun = (): boolean => runId === generation;
      clearWatchdog();
      const previousDone = activeDone;
      activeDone = null;
      if (previousDone) previousDone();
      if (previousDone !== null || synthesis.speaking || synthesis.pending) {
        synthesis.cancel();
      }
      const voices = await listVoices();
      if (!isCurrentRun()) return null;
      if (voices.length === 0) {
        throw new BrowserTtsError('BROWSER_TTS_UNAVAILABLE');
      }
      const voice = pickBrowserVoice(voices, options);
      if (!voice) {
        const onlineBlocked =
          options.localOnly !== false &&
          Boolean(options.preferredVoiceURI) &&
          voices.some(
            (item) =>
              !item.preference.localService &&
              (item.preference.voiceURI === options.preferredVoiceURI ||
                item.preference.voiceName === options.preferredVoiceURI),
          );
        if (onlineBlocked) {
          throw new BrowserTtsError(
            'BROWSER_TTS_UNAVAILABLE',
            'This is an online browser voice. Enable online browser voices before playing it; ' +
              'spoken text may be sent to Microsoft/Google.',
          );
        }
        const languages = (options.langTags ?? []).join(', ');
        const available = describeAvailableVoices(voices);
        logTtsDebug('TTS_NO_VOICE_FOR_LANGUAGE', 'unavailable', {
          requestedLangTags: languages,
          preferredVoiceURI: options.preferredVoiceURI ?? null,
          localOnly: options.localOnly !== false,
          availableVoices: available,
          totalVoices: voices.length,
        });
        throw new BrowserTtsError(
          'NO_VOICE_FOR_LANGUAGE',
          `No installed browser voice matches ${languages}. ` +
            `Available browser voices: ${available || 'none'}. ` +
            'The reply is shown in text; no mismatched voice was silently substituted and no paid ' +
            'TTS was called. Install a matching speech voice (Windows Settings → Time & language → Speech) ' +
            'or open the app in a browser that provides a real hi-IN voice.',
        );
      }

      const chunks = splitIntoSpeechChunks(spokenText);
      const rawVoices = synthesis.getVoices();
      const matchedVoice =
        rawVoices.find((v) => v.voiceURI === voice.preference.voiceURI) ??
        rawVoices.find((v) => v.name === voice.preference.voiceName) ??
        null;

      const switchedFromPreferred =
        Boolean(options.preferredVoiceURI) &&
        voice.preference.voiceURI !== options.preferredVoiceURI &&
        voice.preference.voiceName !== options.preferredVoiceURI;
      logTtsDebug('TTS_VOICE_RESOLVED', matchedVoice !== null ? 'success' : 'missing', {
        voiceAvailable: matchedVoice !== null,
        requestedURI: options.preferredVoiceURI ?? null,
        requestedLangTags: (options.langTags ?? []).join(','),
        matchedName: matchedVoice?.name ?? null,
        matchedLang: matchedVoice?.lang ?? null,
        localService: voice.preference.localService,
        switchedFromPreferred,
        totalVoices: rawVoices.length,
        totalChunks: chunks.length,
      });
      if (!voice.preference.localService) {
        logTtsDebug('TTS_ONLINE_VOICE_NOTICE', 'online', {
          matchedName: voice.preference.voiceName,
          matchedLang: voice.preference.lang,
          notice:
            'Using an online browser speechSynthesis voice; spoken text is sent to the browser voice provider (e.g. Microsoft), not to OpenAI.',
        });
      }

      for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex += 1) {
        const chunk = chunks[chunkIndex];
        if (!chunk || !isCurrentRun()) return null;
        const completed = await new Promise<boolean>((resolve, reject) => {
          clearWatchdog();
          let settled = false;
          const finish = (error?: BrowserTtsError, ok = true): void => {
            if (settled) return;
            settled = true;
            activeDone = null;
            clearWatchdog();
            utterance.onstart = null;
            utterance.onend = null;
            utterance.onerror = null;
            if (error) reject(error);
            else resolve(ok);
          };
          activeDone = () => finish(undefined, false);

          const utterance = new Utterance(chunk);
          utterance.voice = matchedVoice;
          utterance.lang = voice.preference.lang;
          utterance.rate = 1;
          utterance.pitch = 1;
          utterance.volume = 1;
          utterance.onstart = () => {
            logTtsDebug('TTS_START', 'speaking', {
              voiceAvailable: matchedVoice !== null,
              chunkIndex,
              totalChunks: chunks.length,
              chunkLength: chunk.length,
            });
          };
          utterance.onend = () => {
            logTtsDebug('TTS_END', 'completed', {
              chunkIndex,
              totalChunks: chunks.length,
              isCurrentRun: isCurrentRun(),
            });
            finish(undefined, isCurrentRun());
          };
          utterance.onerror = (event: SpeechSynthesisErrorEvent) => {
            logTtsDebug(
              'TTS_ERROR',
              event.error === 'interrupted' || event.error === 'canceled' ? 'interrupted' : 'error',
              {
                errorCode: event.error,
                chunkIndex,
                totalChunks: chunks.length,
                isCurrentRun: isCurrentRun(),
              },
            );
            if (event.error === 'interrupted' || event.error === 'canceled' || !isCurrentRun()) {
              finish(undefined, false);
              return;
            }
            finish(new BrowserTtsError('SPEECH_SYNTHESIS_FAILED'));
          };

          // Chrome desktop can stop long utterances around 15s without firing `end`.
          // Speaking sentence-by-sentence with a per-chunk watchdog prevents truncation.
          watchdog = setTimeout(() => {
            logTtsDebug('TTS_WATCHDOG_TIMEOUT', 'timeout', {
              chunkIndex,
              totalChunks: chunks.length,
              isCurrentRun: isCurrentRun(),
            });
            if (!isCurrentRun()) {
              finish(undefined, false);
              return;
            }
            synthesis.cancel();
            finish(new BrowserTtsError('SPEECH_TIMEOUT'));
          }, deps.watchdogMs ?? 20000);

          try {
            synthesis.speak(utterance);
          } catch {
            finish(new BrowserTtsError('SPEECH_SYNTHESIS_FAILED'));
          }
        });
        if (!completed) return null;
      }

      return isCurrentRun() ? voice : null;
    },

    cancel,
  };
}

export const browserTts = createBrowserTts();
