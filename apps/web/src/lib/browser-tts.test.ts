import { describe, expect, it, vi } from 'vitest';
import {
  AUDITION_LANG_TAGS,
  BrowserTtsError,
  createBrowserTts,
  normalizeSpokenAssistantName,
  pickBrowserVoice,
  splitIntoSpeechChunks,
  type BrowserVoiceInfo,
} from './browser-tts';

function voice(name: string, lang: string, localService = true): BrowserVoiceInfo {
  return {
    preference: { voiceName: name, voiceURI: name, lang, localService },
    label: `${name} (${lang})`,
    voiceURIFallback: false,
  };
}

function mockSynthesis(initialVoices: SpeechSynthesisVoice[]) {
  let voices = initialVoices;
  const listeners = new Set<() => void>();
  const lastUtterance = { current: null as SpeechSynthesisUtterance | null };
  const synthesis = {
    getVoices: vi.fn(() => voices),
    speak: vi.fn((utterance: SpeechSynthesisUtterance) => {
      lastUtterance.current = utterance;
    }),
    cancel: vi.fn(),
    addEventListener: vi.fn((_type: string, listener: () => void) => {
      listeners.add(listener);
    }),
    removeEventListener: vi.fn((_type: string, listener: () => void) => {
      listeners.delete(listener);
    }),
    emitVoicesChanged: (next: SpeechSynthesisVoice[]) => {
      voices = next;
      for (const listener of [...listeners]) listener();
    },
    lastUtterance,
  };
  class FakeUtterance {
    text: string;
    lang = '';
    voice: SpeechSynthesisVoice | null = null;
    rate = 1;
    pitch = 1;
    volume = 1;
    onstart: (() => void) | null = null;
    onend: (() => void) | null = null;
    onerror: ((event: { error: string }) => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  }
  return {
    synthesis: synthesis as unknown as SpeechSynthesis & typeof synthesis,
    Utterance: FakeUtterance as unknown as typeof SpeechSynthesisUtterance,
  };
}

const realVoices = [
  { name: 'Microsoft David - English (United States)', voiceURI: 'David', lang: 'en-US', localService: true, default: true },
  { name: 'Microsoft Zira - English (United States)', voiceURI: 'Zira', lang: 'en-US', localService: true, default: false },
] as SpeechSynthesisVoice[];

describe('browser voice resolution', () => {
  it('never silently substitutes an approved voiceURI', () => {
    const voices = [voice('Zira', 'en-US'), voice('Hindi Online', 'hi-IN', false)];
    expect(pickBrowserVoice(voices, { preferredVoiceURI: 'missing-voice', langTags: AUDITION_LANG_TAGS.english })).toBeNull();
    expect(pickBrowserVoice(voices, { preferredVoiceURI: 'Zira', langTags: AUDITION_LANG_TAGS.english })?.preference.voiceURI).toBe('Zira');
  });

  it('keeps local-first policy even for a preferred online voice', () => {
    const voices = [voice('Microsoft Hemant - Hindi (India)', 'hi-IN', false)];
    expect(pickBrowserVoice(voices, { preferredVoiceURI: 'Microsoft Hemant - Hindi (India)' })).toBeNull();
    expect(
      pickBrowserVoice(voices, {
        preferredVoiceURI: 'Microsoft Hemant - Hindi (India)',
        localOnly: false,
      })?.preference.voiceURI,
    ).toBe('Microsoft Hemant - Hindi (India)');
  });

  it('prefers local voices and matches hi-IN / en-IN before generic prefixes', () => {
    const voices = [
      voice('Hindi Online', 'hi-IN', false),
      voice('English India', 'en-IN'),
      voice('English US', 'en-US'),
      voice('Hindi Local', 'hi-IN'),
    ];
    expect(pickBrowserVoice(voices, { langTags: AUDITION_LANG_TAGS.hindi })?.preference.voiceName).toBe('Hindi Local');
    expect(pickBrowserVoice(voices, { langTags: AUDITION_LANG_TAGS.english })?.preference.voiceName).toBe('English India');
    expect(pickBrowserVoice([voice('US', 'en-US')], { langTags: AUDITION_LANG_TAGS.english })?.preference.voiceName).toBe('US');
    expect(pickBrowserVoice([voice('US', 'en-US')], { langTags: AUDITION_LANG_TAGS.hindi })).toBeNull();
  });

  it('resolves a response-language voice without forcing an incompatible approved voice', () => {
    const englishApproved = voice('Microsoft Mark - English (United States)', 'en-US');
    const hindiLocal = voice('Microsoft Hemant - Hindi (India)', 'hi-IN');
    expect(
      pickBrowserVoice([englishApproved, hindiLocal], {
        preferredVoiceURI: englishApproved.preference.voiceURI,
        langTags: AUDITION_LANG_TAGS.hindi,
      })?.preference.voiceURI,
    ).toBe(hindiLocal.preference.voiceURI);
    expect(
      pickBrowserVoice([englishApproved], {
        preferredVoiceURI: englishApproved.preference.voiceURI,
        langTags: AUDITION_LANG_TAGS.hindi,
      }),
    ).toBeNull();
    expect(
      pickBrowserVoice([englishApproved], {
        preferredVoiceURI: englishApproved.preference.voiceURI,
        langTags: AUDITION_LANG_TAGS.english,
      })?.preference.voiceURI,
    ).toBe(englishApproved.preference.voiceURI);
  });

  it('resolves a real hi-IN voice when online voices are allowed, keeping local voices first', () => {
    const englishApproved = voice('Microsoft Mark - English (United States)', 'en-US');
    const hindiOnline = voice('Microsoft स्वरा Online (Natural) - Hindi (India)', 'hi-IN', false);
    const hindiLocal = voice('Microsoft Hemant - Hindi (India)', 'hi-IN');
    expect(
      pickBrowserVoice([englishApproved, hindiOnline], {
        preferredVoiceURI: englishApproved.preference.voiceURI,
        langTags: AUDITION_LANG_TAGS.hindi,
        localOnly: false,
      })?.preference.voiceURI,
    ).toBe(hindiOnline.preference.voiceURI);
    expect(
      pickBrowserVoice([hindiOnline, englishApproved, hindiLocal], {
        preferredVoiceURI: englishApproved.preference.voiceURI,
        langTags: AUDITION_LANG_TAGS.hindi,
        localOnly: false,
      })?.preference.voiceURI,
    ).toBe(hindiLocal.preference.voiceURI);
  });
});

describe('createBrowserTts', () => {
  it('waits for voiceschanged when getVoices() starts empty', async () => {
    const { synthesis, Utterance } = mockSynthesis([]);
    const tts = createBrowserTts({ synthesis, Utterance, voicesTimeoutMs: 200 });
    const pending = tts.listVoices();
    synthesis.emitVoicesChanged(realVoices);
    const voices = await pending;
    expect(voices.map((v) => v.preference.voiceName)).toEqual([
      'Microsoft David - English (United States)',
      'Microsoft Zira - English (United States)',
    ]);
  });

  it('enumerates Hindi online voices with name, lang, localService and voiceURI', async () => {
    const hindiOnline = {
      name: 'Microsoft Hemant - Hindi (India)',
      voiceURI: 'Microsoft Hemant - Hindi (India)',
      lang: 'hi-IN',
      localService: false,
      default: false,
    } as SpeechSynthesisVoice;
    const { synthesis, Utterance } = mockSynthesis([...realVoices, hindiOnline]);
    const tts = createBrowserTts({ synthesis, Utterance });
    const voices = await tts.listVoices();
    expect(voices).toHaveLength(3);
    expect(voices[2]?.preference).toEqual({
      voiceName: 'Microsoft Hemant - Hindi (India)',
      voiceURI: 'Microsoft Hemant - Hindi (India)',
      lang: 'hi-IN',
      localService: false,
    });
    expect(voices[2]?.voiceURIFallback).toBe(false);
  });

  it('does not drop a voice whose browser omitted voiceURI', async () => {
    const noUri = {
      name: 'Google हिन्दी',
      voiceURI: '',
      lang: 'hi-IN',
      localService: false,
      default: false,
    } as SpeechSynthesisVoice;
    const { synthesis, Utterance } = mockSynthesis([noUri]);
    const tts = createBrowserTts({ synthesis, Utterance });
    const voices = await tts.listVoices();
    expect(voices).toHaveLength(1);
    expect(voices[0]?.preference.lang).toBe('hi-IN');
    expect(voices[0]?.preference.localService).toBe(false);
    expect(voices[0]?.voiceURIFallback).toBe(true);
  });

  it('subscribes to voiceschanged and unsubscribes cleanly', async () => {
    const { synthesis, Utterance } = mockSynthesis(realVoices);
    const tts = createBrowserTts({ synthesis, Utterance });
    const listener = vi.fn();
    const unsubscribe = tts.onVoicesChanged(listener);
    synthesis.emitVoicesChanged(realVoices);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    synthesis.emitVoicesChanged(realVoices);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('blocks an online preferred voice unless online voices are allowed', async () => {
    const hindiOnline = {
      name: 'Microsoft Hemant - Hindi (India)',
      voiceURI: 'Microsoft Hemant - Hindi (India)',
      lang: 'hi-IN',
      localService: false,
      default: false,
    } as SpeechSynthesisVoice;
    const { synthesis, Utterance } = mockSynthesis([...realVoices, hindiOnline]);
    const tts = createBrowserTts({ synthesis, Utterance });
    await expect(
      tts.speak('नमस्ते', { preferredVoiceURI: hindiOnline.voiceURI, langTags: AUDITION_LANG_TAGS.hindi }),
    ).rejects.toMatchObject({ kind: 'BROWSER_TTS_UNAVAILABLE' });
    expect(synthesis.speak).not.toHaveBeenCalled();
  });

  it('reports missing support honestly', async () => {
    const tts = createBrowserTts({ synthesis: null, Utterance: null });
    expect(tts.supported()).toBe(false);
    expect(await tts.listVoices()).toEqual([]);
    await expect(tts.speak('Hello', { langTags: AUDITION_LANG_TAGS.english })).rejects.toMatchObject({
      kind: 'BROWSER_TTS_UNAVAILABLE',
    });
  });

  it('speaks with the matching voice and resolves on end', async () => {
    const { synthesis, Utterance } = mockSynthesis(realVoices);
    const tts = createBrowserTts({ synthesis, Utterance });
    const speaking = tts.speak('Hello, I am AI brdr', { langTags: AUDITION_LANG_TAGS.english });
    await vi.waitFor(() => expect(synthesis.speak).toHaveBeenCalledTimes(1));
    const utterance = synthesis.lastUtterance.current as unknown as {
      text: string;
      lang: string;
      voice: SpeechSynthesisVoice | null;
      onend: (() => void) | null;
    };
    expect(utterance.text).toBe('Hello, I am AI Brother');
    expect(utterance.lang).toBe('en-US');
    expect(utterance.voice?.name).toBe('Microsoft David - English (United States)');
    expect(synthesis.speak).toHaveBeenCalledTimes(1);
    utterance.onend?.();
    await expect(speaking).resolves.toMatchObject({ preference: { lang: 'en-US' } });
  });

  it('normalizes legacy assistant spellings so TTS speaks AI Brother', () => {
    expect(normalizeSpokenAssistantName('Mera naam AI brdr hai.')).toBe(
      'Mera naam AI Brother hai.',
    );
    expect(normalizeSpokenAssistantName('Main AI-brdr hoon.')).toBe('Main AI Brother hoon.');
    expect(normalizeSpokenAssistantName('मेरा नाम बीआरडीआर है।')).toBe(
      'मेरा नाम AI Brother है।',
    );
  });

  it('splits multi-sentence English and Hindi responses into clean chunks', () => {
    expect(
      splitIntoSpeechChunks(
        'Main AI Brother hoon. Mujhe Sachin Kumar Ratour ji ne banaya hai. Main inka personal AI assistant hoon.',
      ),
    ).toEqual([
      'Main AI Brother hoon.',
      'Mujhe Sachin Kumar Ratour ji ne banaya hai.',
      'Main inka personal AI assistant hoon.',
    ]);
    expect(splitIntoSpeechChunks('नमस्ते। मेरा नाम AI Brother है।')).toEqual([
      'नमस्ते।',
      'मेरा नाम AI Brother है।',
    ]);
  });

  it('speaks multi-sentence text sequentially without truncating chunks', async () => {
    const { synthesis, Utterance } = mockSynthesis(realVoices);
    const spokenTexts: string[] = [];
    const utterances: Array<{ onend: (() => void) | null }> = [];
    synthesis.speak.mockImplementation((utterance: SpeechSynthesisUtterance) => {
      spokenTexts.push(utterance.text);
      utterances.push(utterance as unknown as { onend: (() => void) | null });
      synthesis.lastUtterance.current = utterance;
    });
    const tts = createBrowserTts({ synthesis, Utterance });
    const speaking = tts.speak('First sentence. Second sentence.', {
      langTags: AUDITION_LANG_TAGS.english,
    });

    await vi.waitFor(() => expect(spokenTexts).toEqual(['First sentence.']));
    utterances[0]?.onend?.();
    await vi.waitFor(() => expect(spokenTexts).toEqual(['First sentence.', 'Second sentence.']));
    utterances[1]?.onend?.();
    await expect(speaking).resolves.toMatchObject({ preference: { lang: 'en-US' } });
    expect(synthesis.cancel).not.toHaveBeenCalled();
  });

  it('prevents overlapping speech when a second speak() interrupts listVoices()', async () => {
    const { synthesis, Utterance } = mockSynthesis([]);
    const tts = createBrowserTts({ synthesis, Utterance, voicesTimeoutMs: 500 });

    const first = tts.speak('Old message', { langTags: AUDITION_LANG_TAGS.english });
    const second = tts.speak('New message', { langTags: AUDITION_LANG_TAGS.english });
    synthesis.emitVoicesChanged(realVoices);

    await expect(first).resolves.toBeNull();
    await vi.waitFor(() => expect(synthesis.speak).toHaveBeenCalledTimes(1));
    const utterance = synthesis.lastUtterance.current as unknown as {
      text: string;
      onend: (() => void) | null;
    };
    expect(utterance.text).toBe('New message');
    utterance.onend?.();
    await expect(second).resolves.toMatchObject({ preference: { lang: 'en-US' } });
  });

  it('matches utterance.voice by name when the browser omitted voiceURI', async () => {
    const noUri = {
      name: 'Local English Voice',
      voiceURI: '',
      lang: 'en-US',
      localService: true,
      default: true,
    } as SpeechSynthesisVoice;
    const { synthesis, Utterance } = mockSynthesis([noUri]);
    const tts = createBrowserTts({ synthesis, Utterance });

    const speaking = tts.speak('Hello', { preferredVoiceURI: 'Local English Voice' });
    await vi.waitFor(() => expect(synthesis.speak).toHaveBeenCalledTimes(1));
    const utterance = synthesis.lastUtterance.current as unknown as {
      voice: SpeechSynthesisVoice | null;
      onend: (() => void) | null;
    };
    expect(utterance.voice).toBe(noUri);
    utterance.onend?.();
    await expect(speaking).resolves.toMatchObject({
      preference: { voiceName: 'Local English Voice' },
    });
  });

  it('rejects Hindi audition when no Hindi voice is installed and reports available voices', async () => {
    const { synthesis, Utterance } = mockSynthesis(realVoices);
    const tts = createBrowserTts({ synthesis, Utterance });
    await expect(tts.speak('नमस्ते', { langTags: AUDITION_LANG_TAGS.hindi })).rejects.toBeInstanceOf(BrowserTtsError);
    await expect(
      tts.speak('नमस्ते', {
        preferredVoiceURI: 'David',
        langTags: AUDITION_LANG_TAGS.hindi,
        localOnly: false,
      }),
    ).rejects.toMatchObject({
      kind: 'NO_VOICE_FOR_LANGUAGE',
      message: expect.stringContaining('Available browser voices: en-US'),
    });
    expect(synthesis.speak).not.toHaveBeenCalled();
  });

  it('speaks Hindi with a real hi-IN voice when available and never forces an en-US approved voice', async () => {
    const hindiOnline = {
      name: 'Microsoft स्वरा Online (Natural) - Hindi (India)',
      voiceURI: 'Microsoft स्वरा Online (Natural) - Hindi (India)',
      lang: 'hi-IN',
      localService: false,
      default: false,
    } as SpeechSynthesisVoice;
    const { synthesis, Utterance } = mockSynthesis([...realVoices, hindiOnline]);
    const tts = createBrowserTts({ synthesis, Utterance });
    const speaking = tts.speak('मैं बिल्कुल बढ़िया हूँ। आपका धन्यवाद!', {
      preferredVoiceURI: 'David',
      langTags: AUDITION_LANG_TAGS.hindi,
      localOnly: false,
    });
    const utterances: Array<{
      text: string;
      lang: string;
      voice: SpeechSynthesisVoice | null;
      onend: (() => void) | null;
    }> = [];
    synthesis.speak.mockImplementation((utterance: SpeechSynthesisUtterance) => {
      utterances.push(utterance as unknown as (typeof utterances)[number]);
      synthesis.lastUtterance.current = utterance;
    });
    await vi.waitFor(() => expect(utterances.length).toBe(1));
    expect(utterances[0]?.voice).toBe(hindiOnline);
    expect(utterances[0]?.lang).toBe('hi-IN');
    utterances[0]?.onend?.();
    await vi.waitFor(() => expect(utterances.length).toBe(2));
    utterances[1]?.onend?.();
    await expect(speaking).resolves.toMatchObject({ preference: { lang: 'hi-IN' } });
  });

  it('cancels active speech and resolves without an error', async () => {
    const { synthesis, Utterance } = mockSynthesis(realVoices);
    const tts = createBrowserTts({ synthesis, Utterance });
    const speaking = tts.speak('Hello', { langTags: AUDITION_LANG_TAGS.english });
    await vi.waitFor(() => expect(synthesis.speak).toHaveBeenCalledTimes(1));
    tts.cancel();
    expect(synthesis.cancel).toHaveBeenCalled();
    await expect(speaking).resolves.toBeNull();
  });

  it('detects a silent Chrome cutoff with the watchdog', async () => {
    vi.useFakeTimers();
    try {
      const { synthesis, Utterance } = mockSynthesis(realVoices);
      const tts = createBrowserTts({ synthesis, Utterance, watchdogMs: 1000 });
      const speaking = tts.speak('Hello', { langTags: AUDITION_LANG_TAGS.english });
      const assertion = expect(speaking).rejects.toMatchObject({ kind: 'SPEECH_TIMEOUT' });
      await vi.advanceTimersByTimeAsync(1000);
      await assertion;
      expect(synthesis.cancel).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
