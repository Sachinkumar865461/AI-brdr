import type { VoiceErrorKind } from '@ai-brdr/shared';

/** Supported BCP-47 speech recognition languages for Hindi and English input. */
export const RECOGNITION_LANGUAGES = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'hi-IN', label: 'Hindi (India)' },
  { code: 'en-US', label: 'English (US)' },
] as const;

export type RecognitionLang = (typeof RECOGNITION_LANGUAGES)[number]['code'];

export const DEFAULT_RECOGNITION_LANG: RecognitionLang = 'en-IN';
/** Disabled by default so listening stays open until manual Stop or Cancel. */
export const DEFAULT_SILENCE_TIMEOUT_MS = 0;
/** Watchdog for browsers that leave SpeechRecognition.start() pending forever. */
export const DEFAULT_START_TIMEOUT_MS = 15_000;

/** Electron's Chromium build lacks Google's proprietary speech service credentials. */
export function isElectronRenderer(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Electron\//i.test(navigator.userAgent ?? '');
}

const ELECTRON_STT_UNAVAILABLE_MESSAGE =
  'Web Speech Recognition is not available in this Electron window: Electron uses Chromium without ' +
  "Google's proprietary speech service credentials, so recognition fails with a network error even " +
  'when the microphone and internet work. Open AI Brother in Google Chrome or Edge for free browser ' +
  'recognition (which may send audio to an online vendor service; it is not local/offline), or ' +
  'explicitly approve another STT option. No paid API was called.';

/** Minimal subset of the Web Speech Recognition API used by AI brdr. */
export interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
}

export interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

export interface SpeechRecognitionResultListLike {
  readonly length: number;
  readonly [index: number]: SpeechRecognitionResultLike | undefined;
}

export interface SpeechRecognitionEventLike {
  readonly resultIndex?: number;
  readonly results: SpeechRecognitionResultListLike;
}

export interface SpeechRecognitionErrorEventLike {
  readonly error: string;
  readonly message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export interface BrowserSttResult {
  /** Combined finalized + interim transcript for live display. */
  readonly transcript: string;
  /** Finalized text received so far. */
  readonly finalTranscript: string;
  /** Non-final hypothesis text currently being recognized. */
  readonly interimTranscript: string;
}

/** Named error so callers can display an honest, specific browser STT message. */
export class BrowserSttError extends Error {
  readonly kind: VoiceErrorKind;

  constructor(kind: VoiceErrorKind, message: string) {
    super(message);
    this.name = 'BrowserSttError';
    this.kind = kind;
  }
}

export interface BrowserSttStartOptions {
  readonly lang: RecognitionLang;
  readonly silenceTimeoutMs?: number | undefined;
  readonly onStart?: (() => void) | undefined;
  readonly onResult?: ((result: BrowserSttResult) => void) | undefined;
  /** Fires immediately and at most once for each newly finalized (`isFinal`) utterance. */
  readonly onFinalUtterance?: ((utterance: string, resultIndex: number) => void) | undefined;
  readonly onEnd?: ((finalTranscript: string) => void) | undefined;
  readonly onCancel?: (() => void) | undefined;
  readonly onError?: ((error: BrowserSttError) => void) | undefined;
}

export interface BrowserStt {
  supported(): boolean;
  start(options: BrowserSttStartOptions): void;
  stop(): void;
  abort(): void;
}

export interface BrowserSttDeps {
  readonly Recognition?: SpeechRecognitionConstructor | null | undefined;
  readonly silenceTimeoutMs?: number | undefined;
  /** Timeout while waiting for recognition `onstart`; set 0 to disable. */
  readonly startTimeoutMs?: number | undefined;
}

interface SpeechRecognitionWindow extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

interface ActiveSession {
  readonly instance: SpeechRecognitionLike;
  readonly options: BrowserSttStartOptions;
  readonly silenceTimeoutMs: number;
  readonly startTimeoutMs: number;
  readonly emittedFinalIndices: Set<number>;
  silenceTimer: ReturnType<typeof setTimeout> | null;
  startTimer: ReturnType<typeof setTimeout> | null;
  cancelled: boolean;
  hadError: boolean;
  settled: boolean;
  finalText: string;
  interimText: string;
}

/** Maps Web Speech Recognition error codes to existing VoiceErrorKind values. */
export function mapRecognitionError(errorCode: string): {
  readonly kind: VoiceErrorKind;
  readonly message: string;
} {
  switch (errorCode) {
    case 'not-allowed':
      return {
        kind: 'PERMISSION_DENIED',
        message:
          'Microphone or speech recognition permission was denied. Allow access in browser settings and retry.',
      };
    case 'service-not-allowed':
      return {
        kind: 'PERMISSION_DENIED',
        message:
          'This browser blocked access to its speech recognition service. Check browser settings and retry.',
      };
    case 'audio-capture':
      return {
        kind: 'AUDIO_CAPTURE_FAILED',
        message:
          'Audio capture failed. Check that a microphone is connected and not in use by another app.',
      };
    case 'no-speech':
      return {
        kind: 'EMPTY_TRANSCRIPT',
        message: 'No speech was recognized. Please speak closer to the microphone and retry.',
      };
    case 'network':
      return {
        kind: 'TRANSCRIPTION_FAILED',
        message: isElectronRenderer()
          ? ELECTRON_STT_UNAVAILABLE_MESSAGE
          : 'Browser speech recognition could not reach its online recognition service. ' +
            'Check your internet connection and browser speech-service settings and retry. ' +
            'This feature may send audio to an online vendor service; it is not local/offline.',
      };
    case 'language-not-supported':
      return {
        kind: 'TRANSCRIPTION_FAILED',
        message:
          'The selected recognition language is not supported by this browser. Try another language option.',
      };
    case 'bad-grammar':
      return {
        kind: 'TRANSCRIPTION_FAILED',
        message: 'Browser speech recognition could not process the speech input. Please retry.',
      };
    default:
      return {
        kind: 'TRANSCRIPTION_FAILED',
        message: 'Browser speech recognition failed. No transcript was produced.',
      };
  }
}

function classifyStartError(error: unknown): BrowserSttError {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return new BrowserSttError(
      'PERMISSION_DENIED',
      'Microphone permission was denied. Allow it in browser settings and retry.',
    );
  }
  if (name === 'SecurityError') {
    return new BrowserSttError(
      'UNSUPPORTED_BROWSER',
      'This browser does not allow speech recognition in this context.',
    );
  }
  return new BrowserSttError(
    'AUDIO_CAPTURE_FAILED',
    'Could not start browser speech recognition. Please retry.',
  );
}

function extractTranscript(results: SpeechRecognitionResultListLike): BrowserSttResult {
  const finalParts: string[] = [];
  const interimParts: string[] = [];

  for (let i = 0; i < results.length; i += 1) {
    const result = results[i];
    if (!result) continue;
    const text = result[0]?.transcript.trim() ?? '';
    if (!text) continue;
    if (result.isFinal) {
      finalParts.push(text);
    } else {
      interimParts.push(text);
    }
  }

  const finalTranscript = finalParts.join(' ');
  const interimTranscript = interimParts.join(' ');
  const transcript = [finalTranscript, interimTranscript].filter(Boolean).join(' ');
  return { transcript, finalTranscript, interimTranscript };
}

function detachHandlers(instance: SpeechRecognitionLike): void {
  instance.onstart = null;
  instance.onresult = null;
  instance.onerror = null;
  instance.onend = null;
}

function logSttDebug(
  event: string,
  status: string,
  meta: Readonly<Record<string, string | number | boolean | null | undefined>> = {},
): void {
  const parts = [
    `[VOICE_DEBUG] [STT] ${event}`,
    `status=${status}`,
    `timestamp=${new Date().toISOString()}`,
    ...Object.entries(meta)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => `${key}=${value === null ? 'null' : String(value)}`),
  ];
  console.warn(parts.join(' | '));
}

function clearSilenceTimer(session: ActiveSession): void {
  if (session.silenceTimer !== null) {
    clearTimeout(session.silenceTimer);
    session.silenceTimer = null;
  }
}

function clearStartTimer(session: ActiveSession): void {
  if (session.startTimer !== null) {
    clearTimeout(session.startTimer);
    session.startTimer = null;
  }
}

export function createBrowserStt(deps: BrowserSttDeps = {}): BrowserStt {
  const getConstructor = (): SpeechRecognitionConstructor | null => {
    if (deps.Recognition !== undefined) return deps.Recognition;
    if (typeof window === 'undefined') return null;
    const win = window as SpeechRecognitionWindow;
    return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
  };

  let active: ActiveSession | null = null;

  const supported = (): boolean => typeof getConstructor() === 'function';

  const scheduleSilenceStop = (session: ActiveSession): void => {
    clearSilenceTimer(session);
    if (
      session.silenceTimeoutMs <= 0 ||
      session.cancelled ||
      session.settled ||
      session.hadError
    ) {
      return;
    }
    session.silenceTimer = setTimeout(() => {
      if (active !== session || session.cancelled || session.settled || session.hadError) return;
      session.silenceTimer = null;
      try {
        session.instance.stop();
      } catch {
        // Ignore InvalidStateError if the browser already stopped listening.
      }
    }, session.silenceTimeoutMs);
  };

  const abort = (): void => {
    if (!active) return;
    const session = active;
    active = null;
    clearSilenceTimer(session);
    clearStartTimer(session);
    session.cancelled = true;
    session.settled = true;
    detachHandlers(session.instance);
    try {
      session.instance.abort();
    } catch {
      // Some browsers throw if abort() runs after recognition already stopped.
    }
    session.options.onCancel?.();
  };

  const stop = (): void => {
    if (!active || active.settled) return;
    clearSilenceTimer(active);
    try {
      active.instance.stop();
    } catch {
      // Ignore InvalidStateError if the browser already stopped listening.
    }
  };

  const start = (options: BrowserSttStartOptions): void => {
    const Constructor = getConstructor();
    if (typeof Constructor !== 'function') {
      options.onError?.(
        new BrowserSttError(
          'UNSUPPORTED_BROWSER',
          'This browser does not support Web Speech Recognition. Try Chrome or Edge on Windows.',
        ),
      );
      return;
    }

    if (active) {
      abort();
    }

    const instance = new Constructor();
    instance.lang = options.lang;
    // Keep listening across normal pauses between words and sentences until the
    // user manually stops or cancels (silenceTimeoutMs defaults to 0 / disabled).
    instance.continuous = true;
    instance.interimResults = true;
    instance.maxAlternatives = 1;

    const session: ActiveSession = {
      instance,
      options,
      silenceTimeoutMs:
        options.silenceTimeoutMs ?? deps.silenceTimeoutMs ?? DEFAULT_SILENCE_TIMEOUT_MS,
      startTimeoutMs: deps.startTimeoutMs ?? DEFAULT_START_TIMEOUT_MS,
      emittedFinalIndices: new Set<number>(),
      silenceTimer: null,
      startTimer: null,
      cancelled: false,
      hadError: false,
      settled: false,
      finalText: '',
      interimText: '',
    };
    active = session;

    instance.onstart = () => {
      if (active !== session || session.cancelled || session.settled) return;
      clearStartTimer(session);
      logSttDebug('STT_START', 'success', {
        lang: instance.lang,
        continuous: instance.continuous,
        interimResults: instance.interimResults,
        runtime: isElectronRenderer() ? 'electron' : 'browser',
      });
      options.onStart?.();
    };

    instance.onresult = (event) => {
      if (active !== session || session.cancelled || session.settled) return;
      clearStartTimer(session);
      const result = extractTranscript(event.results);
      session.finalText = result.finalTranscript;
      session.interimText = result.interimTranscript;
      const isFinalFlags: boolean[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        isFinalFlags.push(Boolean(event.results[i]?.isFinal));
      }
      logSttDebug('STT_ONRESULT', 'success', {
        resultIndex: event.resultIndex ?? null,
        resultCount: event.results.length,
        finalResult: isFinalFlags.some(Boolean),
        isFinalFlags: isFinalFlags.join(','),
        finalLength: result.finalTranscript.length,
        interimLength: result.interimTranscript.length,
      });
      options.onResult?.(result);
      if (result.transcript.length > 0) {
        scheduleSilenceStop(session);
      }

      if (options.onFinalUtterance) {
        const startIndex = Math.max(0, event.resultIndex ?? 0);
        const newlyFinalized: Array<{ readonly index: number; readonly text: string }> = [];
        for (let i = startIndex; i < event.results.length; i += 1) {
          if (session.emittedFinalIndices.has(i)) continue;
          const item = event.results[i];
          if (!item?.isFinal) continue;
          const text = item[0]?.transcript.trim() ?? '';
          if (!text) continue;
          session.emittedFinalIndices.add(i);
          newlyFinalized.push({ index: i, text });
        }
        for (const utterance of newlyFinalized) {
          // Stop emitting if the caller paused/aborted recognition (e.g. to speak a reply).
          if (active !== session || session.cancelled || session.settled) break;
          logSttDebug('FINAL_UTTERANCE', 'ready', {
            index: utterance.index,
            transcriptLength: utterance.text.length,
          });
          options.onFinalUtterance(utterance.text, utterance.index);
        }
      }
    };

    instance.onerror = (event) => {
      if (active !== session || session.settled) return;
      clearStartTimer(session);
      const hasSpeech = [session.finalText, session.interimText]
        .filter(Boolean)
        .join(' ')
        .trim().length > 0;
      logSttDebug('STT_ONERROR', session.cancelled ? 'cancelled' : 'error', {
        errorCode: event.error,
        hasSpeech,
        cancelled: session.cancelled,
      });
      if (event.error === 'aborted') {
        if (session.cancelled) return;
        clearSilenceTimer(session);
        session.hadError = true;
        options.onError?.(
          new BrowserSttError(
            'AUDIO_CAPTURE_FAILED',
            'Speech recognition was interrupted before finishing. Please retry.',
          ),
        );
        return;
      }
      if (event.error === 'no-speech') {
        if (hasSpeech) {
          // Continuous mode may emit `no-speech` during a normal pause after valid speech.
          // Preserve what was captured and keep listening until manual Stop or browser `onend`.
          return;
        }
      }
      clearSilenceTimer(session);
      session.hadError = true;
      const mapped = mapRecognitionError(event.error);
      options.onError?.(new BrowserSttError(mapped.kind, mapped.message));
    };

    instance.onend = () => {
      if (active !== session || session.settled) return;
      clearSilenceTimer(session);
      clearStartTimer(session);
      session.settled = true;
      active = null;
      detachHandlers(instance);
      const finalTranscript = [session.finalText, session.interimText]
        .filter(Boolean)
        .join(' ')
        .trim();
      logSttDebug(
        'STT_ONEND',
        session.cancelled ? 'cancelled' : session.hadError ? 'error' : 'completed',
        {
          cancelled: session.cancelled,
          hadError: session.hadError,
          finalLength: finalTranscript.length,
          emittedCount: session.emittedFinalIndices.size,
        },
      );
      if (session.cancelled) {
        options.onCancel?.();
        return;
      }
      if (session.hadError) return;
      options.onEnd?.(finalTranscript);
    };

    try {
      instance.start();
    } catch (error) {
      clearSilenceTimer(session);
      clearStartTimer(session);
      if (active === session) {
        active = null;
      }
      session.settled = true;
      detachHandlers(instance);
      options.onError?.(classifyStartError(error));
      return;
    }

    // Some Chromium builds leave start() pending without firing onstart/onerror/onend
    // when the online speech service cannot be reached (notably Electron). Without a
    // watchdog the UI stays stuck in "Requesting microphone" forever.
    if (session.startTimeoutMs > 0) {
      session.startTimer = setTimeout(() => {
        session.startTimer = null;
        if (active !== session || session.settled || session.cancelled || session.hadError) return;
        logSttDebug('STT_START_TIMEOUT', 'error', {
          lang: instance.lang,
          timeoutMs: session.startTimeoutMs,
          runtime: isElectronRenderer() ? 'electron' : 'browser',
        });
        clearSilenceTimer(session);
        session.hadError = true;
        session.settled = true;
        active = null;
        detachHandlers(instance);
        try {
          instance.abort();
        } catch {
          // Ignore errors when aborting a recognition that never started.
        }
        options.onError?.(
          new BrowserSttError(
            'TRANSCRIPTION_FAILED',
            isElectronRenderer()
              ? ELECTRON_STT_UNAVAILABLE_MESSAGE
              : 'Browser speech recognition did not start in time. Its online recognition service ' +
                'may be unavailable or blocked. Check your connection and browser settings, then retry.',
          ),
        );
      }, session.startTimeoutMs);
    }
  };

  return {
    supported,
    start,
    stop,
    abort,
  };
}

export const browserStt = createBrowserStt();
