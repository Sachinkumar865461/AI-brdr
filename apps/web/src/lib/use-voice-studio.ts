import {
  AuditionRequestSchema,
  SelectVoiceRequestSchema,
  VOICE_AUDITION_SENTENCES,
  VoiceStudioStatusSchema,
  type AuditionLanguage,
  type TtsVoice,
  type VoiceStudioStatus,
} from '@ai-brdr/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserTtsError, browserTts, type BrowserVoiceInfo } from './browser-tts';
import { resolveBaseUrl } from './server-status';
import { browserSampleKey, sampleKey, voiceSupportsAuditionLanguage } from './voice-studio-helpers';

interface CachedSample {
  readonly url: string;
  readonly bytes: number;
}

export interface VoiceStudio {
  readonly status: VoiceStudioStatus | null;
  readonly browserVoices: readonly BrowserVoiceInfo[];
  readonly browserTtsSupported: boolean;
  readonly samples: Readonly<Record<string, CachedSample>>;
  readonly loading: Readonly<Record<string, boolean>>;
  readonly errors: Readonly<Record<string, string>>;
  readonly globalError: string | null;
  readonly playingKey: string | null;
  readonly generatingBatch: boolean;
  readonly selecting: boolean;
  refreshStatus(): Promise<void>;
  generateSample(voice: TtsVoice, language: AuditionLanguage, paidCallsConfirmed: boolean): Promise<string | null>;
  generateBatch(
    keys: readonly string[],
    paidCallsConfirmed: boolean,
  ): Promise<void>;
  playSample(
    voice: TtsVoice,
    language: AuditionLanguage,
    paidCallsConfirmed: boolean,
    replayOnly?: boolean,
  ): Promise<void>;
  playBrowserSample(voice: BrowserVoiceInfo, language: AuditionLanguage, allowOnline: boolean): Promise<void>;
  refreshBrowserVoices(): Promise<void>;
  stop(): void;
  selectVoice(voice: TtsVoice): Promise<boolean>;
  selectBrowserVoice(voice: BrowserVoiceInfo, allowOnline: boolean): Promise<boolean>;
  clearErrors(): void;
}

async function readApiMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { message?: unknown } };
    if (typeof body.error?.message === 'string') return body.error.message;
  } catch {
    // Fall through to the status-based message.
  }
  return `Voice request failed (HTTP ${response.status}).`;
}

export function useVoiceStudio(): VoiceStudio {
  const [status, setStatus] = useState<VoiceStudioStatus | null>(null);
  const [browserVoices, setBrowserVoices] = useState<BrowserVoiceInfo[]>([]);
  const [samples, setSamples] = useState<Record<string, CachedSample>>({});
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [generatingBatch, setGeneratingBatch] = useState(false);
  const [selecting, setSelecting] = useState(false);

  const mountedRef = useRef(true);
  const samplesRef = useRef<Record<string, CachedSample>>({});
  const controllersRef = useRef<Map<string, AbortController>>(new Map());
  const batchAbortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const setSampleState = useCallback((key: string, sample: CachedSample): void => {
    samplesRef.current = { ...samplesRef.current, [key]: sample };
    if (mountedRef.current) setSamples(samplesRef.current);
  }, []);

  const setError = useCallback((key: string, message: string | null): void => {
    if (!mountedRef.current) return;
    setErrors((previous) => {
      const next = { ...previous };
      if (message) next[key] = message;
      else delete next[key];
      return next;
    });
  }, []);

  const stopAudio = useCallback((): void => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current = null;
    }
    if (mountedRef.current) setPlayingKey(null);
  }, []);

  const stop = useCallback((): void => {
    browserTts.cancel();
    for (const controller of controllersRef.current.values()) controller.abort();
    controllersRef.current.clear();
    batchAbortRef.current?.abort();
    batchAbortRef.current = null;
    stopAudio();
    if (mountedRef.current) {
      setLoading({});
      setGeneratingBatch(false);
    }
  }, [stopAudio]);

  const refreshStatus = useCallback(async (): Promise<void> => {
    try {
      const response = await fetch(`${resolveBaseUrl()}/api/voice/studio`, { cache: 'no-store' });
      if (!response.ok) return;
      const parsed = VoiceStudioStatusSchema.safeParse(await response.json());
      if (parsed.success && mountedRef.current) setStatus(parsed.data);
    } catch {
      // Status polling is optional; explicit actions report their own errors.
    }
  }, []);

  const refreshBrowserVoices = useCallback(async (): Promise<void> => {
    const voices = await browserTts.listVoices();
    if (mountedRef.current) setBrowserVoices([...voices]);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void refreshStatus();
    void refreshBrowserVoices();
    // Chrome loads voices asynchronously and fires voiceschanged when new
    // voices (e.g. an installed Hindi voice or online voice) become available.
    const unsubscribeVoices = browserTts.onVoicesChanged(() => {
      void refreshBrowserVoices();
    });
    return () => {
      unsubscribeVoices();
      mountedRef.current = false;
      browserTts.cancel();
      for (const controller of controllersRef.current.values()) controller.abort();
      controllersRef.current.clear();
      batchAbortRef.current?.abort();
      stopAudio();
      for (const sample of Object.values(samplesRef.current)) URL.revokeObjectURL(sample.url);
      samplesRef.current = {};
    };
  }, [refreshStatus, refreshBrowserVoices, stopAudio]);

  const generateSample = useCallback(
    async (voice: TtsVoice, language: AuditionLanguage, paidCallsConfirmed: boolean): Promise<string | null> => {
      const key = sampleKey(voice, language);
      const cached = samplesRef.current[key];
      if (cached) return cached.url;

      if (!paidCallsConfirmed) {
        const message = 'Confirm that you understand sample generation makes paid OpenAI API calls.';
        setGlobalError(message);
        return null;
      }
      setGlobalError(null);
      setError(key, null);
      const controller = new AbortController();
      controllersRef.current.set(key, controller);
      if (mountedRef.current) setLoading((previous) => ({ ...previous, [key]: true }));

      try {
        const payload = AuditionRequestSchema.parse({ voice, language, confirmPaidRequest: true });
        const response = await fetch(`${resolveBaseUrl()}/api/voice/studio/audition`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!response.ok) {
          const message = await readApiMessage(response);
          setError(key, message);
          return null;
        }
        const audio = await response.blob();
        if (audio.size === 0) {
          setError(key, 'OpenAI returned empty audio. No sample was generated.');
          return null;
        }
        const url = URL.createObjectURL(audio);
        setSampleState(key, { url, bytes: audio.size });
        return url;
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setError(key, 'Could not reach the local voice server. No sample was generated.');
        }
        return null;
      } finally {
        controllersRef.current.delete(key);
        if (mountedRef.current) {
          setLoading((previous) => {
            const next = { ...previous };
            delete next[key];
            return next;
          });
        }
      }
    },
    [setError, setSampleState],
  );

  const generateBatch = useCallback(
    async (keys: readonly string[], paidCallsConfirmed: boolean): Promise<void> => {
      if (!paidCallsConfirmed) {
        setGlobalError('Confirm that you understand sample generation makes paid OpenAI API calls.');
        return;
      }
      stopAudio();
      const controller = new AbortController();
      batchAbortRef.current = controller;
      if (mountedRef.current) setGeneratingBatch(true);
      try {
        for (const key of keys) {
          if (controller.signal.aborted) break;
          const [voice, language] = key.split(':') as [TtsVoice, AuditionLanguage];
          await generateSample(voice, language, true);
        }
      } finally {
        batchAbortRef.current = null;
        if (mountedRef.current) setGeneratingBatch(false);
      }
    },
    [generateSample, stopAudio],
  );

  const playSample = useCallback(
    async (
      voice: TtsVoice,
      language: AuditionLanguage,
      paidCallsConfirmed: boolean,
      replayOnly = false,
    ): Promise<void> => {
      const key = sampleKey(voice, language);
      stopAudio();
      let url = samplesRef.current[key]?.url;
      if (!url) {
        if (replayOnly) {
          setError(key, 'Generate this sample first; Replay uses only cached audio.');
          return;
        }
        url = (await generateSample(voice, language, paidCallsConfirmed)) ?? undefined;
        if (!url) return;
      }
      if (!mountedRef.current || batchAbortRef.current?.signal.aborted) return;
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => stopAudio();
      audio.onerror = () => {
        stopAudio();
        setError(key, 'Audio playback failed on this device.');
      };
      if (mountedRef.current) setPlayingKey(key);
      try {
        await audio.play();
      } catch {
        stopAudio();
        setError(key, 'Audio playback failed on this device.');
      }
    },
    [generateSample, setError, stopAudio],
  );

  const playBrowserSample = useCallback(
    async (
      voice: BrowserVoiceInfo,
      language: AuditionLanguage,
      allowOnline: boolean,
    ): Promise<void> => {
      const key = browserSampleKey(voice.preference.voiceURI, language);
      stopAudio();
      browserTts.cancel();
      if (!voice.preference.localService && !allowOnline) {
        setError(
          key,
          'Online voice is blocked by local-first mode. Enable "Allow online voices" first; spoken text may be sent to Microsoft/Google.',
        );
        return;
      }
      if (!voiceSupportsAuditionLanguage(voice.preference.lang, language)) {
        setError(
          key,
          `This voice is ${voice.preference.lang} and cannot honestly speak the ${
            language === 'hindi' ? 'Hindi' : 'English'
          } sentence.`,
        );
        return;
      }
      setError(key, null);
      if (mountedRef.current) setPlayingKey(key);
      try {
        await browserTts.speak(VOICE_AUDITION_SENTENCES[language], {
          preferredVoiceURI: voice.preference.voiceURI,
          ...(allowOnline ? { localOnly: false } : {}),
        });
      } catch (error) {
        const kind = error instanceof BrowserTtsError ? error.kind : 'SPEECH_SYNTHESIS_FAILED';
        setError(
          key,
          error instanceof Error
            ? error.message
            : `Browser speech failed (${kind}). No audio was generated.`,
        );
      } finally {
        if (mountedRef.current) setPlayingKey((current) => (current === key ? null : current));
      }
    },
    [setError, stopAudio],
  );

  const submitSelection = useCallback(async (payload: unknown): Promise<boolean> => {
    setSelecting(true);
    setGlobalError(null);
    try {
      const validated = SelectVoiceRequestSchema.parse(payload);
      const response = await fetch(`${resolveBaseUrl()}/api/voice/studio/selection`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(validated),
        cache: 'no-store',
      });
      if (!response.ok) {
        setGlobalError(await readApiMessage(response));
        return false;
      }
      const parsed = VoiceStudioStatusSchema.safeParse(await response.json());
      if (parsed.success && mountedRef.current) setStatus(parsed.data);
      window.dispatchEvent(new CustomEvent('ai-brdr:voice-selected'));
      return true;
    } catch {
      setGlobalError('Could not save the selected voice on the local server.');
      return false;
    } finally {
      if (mountedRef.current) setSelecting(false);
    }
  }, []);

  const selectVoice = useCallback(
    async (voice: TtsVoice): Promise<boolean> =>
      submitSelection({ provider: 'openai', voice, confirmSelection: true }),
    [submitSelection],
  );

  const selectBrowserVoice = useCallback(
    async (voice: BrowserVoiceInfo, allowOnline: boolean): Promise<boolean> => {
      if (!voice.preference.localService && !allowOnline) {
        setGlobalError(
          'Online voice is blocked by local-first mode. Enable "Allow online voices" before approving it.',
        );
        return false;
      }
      return submitSelection({
        provider: 'browser',
        browserVoice: voice.preference,
        confirmSelection: true,
      });
    },
    [submitSelection],
  );

  const clearErrors = useCallback((): void => {
    setGlobalError(null);
    setErrors({});
  }, []);

  return {
    status,
    browserVoices,
    browserTtsSupported: browserTts.supported(),
    samples,
    loading,
    errors,
    globalError,
    playingKey,
    generatingBatch,
    selecting,
    refreshStatus,
    generateSample,
    generateBatch,
    playSample,
    playBrowserSample,
    refreshBrowserVoices,
    stop,
    selectVoice,
    selectBrowserVoice,
    clearErrors,
  };
}
