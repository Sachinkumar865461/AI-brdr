import {
  detectResponseLanguage,
  getIdentityResponse,
  type ResponseLanguage,
  type VoiceErrorKind,
  type VoiceState,
  type VoiceStatusResponse,
} from '@ai-brdr/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  browserStt,
  DEFAULT_RECOGNITION_LANG,
  type RecognitionLang,
} from './browser-stt';
import {
  BrowserTtsError,
  browserTts,
  normalizeSpokenAssistantName,
} from './browser-tts';
import { resolveBaseUrl } from './server-status';
import { langTagsForResponseLanguage } from './voice-studio-helpers';
import {
  classifyVoiceHttpError,
  VOICE_ERROR_MESSAGES,
} from './voice-errors';

/** Short echo-decay pause after TTS ends before internally resuming recognition. */
const RESUME_AFTER_TTS_DELAY_MS = 250;

function logAssistantDebug(
  event: string,
  status: string,
  meta: Readonly<Record<string, string | number | boolean | null | undefined>> = {},
): void {
  const parts = [
    `[VOICE_DEBUG] [ASSISTANT] ${event}`,
    `status=${status}`,
    `timestamp=${new Date().toISOString()}`,
    ...Object.entries(meta)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => `${key}=${value === null ? 'null' : String(value)}`),
  ];
  console.warn(parts.join(' | '));
}

function hasApprovedBrowserVoice(
  status: VoiceStatusResponse | null,
): status is VoiceStatusResponse & {
  ttsProvider: 'browser';
  approvedByUser: true;
  browserVoice: NonNullable<VoiceStatusResponse['browserVoice']>;
} {
  return (
    status !== null &&
    status.ttsProvider === 'browser' &&
    status.approvedByUser &&
    status.browserVoice !== null
  );
}

export interface VoiceAssistant {
  readonly voiceState: VoiceState;
  readonly errorKind: VoiceErrorKind | null;
  readonly errorMessage: string | null;
  readonly configured: boolean | null;
  readonly recognitionSupported: boolean;
  readonly recognitionLang: RecognitionLang;
  readonly transcript: string | null;
  readonly reply: string | null;
  readonly capturedBytes: number | null;
  readonly status: VoiceStatusResponse | null;
  setRecognitionLang(lang: RecognitionLang): void;
  refreshStatus(): Promise<void>;
  startListening(): Promise<void>;
  stopAndTranscribe(): Promise<void>;
  cancelListening(): void;
  speakText(text: string): Promise<void>;
  stopSpeaking(): void;
  clearError(): void;
}

async function readErrorMessage(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.json()) as { error?: { message?: unknown } };
    return typeof body.error?.message === 'string' ? body.error.message : undefined;
  } catch {
    return undefined;
  }
}

export function useVoiceAssistant(): VoiceAssistant {
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [errorKind, setErrorKind] = useState<VoiceErrorKind | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [status, setStatus] = useState<VoiceStatusResponse | null>(null);
  const [recognitionLang, setRecognitionLang] = useState<RecognitionLang>(DEFAULT_RECOGNITION_LANG);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [capturedBytes, setCapturedBytes] = useState<number | null>(null);

  const mountedRef = useRef(true);
  const statusRef = useRef<VoiceStatusResponse | null>(null);
  const recognitionLangRef = useRef<RecognitionLang>(DEFAULT_RECOGNITION_LANG);
  const conversationActiveRef = useRef(false);
  const conversationIdRef = useRef(0);
  const turnSeqRef = useRef(0);
  const pausedForTtsRef = useRef(false);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recognitionSessionIdRef = useRef(0);
  const processedSessionIdRef = useRef(0);
  const processedTurnTextRef = useRef<{ readonly conversationId: number; readonly text: string } | null>(
    null,
  );
  const pendingInterimRef = useRef('');
  const startRecognitionSegmentRef = useRef<(conversationId: number) => void>(() => {});
  const browserSttActiveRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const mimeTypeRef = useRef<string>('');
  const transcribeAbortRef = useRef<AbortController | null>(null);
  const speakAbortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  const recognitionSupported = browserStt.supported();

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    recognitionLangRef.current = recognitionLang;
  }, [recognitionLang]);

  const clearResumeTimer = useCallback((): void => {
    if (resumeTimerRef.current !== null) {
      clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  }, []);

  const fail = useCallback((kind: VoiceErrorKind, customMessage?: string): void => {
    if (!mountedRef.current) return;
    setErrorKind(kind);
    setErrorMessage(customMessage ?? VOICE_ERROR_MESSAGES[kind]);
    setVoiceState('error');
  }, []);

  const releaseAudio = useCallback((): void => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }, []);

  const releaseMicrophone = useCallback((): void => {
    recorderRef.current = null;
    chunksRef.current = [];
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  const refreshStatus = useCallback(async (): Promise<void> => {
    try {
      const response = await fetch(`${resolveBaseUrl()}/api/voice/status`, { cache: 'no-store' });
      if (!response.ok) {
        logAssistantDebug('STATUS_LOAD_FAILED', 'error', { httpStatus: response.status });
        return;
      }
      const parsed = (await response.json()) as VoiceStatusResponse;
      logAssistantDebug('STATUS_LOADED', 'success', {
        ttsProvider: parsed.ttsProvider,
        approvedByUser: parsed.approvedByUser,
        hasBrowserVoice: parsed.browserVoice !== null,
        voiceName: parsed.browserVoice?.voiceName ?? null,
        localService: parsed.browserVoice?.localService ?? null,
      });
      if (mountedRef.current) setStatus(parsed);
    } catch {
      logAssistantDebug('STATUS_LOAD_ERROR', 'error', { reachable: false });
      // Status is optional; explicit actions still surface real errors.
    }
  }, []);

  const endConversation = useCallback((): void => {
    logAssistantDebug('CONVERSATION_END', 'stopped', {
      wasActive: conversationActiveRef.current,
      conversationId: conversationIdRef.current,
      pausedForTts: pausedForTtsRef.current,
    });
    conversationActiveRef.current = false;
    conversationIdRef.current += 1;
    turnSeqRef.current += 1;
    pausedForTtsRef.current = false;
    pendingInterimRef.current = '';
    clearResumeTimer();
    recognitionSessionIdRef.current += 1;
    if (browserSttActiveRef.current) {
      browserSttActiveRef.current = false;
      browserStt.abort();
    }
    transcribeAbortRef.current?.abort();
    transcribeAbortRef.current = null;
    speakAbortRef.current?.abort();
    speakAbortRef.current = null;
    browserTts.cancel();
    releaseAudio();
    releaseMicrophone();
  }, [clearResumeTimer, releaseAudio, releaseMicrophone]);

  useEffect(() => {
    mountedRef.current = true;
    void refreshStatus();
    const onVoiceSelected = (): void => {
      void refreshStatus();
    };
    window.addEventListener('ai-brdr:voice-selected', onVoiceSelected);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('ai-brdr:voice-selected', onVoiceSelected);
      endConversation();
    };
  }, [endConversation, refreshStatus]);

  const speakTurnAndResume = useCallback(
    async (
      text: string,
      conversationId: number,
      turnId: number,
      responseLanguage: ResponseLanguage,
    ): Promise<void> => {
      const spokenText = normalizeSpokenAssistantName(text).trim();
      if (!spokenText) return;
      const activeStatus = statusRef.current;
      if (!hasApprovedBrowserVoice(activeStatus)) {
        logAssistantDebug('TTS_SKIPPED_NO_APPROVED_VOICE', 'skipped', {
          statusLoaded: activeStatus !== null,
          ttsProvider: activeStatus?.ttsProvider ?? null,
          approvedByUser: activeStatus?.approvedByUser ?? null,
          hasBrowserVoice: activeStatus?.browserVoice !== null,
        });
        // Keep listening without calling any paid OpenAI TTS fallback.
        return;
      }

      // Pause underlying recognition internally while AI Brother speaks to prevent self-echo loops.
      logAssistantDebug('PAUSE_FOR_TTS', 'paused', {
        conversationId,
        turnId,
        responseLanguage,
        voiceName: activeStatus.browserVoice.voiceName,
        voiceLang: activeStatus.browserVoice.lang,
      });
      pausedForTtsRef.current = true;
      clearResumeTimer();
      recognitionSessionIdRef.current += 1;
      if (browserSttActiveRef.current) {
        browserSttActiveRef.current = false;
        browserStt.abort();
      }
      browserTts.cancel();
      releaseAudio();

      if (mountedRef.current) {
        setErrorKind(null);
        setErrorMessage(null);
        setVoiceState('speaking');
      }

      const isCurrentTurn = (): boolean =>
        mountedRef.current &&
        conversationActiveRef.current &&
        conversationIdRef.current === conversationId &&
        turnSeqRef.current === turnId;

      // Automatically resume listening for the next message after a short echo-decay pause.
      const scheduleResume = (): void => {
        logAssistantDebug('RECOGNITION_RESUME_SCHEDULED', 'scheduled', {
          conversationId,
          turnId,
          responseLanguage,
          delayMs: RESUME_AFTER_TTS_DELAY_MS,
        });
        resumeTimerRef.current = setTimeout(() => {
          resumeTimerRef.current = null;
          if (!isCurrentTurn()) {
            logAssistantDebug('RECOGNITION_RESUME_SKIPPED', 'skipped', {
              conversationId,
              turnId,
              active: conversationActiveRef.current,
            });
            return;
          }
          logAssistantDebug('RECOGNITION_RESUME', 'resuming', { conversationId, turnId });
          pausedForTtsRef.current = false;
          startRecognitionSegmentRef.current(conversationId);
        }, RESUME_AFTER_TTS_DELAY_MS);
      };

      try {
        const langTags = langTagsForResponseLanguage(responseLanguage);
        // English keeps the approved voice untouched. For Hindi/Hinglish, allow a real hi-IN
        // browser voice (local first, online only if that is what the browser provides) rather than
        // forcing an en-US voice; TTS logs the exact voice and any online disclosure.
        const allowOnline =
          activeStatus.browserVoice.localService === false || responseLanguage !== 'english';
        const result = await browserTts.speak(spokenText, {
          preferredVoiceURI: activeStatus.browserVoice.voiceURI,
          langTags,
          ...(allowOnline ? { localOnly: false } : {}),
        });
        logAssistantDebug('TTS_RESULT', result === null ? 'cancelled' : 'completed', {
          conversationId,
          turnId,
          responseLanguage,
          langTags: langTags.join(','),
          resultNull: result === null,
          isCurrentTurn: isCurrentTurn(),
          pausedForTts: pausedForTtsRef.current,
        });
        if (!result || !isCurrentTurn()) return;
        scheduleResume();
      } catch (error) {
        const kind = error instanceof BrowserTtsError ? error.kind : 'SPEECH_SYNTHESIS_FAILED';
        logAssistantDebug('TTS_THROW', 'error', {
          conversationId,
          turnId,
          responseLanguage,
          errorKind: kind,
          isCurrentTurn: isCurrentTurn(),
        });
        if (!isCurrentTurn()) return;
        if (kind === 'NO_VOICE_FOR_LANGUAGE') {
          // Explicit, safe fallback: keep the language-matched reply in text,
          // surface why no matching TTS voice exists, and keep listening alive.
          logAssistantDebug('TTS_VOICE_FALLBACK', 'text_only', {
            conversationId,
            turnId,
            responseLanguage,
            approvedVoiceLang: activeStatus.browserVoice.lang,
            errorMessage: error instanceof Error ? error.message : null,
          });
          if (mountedRef.current) {
            setErrorKind(kind);
            setErrorMessage(error instanceof Error ? error.message : null);
          }
          scheduleResume();
          return;
        }
        endConversation();
        fail(kind, error instanceof Error ? error.message : undefined);
      }
    },
    [clearResumeTimer, endConversation, fail, releaseAudio],
  );

  const handleFinalUtterance = useCallback(
    (rawUtterance: string, conversationId: number, fromUnexpectedEnd = false): void => {
      logAssistantDebug('HANDLE_FINAL_UTTERANCE', 'processing', {
        conversationId,
        currentConvId: conversationIdRef.current,
        active: conversationActiveRef.current,
        mounted: mountedRef.current,
        fromUnexpectedEnd,
        transcriptLength: rawUtterance.trim().length,
      });
      if (
        !mountedRef.current ||
        !conversationActiveRef.current ||
        conversationIdRef.current !== conversationId
      ) {
        return;
      }
      const trimmed = rawUtterance.trim();
      if (!trimmed) return;

      const lastProcessed = processedTurnTextRef.current;
      if (
        fromUnexpectedEnd &&
        lastProcessed &&
        lastProcessed.conversationId === conversationId &&
        lastProcessed.text === trimmed
      ) {
        logAssistantDebug('DUPLICATE_UTTERANCE_SKIPPED', 'skipped', { conversationId });
        return;
      }

      const turnId = turnSeqRef.current + 1;
      turnSeqRef.current = turnId;
      processedTurnTextRef.current = { conversationId, text: trimmed };

      setTranscript(trimmed);
      // Detect the language of THIS message only; never inherit a previous turn's language.
      const responseLanguage = detectResponseLanguage(trimmed);
      const identityReply = getIdentityResponse(trimmed, responseLanguage);
      setReply(identityReply);
      logAssistantDebug('IDENTITY_RESPONSE', identityReply !== null ? 'matched' : 'no_match', {
        conversationId,
        turnId,
        detectedLanguage: responseLanguage,
        responseLanguage,
        hasReply: identityReply !== null,
        replyLength: identityReply?.length ?? 0,
        hasApprovedVoice: hasApprovedBrowserVoice(statusRef.current),
        statusLoaded: statusRef.current !== null,
        ttsProvider: statusRef.current?.ttsProvider ?? null,
        approvedByUser: statusRef.current?.approvedByUser ?? null,
        voiceName: statusRef.current?.browserVoice?.voiceName ?? null,
      });

      if (identityReply !== null && hasApprovedBrowserVoice(statusRef.current)) {
        void speakTurnAndResume(identityReply, conversationId, turnId, responseLanguage);
      } else if (fromUnexpectedEnd) {
        conversationActiveRef.current = false;
        setVoiceState('idle');
      }
    },
    [speakTurnAndResume],
  );

  const startRecognitionSegment = useCallback(
    (conversationId: number): void => {
      if (
        !mountedRef.current ||
        !conversationActiveRef.current ||
        conversationIdRef.current !== conversationId
      ) {
        return;
      }

      const sessionId = recognitionSessionIdRef.current + 1;
      recognitionSessionIdRef.current = sessionId;

      if (browserSttActiveRef.current) {
        browserSttActiveRef.current = false;
        browserStt.abort();
      }

      const isCurrentSession = (): boolean =>
        mountedRef.current &&
        conversationActiveRef.current &&
        conversationIdRef.current === conversationId &&
        recognitionSessionIdRef.current === sessionId &&
        browserSttActiveRef.current;

      browserSttActiveRef.current = true;
      browserStt.start({
        lang: recognitionLangRef.current,
        onStart: () => {
          if (!isCurrentSession() || pausedForTtsRef.current) return;
          setVoiceState('listening');
        },
        onResult: (result) => {
          if (!isCurrentSession() || pausedForTtsRef.current) return;
          pendingInterimRef.current = result.interimTranscript;
          const liveText = result.interimTranscript || result.finalTranscript;
          if (liveText) setTranscript(liveText);
        },
        onFinalUtterance: (utterance) => {
          if (!isCurrentSession() || pausedForTtsRef.current) return;
          pendingInterimRef.current = '';
          handleFinalUtterance(utterance, conversationId, false);
        },
        onEnd: (finalTranscript) => {
          if (!isCurrentSession() || processedSessionIdRef.current === sessionId) return;
          processedSessionIdRef.current = sessionId;
          browserSttActiveRef.current = false;
          if (pausedForTtsRef.current) return;

          const hadFinalizedTurnInConversation =
            processedTurnTextRef.current?.conversationId === conversationId;
          const trailingText = (
            hadFinalizedTurnInConversation ? pendingInterimRef.current : finalTranscript
          ).trim();
          pendingInterimRef.current = '';

          if (trailingText) {
            handleFinalUtterance(trailingText, conversationId, true);
            return;
          }
          conversationActiveRef.current = false;
          if (hadFinalizedTurnInConversation) {
            setVoiceState('idle');
            return;
          }
          fail(
            'EMPTY_TRANSCRIPT',
            'No speech was recognized. Please speak closer to the microphone and retry.',
          );
        },
        onCancel: () => {
          if (pausedForTtsRef.current) return;
          if (!isCurrentSession()) return;
          processedSessionIdRef.current = sessionId;
          browserSttActiveRef.current = false;
          conversationActiveRef.current = false;
          setVoiceState('idle');
        },
        onError: (error) => {
          if (pausedForTtsRef.current) return;
          if (!isCurrentSession() || processedSessionIdRef.current === sessionId) return;
          processedSessionIdRef.current = sessionId;
          browserSttActiveRef.current = false;
          conversationActiveRef.current = false;
          fail(error.kind, error.message);
        },
      });
    },
    [fail, handleFinalUtterance],
  );

  useEffect(() => {
    startRecognitionSegmentRef.current = startRecognitionSegment;
  }, [startRecognitionSegment]);

  const startListening = useCallback(async (): Promise<void> => {
    if (!browserStt.supported()) {
      fail(
        'UNSUPPORTED_BROWSER',
        'This browser does not support Web Speech Recognition. Try Chrome or Edge on Windows.',
      );
      return;
    }

    endConversation();
    const conversationId = conversationIdRef.current;
    conversationActiveRef.current = true;
    processedTurnTextRef.current = null;
    pausedForTtsRef.current = false;

    if (mountedRef.current) {
      setErrorKind(null);
      setErrorMessage(null);
      setTranscript(null);
      setReply(null);
      setCapturedBytes(null);
      setVoiceState('requesting-microphone');
    }

    startRecognitionSegment(conversationId);
  }, [endConversation, fail, startRecognitionSegment]);

  const stopAndTranscribe = useCallback(async (): Promise<void> => {
    // Manual Stop ends the live conversation immediately: no new AI response or TTS starts.
    if (conversationActiveRef.current || browserSttActiveRef.current || pausedForTtsRef.current) {
      endConversation();
      if (mountedRef.current) setVoiceState('idle');
      return;
    }

    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;

    const stopped = new Promise<void>((resolve) => {
      recorder.addEventListener('stop', () => resolve(), { once: true });
    });
    recorder.stop();
    await stopped;
    const chunks = [...chunksRef.current];
    const mimeType = mimeTypeRef.current;
    releaseMicrophone();

    const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
    if (blob.size === 0) {
      fail('AUDIO_CAPTURE_FAILED');
      return;
    }
    if (mountedRef.current) {
      setCapturedBytes(blob.size);
      setVoiceState('processing');
      setErrorKind(null);
      setErrorMessage(null);
    }

    // Audio leaves this PC only because the user explicitly clicked Stop & transcribe.
    const controller = new AbortController();
    transcribeAbortRef.current = controller;
    try {
      const response = await fetch(`${resolveBaseUrl()}/api/voice/transcribe`, {
        method: 'POST',
        headers: { 'content-type': blob.type || 'audio/webm' },
        body: blob,
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!response.ok) {
        const kind = classifyVoiceHttpError('transcribe', response.status, await readErrorMessage(response));
        fail(kind);
        return;
      }
      const body = (await response.json()) as { text?: unknown };
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (!text) {
        fail('EMPTY_TRANSCRIPT');
        return;
      }
      if (!mountedRef.current) return;
      setTranscript(text);
      setReply(getIdentityResponse(text, detectResponseLanguage(text)));
      setVoiceState('idle');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        if (mountedRef.current) setVoiceState('idle');
        return;
      }
      fail('TRANSCRIPTION_FAILED');
    } finally {
      transcribeAbortRef.current = null;
    }
  }, [fail, releaseMicrophone]);

  const cancelListening = useCallback((): void => {
    endConversation();
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      recorder.stop();
    }
    releaseMicrophone();
    if (mountedRef.current) setVoiceState('idle');
  }, [endConversation, releaseMicrophone]);

  const stopSpeaking = useCallback((): void => {
    // Stop both active speech and any active listening session immediately.
    endConversation();
    if (mountedRef.current) setVoiceState('idle');
  }, [endConversation]);

  const speakText = useCallback(
    async (text: string): Promise<void> => {
      const spokenText = normalizeSpokenAssistantName(text).trim();
      if (!spokenText) return;
      browserTts.cancel();
      releaseAudio();
      if (mountedRef.current) {
        setErrorKind(null);
        setErrorMessage(null);
        setVoiceState('speaking');
      }

      // Never fall back to paid backend TTS when voice status is missing or unavailable.
      const activeStatus = statusRef.current;
      if (!activeStatus) {
        fail(
          'VOICE_NOT_CONFIGURED',
          'Voice status is unavailable from the local server. Free browser speech requires your saved approved browser voice; paid OpenAI TTS was not called.',
        );
        return;
      }

      // Free browser voice: speech stays on this device and never calls OpenAI TTS.
      if (activeStatus.ttsProvider === 'browser') {
        if (!activeStatus.approvedByUser || !activeStatus.browserVoice) {
          fail(
            'BROWSER_TTS_UNAVAILABLE',
            'No approved free browser voice is active. Approve a browser voice in Voice Selection Studio first.',
          );
          return;
        }
        try {
          const preferredVoiceURI = activeStatus.browserVoice.voiceURI;
          const responseLanguage = detectResponseLanguage(spokenText);
          const allowOnline =
            activeStatus.browserVoice.localService === false || responseLanguage !== 'english';
          await browserTts.speak(spokenText, {
            preferredVoiceURI,
            langTags: langTagsForResponseLanguage(responseLanguage),
            ...(allowOnline ? { localOnly: false } : {}),
          });
          if (mountedRef.current) setVoiceState('idle');
        } catch (error) {
          const kind = error instanceof BrowserTtsError ? error.kind : 'SPEECH_SYNTHESIS_FAILED';
          fail(kind, error instanceof Error ? error.message : undefined);
        }
        return;
      }

      if (!activeStatus.configured || !activeStatus.approvedByUser) {
        fail(
          'VOICE_NOT_CONFIGURED',
          'Paid OpenAI TTS is disabled because no configured, approved OpenAI voice is active.',
        );
        return;
      }

      // Text leaves this PC only because the user explicitly clicked Speak response.
      const controller = new AbortController();
      speakAbortRef.current = controller;
      let audioBlob: Blob;
      try {
        const response = await fetch(`${resolveBaseUrl()}/api/voice/speak`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: spokenText }),
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!response.ok) {
          const kind = classifyVoiceHttpError('speak', response.status, await readErrorMessage(response));
          fail(kind);
          return;
        }
        audioBlob = await response.blob();
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          if (mountedRef.current) setVoiceState('idle');
          return;
        }
        fail('SYNTHESIS_FAILED');
        return;
      } finally {
        speakAbortRef.current = null;
      }

      if (!mountedRef.current) return;
      const url = URL.createObjectURL(audioBlob);
      audioUrlRef.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => {
        releaseAudio();
        if (mountedRef.current) setVoiceState('idle');
      };
      audio.onerror = () => {
        releaseAudio();
        fail('PLAYBACK_FAILED');
      };
      try {
        await audio.play();
      } catch {
        releaseAudio();
        fail('PLAYBACK_FAILED');
      }
    },
    [fail, releaseAudio],
  );

  const clearError = useCallback((): void => {
    setErrorKind(null);
    setErrorMessage(null);
    setVoiceState('idle');
  }, []);

  return {
    voiceState,
    errorKind,
    errorMessage,
    configured: status?.configured ?? null,
    recognitionSupported,
    recognitionLang,
    transcript,
    reply,
    capturedBytes,
    status,
    setRecognitionLang,
    refreshStatus,
    startListening,
    stopAndTranscribe,
    cancelListening,
    speakText,
    stopSpeaking,
    clearError,
  };
}
