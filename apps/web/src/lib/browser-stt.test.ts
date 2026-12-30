import { describe, expect, it, vi } from 'vitest';
import {
  BrowserSttError,
  createBrowserStt,
  DEFAULT_RECOGNITION_LANG,
  DEFAULT_SILENCE_TIMEOUT_MS,
  mapRecognitionError,
  RECOGNITION_LANGUAGES,
  type SpeechRecognitionErrorEventLike,
  type SpeechRecognitionEventLike,
  type SpeechRecognitionLike,
  type SpeechRecognitionResultListLike,
} from './browser-stt';

function createFakeRecognitionClass(options: { throwOnStart?: Error } = {}) {
  const instances: FakeRecognition[] = [];

  class FakeRecognition implements SpeechRecognitionLike {
    lang = '';
    continuous = false;
    interimResults = false;
    maxAlternatives = 1;
    onstart: (() => void) | null = null;
    onresult: ((event: SpeechRecognitionEventLike) => void) | null = null;
    onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null = null;
    onend: (() => void) | null = null;
    start = vi.fn(() => {
      if (options.throwOnStart) throw options.throwOnStart;
    });
    stop = vi.fn();
    abort = vi.fn();

    constructor() {
      instances.push(this);
    }

    emitStart(): void {
      this.onstart?.();
    }

    emitResults(
      items: ReadonlyArray<{ transcript: string; isFinal: boolean }>,
      resultIndex = 0,
    ): void {
      const results = {
        length: items.length,
        ...Object.fromEntries(
          items.map((item, index) => [
            index,
            {
              isFinal: item.isFinal,
              length: 1,
              0: { transcript: item.transcript },
            },
          ]),
        ),
      } as unknown as SpeechRecognitionResultListLike;
      this.onresult?.({ resultIndex, results });
    }

    emitError(error: string): void {
      this.onerror?.({ error });
    }

    emitEnd(): void {
      this.onend?.();
    }
  }

  return { FakeRecognition, instances };
}

describe('recognition language configuration', () => {
  it('defaults to en-IN with manual stop (silence timeout disabled) and offers hi-IN and en-US', () => {
    expect(DEFAULT_RECOGNITION_LANG).toBe('en-IN');
    expect(DEFAULT_SILENCE_TIMEOUT_MS).toBe(0);
    expect(RECOGNITION_LANGUAGES.map((item) => item.code)).toEqual(['en-IN', 'hi-IN', 'en-US']);
  });
});

describe('mapRecognitionError', () => {
  it.each([
    ['not-allowed', 'PERMISSION_DENIED'],
    ['service-not-allowed', 'PERMISSION_DENIED'],
    ['audio-capture', 'AUDIO_CAPTURE_FAILED'],
    ['no-speech', 'EMPTY_TRANSCRIPT'],
    ['network', 'TRANSCRIPTION_FAILED'],
    ['language-not-supported', 'TRANSCRIPTION_FAILED'],
    ['bad-grammar', 'TRANSCRIPTION_FAILED'],
    ['unknown-code', 'TRANSCRIPTION_FAILED'],
  ] as const)('maps %s to %s with a non-empty message', (code, expectedKind) => {
    const mapped = mapRecognitionError(code);
    expect(mapped.kind).toBe(expectedKind);
    expect(mapped.message.trim().length).toBeGreaterThan(0);
  });
});

describe('createBrowserStt', () => {
  it('reports unsupported honestly when Web Speech Recognition is missing', () => {
    const stt = createBrowserStt({ Recognition: null });
    const onError = vi.fn();

    expect(stt.supported()).toBe(false);
    stt.start({ lang: 'en-IN', onError });

    expect(onError).toHaveBeenCalledTimes(1);
    const error = onError.mock.calls[0]?.[0];
    expect(error).toBeInstanceOf(BrowserSttError);
    expect(error).toMatchObject({ kind: 'UNSUPPORTED_BROWSER' });
  });

  it('detects standard SpeechRecognition and prefixed webkitSpeechRecognition on window', () => {
    const { FakeRecognition } = createFakeRecognitionClass();
    vi.stubGlobal('window', { webkitSpeechRecognition: FakeRecognition });
    try {
      const stt = createBrowserStt();
      expect(stt.supported()).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }

    vi.stubGlobal('window', { SpeechRecognition: FakeRecognition });
    try {
      const stt = createBrowserStt();
      expect(stt.supported()).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('configures continuous interim recognition with the requested language', () => {
    const { FakeRecognition, instances } = createFakeRecognitionClass();
    const stt = createBrowserStt({ Recognition: FakeRecognition, silenceTimeoutMs: 0 });
    const onStart = vi.fn();
    const onResult = vi.fn();
    const onEnd = vi.fn();

    stt.start({ lang: 'hi-IN', onStart, onResult, onEnd });
    const instance = instances[0];
    expect(instance).toBeDefined();
    expect(instance?.lang).toBe('hi-IN');
    expect(instance?.continuous).toBe(true);
    expect(instance?.interimResults).toBe(true);
    expect(instance?.maxAlternatives).toBe(1);
    expect(instance?.start).toHaveBeenCalledTimes(1);

    instance?.emitStart();
    expect(onStart).toHaveBeenCalledTimes(1);

    instance?.emitResults([{ transcript: 'तुम्हारा नाम', isFinal: false }]);
    expect(onResult).toHaveBeenLastCalledWith({
      transcript: 'तुम्हारा नाम',
      finalTranscript: '',
      interimTranscript: 'तुम्हारा नाम',
    });

    instance?.emitResults([{ transcript: 'तुम्हारा नाम क्या है', isFinal: true }]);
    expect(onResult).toHaveBeenLastCalledWith({
      transcript: 'तुम्हारा नाम क्या है',
      finalTranscript: 'तुम्हारा नाम क्या है',
      interimTranscript: '',
    });

    instance?.emitEnd();
    expect(onEnd).toHaveBeenCalledWith('तुम्हारा नाम क्या है');
  });

  it('combines finalized text and trailing interim text on end without truncation', () => {
    const { FakeRecognition, instances } = createFakeRecognitionClass();
    const stt = createBrowserStt({ Recognition: FakeRecognition, silenceTimeoutMs: 0 });
    const onEnd = vi.fn();

    stt.start({ lang: 'en-IN', onEnd });
    const instance = instances[0];
    instance?.emitResults([
      { transcript: 'Hello AI brdr', isFinal: true },
      { transcript: 'what is your name', isFinal: false },
    ]);
    stt.stop();
    instance?.emitEnd();

    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith('Hello AI brdr what is your name');
  });

  it('does not automatically stop on silence in default manual-stop mode', () => {
    vi.useFakeTimers();
    try {
      const { FakeRecognition, instances } = createFakeRecognitionClass();
      const stt = createBrowserStt({ Recognition: FakeRecognition });
      const onEnd = vi.fn();

      stt.start({ lang: 'en-IN', onEnd });
      const instance = instances[0];
      instance?.emitResults([{ transcript: 'Hello AI Brother', isFinal: true }]);

      vi.advanceTimersByTime(10_000);
      expect(instance?.stop).not.toHaveBeenCalled();
      expect(onEnd).not.toHaveBeenCalled();

      stt.stop();
      expect(instance?.stop).toHaveBeenCalledTimes(1);
      instance?.emitEnd();
      expect(onEnd).toHaveBeenCalledTimes(1);
      expect(onEnd).toHaveBeenCalledWith('Hello AI Brother');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps listening during short pauses and stops only when silenceTimeoutMs is explicitly enabled', () => {
    vi.useFakeTimers();
    try {
      const { FakeRecognition, instances } = createFakeRecognitionClass();
      const stt = createBrowserStt({ Recognition: FakeRecognition, silenceTimeoutMs: 2500 });
      const onEnd = vi.fn();

      stt.start({ lang: 'en-IN', onEnd });
      const instance = instances[0];

      // Before any speech arrives, the silence timer must not stop recognition.
      vi.advanceTimersByTime(5000);
      expect(instance?.stop).not.toHaveBeenCalled();

      instance?.emitResults([{ transcript: 'What is', isFinal: true }]);
      vi.advanceTimersByTime(1500);
      expect(instance?.stop).not.toHaveBeenCalled();

      // New speech resets the silence debounce timer.
      instance?.emitResults([
        { transcript: 'What is', isFinal: true },
        { transcript: 'your name', isFinal: true },
      ]);
      vi.advanceTimersByTime(2499);
      expect(instance?.stop).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      expect(instance?.stop).toHaveBeenCalledTimes(1);

      instance?.emitEnd();
      expect(onEnd).toHaveBeenCalledTimes(1);
      expect(onEnd).toHaveBeenCalledWith('What is your name');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps listening and preserves captured speech when no-speech fires after speech', () => {
    const { FakeRecognition, instances } = createFakeRecognitionClass();
    const stt = createBrowserStt({ Recognition: FakeRecognition });
    const onEnd = vi.fn();
    const onError = vi.fn();

    stt.start({ lang: 'en-IN', onEnd, onError });
    const instance = instances[0];
    instance?.emitResults([{ transcript: 'who created you', isFinal: true }]);
    instance?.emitError('no-speech');
    expect(instance?.stop).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();

    instance?.emitEnd();
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith('who created you');
  });

  it('calls onEnd strictly once even if the browser emits duplicate end events', () => {
    const { FakeRecognition, instances } = createFakeRecognitionClass();
    const stt = createBrowserStt({ Recognition: FakeRecognition, silenceTimeoutMs: 0 });
    const onEnd = vi.fn();

    stt.start({ lang: 'en-IN', onEnd });
    const instance = instances[0];
    instance?.emitResults([{ transcript: 'who are you', isFinal: true }]);
    instance?.emitEnd();
    instance?.emitEnd();

    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith('who are you');
  });

  it('falls back to interim transcript when recognition stops before isFinal', () => {
    const { FakeRecognition, instances } = createFakeRecognitionClass();
    const stt = createBrowserStt({ Recognition: FakeRecognition });
    const onEnd = vi.fn();

    stt.start({ lang: 'en-IN', onEnd });
    const instance = instances[0];
    instance?.emitResults([{ transcript: 'who created you', isFinal: false }]);
    stt.stop();
    expect(instance?.stop).toHaveBeenCalledTimes(1);

    instance?.emitEnd();
    expect(onEnd).toHaveBeenCalledWith('who created you');
  });

  it('aborts cleanly on cancel without calling onEnd or onError', () => {
    const { FakeRecognition, instances } = createFakeRecognitionClass();
    const stt = createBrowserStt({ Recognition: FakeRecognition });
    const onEnd = vi.fn();
    const onCancel = vi.fn();
    const onError = vi.fn();

    stt.start({ lang: 'en-US', onEnd, onCancel, onError });
    const instance = instances[0];
    stt.abort();

    expect(instance?.abort).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Late events after abort must be ignored.
    instance?.emitError('aborted');
    instance?.emitEnd();
    expect(onEnd).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it('does not call onEnd after a recognition error', () => {
    const { FakeRecognition, instances } = createFakeRecognitionClass();
    const stt = createBrowserStt({ Recognition: FakeRecognition });
    const onEnd = vi.fn();
    const onError = vi.fn();

    stt.start({ lang: 'en-IN', onEnd, onError });
    const instance = instances[0];
    instance?.emitError('no-speech');
    instance?.emitEnd();

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]?.[0]).toMatchObject({ kind: 'EMPTY_TRANSCRIPT' });
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('handles unexpected browser aborted error when not cancelled by user', () => {
    const { FakeRecognition, instances } = createFakeRecognitionClass();
    const stt = createBrowserStt({ Recognition: FakeRecognition });
    const onError = vi.fn();
    const onEnd = vi.fn();

    stt.start({ lang: 'en-IN', onError, onEnd });
    const instance = instances[0];
    instance?.emitError('aborted');
    instance?.emitEnd();

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]?.[0]).toMatchObject({ kind: 'AUDIO_CAPTURE_FAILED' });
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('handles synchronous start() throws safely', () => {
    const { FakeRecognition } = createFakeRecognitionClass({
      throwOnStart: Object.assign(new Error('denied'), { name: 'NotAllowedError' }),
    });
    const stt = createBrowserStt({ Recognition: FakeRecognition });
    const onError = vi.fn();

    stt.start({ lang: 'en-IN', onError });

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]?.[0]).toMatchObject({ kind: 'PERMISSION_DENIED' });
  });

  it('cancels an active session before starting a new one', () => {
    const { FakeRecognition, instances } = createFakeRecognitionClass();
    const stt = createBrowserStt({ Recognition: FakeRecognition });
    const firstCancel = vi.fn();
    const secondEnd = vi.fn();

    stt.start({ lang: 'en-IN', onCancel: firstCancel });
    stt.start({ lang: 'hi-IN', onEnd: secondEnd });

    expect(instances).toHaveLength(2);
    expect(instances[0]?.abort).toHaveBeenCalledTimes(1);
    expect(firstCancel).toHaveBeenCalledTimes(1);

    instances[1]?.emitResults([{ transcript: 'नमस्ते', isFinal: true }]);
    instances[1]?.emitEnd();
    expect(secondEnd).toHaveBeenCalledWith('नमस्ते');
  });

  it('emits each finalized utterance immediately without closing the session or repeating interim text', () => {
    const { FakeRecognition, instances } = createFakeRecognitionClass();
    const stt = createBrowserStt({ Recognition: FakeRecognition });
    const onFinalUtterance = vi.fn();
    const onEnd = vi.fn();

    stt.start({ lang: 'en-IN', onFinalUtterance, onEnd });
    const instance = instances[0];

    // Interim speech must not trigger a final utterance callback.
    instance?.emitResults([{ transcript: 'Who are', isFinal: false }], 0);
    expect(onFinalUtterance).not.toHaveBeenCalled();

    // First finalized utterance fires immediately while recognition stays open.
    instance?.emitResults([{ transcript: 'Who are you', isFinal: true }], 0);
    expect(onFinalUtterance).toHaveBeenCalledTimes(1);
    expect(onFinalUtterance).toHaveBeenLastCalledWith('Who are you', 0);
    expect(instance?.stop).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();

    // Repeated cumulative result list must NOT re-emit index 0.
    instance?.emitResults(
      [
        { transcript: 'Who are you', isFinal: true },
        { transcript: 'Who created', isFinal: false },
      ],
      0,
    );
    expect(onFinalUtterance).toHaveBeenCalledTimes(1);

    // Sequential finalized utterances in one continuous session each fire once in order.
    instance?.emitResults(
      [
        { transcript: 'Who are you', isFinal: true },
        { transcript: 'Who created you', isFinal: true },
      ],
      1,
    );
    instance?.emitResults(
      [
        { transcript: 'Who are you', isFinal: true },
        { transcript: 'Who created you', isFinal: true },
        { transcript: 'What is your name', isFinal: true },
      ],
      2,
    );
    expect(onFinalUtterance).toHaveBeenCalledTimes(3);
    expect(onFinalUtterance.mock.calls).toEqual([
      ['Who are you', 0],
      ['Who created you', 1],
      ['What is your name', 2],
    ]);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('stops emitting remaining utterances when caller aborts inside onFinalUtterance to speak', () => {
    const { FakeRecognition, instances } = createFakeRecognitionClass();
    const stt = createBrowserStt({ Recognition: FakeRecognition });
    const heard: string[] = [];

    stt.start({
      lang: 'en-IN',
      onFinalUtterance: (text) => {
        heard.push(text);
        stt.abort();
      },
    });
    const instance = instances[0];
    instance?.emitResults(
      [
        { transcript: 'Who are you', isFinal: true },
        { transcript: 'Who created you', isFinal: true },
      ],
      0,
    );

    expect(heard).toEqual(['Who are you']);
    expect(instance?.abort).toHaveBeenCalledTimes(1);
  });
});
