import { ASSISTANT_SPOKEN_NAME, type VoiceState } from '@ai-brdr/shared';
import { RECOGNITION_LANGUAGES, type RecognitionLang } from '../lib/browser-stt';
import { useVoiceAssistant } from '../lib/use-voice-assistant';

export interface VoicePanelProps {
  /** Session greeting from @ai-brdr/shared, reusable for a real TTS check. */
  readonly greeting: string;
}

const STATE_LABELS: Readonly<Record<VoiceState, string>> = {
  idle: 'Idle',
  'requesting-microphone': 'Requesting microphone',
  listening: 'Listening',
  processing: 'Processing',
  speaking: 'Speaking',
  error: 'Error',
};

const STATE_COLORS: Readonly<Record<VoiceState, string>> = {
  idle: 'text-brdr-muted border-brdr-cyan/20 bg-brdr-bg/60',
  'requesting-microphone': 'text-brdr-cyan border-brdr-cyan/50 bg-brdr-cyan/10',
  listening: 'text-emerald-300 border-emerald-400/50 bg-emerald-500/10',
  processing: 'text-amber-300 border-amber-400/50 bg-amber-500/10',
  speaking: 'text-brdr-cyan border-brdr-cyan/50 bg-brdr-cyan/10',
  error: 'text-rose-300 border-rose-400/50 bg-rose-500/10',
};

const WAVE_HEIGHTS = [10, 18, 28, 14, 34, 20, 40, 22, 30, 16, 26, 12] as const;

export function VoicePanel({ greeting }: VoicePanelProps): React.JSX.Element {
  const voice = useVoiceAssistant();
  const state = voice.voiceState;
  const busy = state !== 'idle' && state !== 'error';
  const waveActive = state === 'listening' || state === 'speaking';
  const speakableText = voice.reply ?? voice.transcript;

  return (
    <section
      aria-labelledby="voice-panel-title"
      className="brdr-glass rounded-2xl border-brdr-cyan/35 px-4 py-3 shadow-[0_0_32px_rgba(14,165,233,0.16)]"
    >
      {/* Main futuristic voice dock bar matching the bottom of the reference image */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Waveform & live status */}
        <div className="flex min-w-[220px] flex-1 items-center gap-3">
          <div
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brdr-cyan/40 bg-brdr-cyan/10 shadow-[0_0_16px_rgba(34,211,238,0.28)]"
          >
            <div className="flex h-5 items-center gap-0.5">
              {[10, 18, 12, 20, 10].map((h, idx) => (
                <span
                  key={idx}
                  className={`w-0.5 rounded-full bg-brdr-cyan ${waveActive ? 'wave-bar-active' : 'opacity-70'}`}
                  style={{ height: `${h}px`, animationDelay: `${idx * 90}ms` }}
                />
              ))}
            </div>
          </div>

          <div className="min-w-0">
            <p className="font-mono text-[9px] uppercase tracking-[0.24em] text-brdr-muted">
              Voice Assistant · Phase 1
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="voice-panel-title" className="text-xs font-semibold tracking-wide text-brdr-text">
                {ASSISTANT_SPOKEN_NAME} Voice
              </h2>
              <span
                data-testid="voice-state"
                role="status"
                className={`rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] ${STATE_COLORS[state]}`}
              >
                {STATE_LABELS[state]}
              </span>
            </div>
          </div>

          <div
            aria-hidden="true"
            className="hidden h-9 flex-1 items-center justify-center gap-1 px-2 xl:flex"
          >
            {WAVE_HEIGHTS.map((height, idx) => (
              <span
                key={idx}
                className={`w-1 rounded-full bg-gradient-to-t from-sky-500/70 via-cyan-300 to-purple-400/80 transition-all ${
                  waveActive ? 'wave-bar-active opacity-95' : 'opacity-35'
                }`}
                style={{
                  height: `${waveActive ? height : Math.max(6, Math.round(height * 0.42))}px`,
                  animationDelay: `${idx * 75}ms`,
                }}
              />
            ))}
          </div>
        </div>

        {/* Center: Prominent circular glowing Mic & Stop buttons */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            data-testid="voice-start"
            disabled={busy}
            aria-label="Start listening"
            title="Start listening"
            onClick={() => {
              void voice.startListening();
            }}
            className={`flex h-11 w-11 items-center justify-center rounded-full border transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brdr-cyan disabled:cursor-not-allowed disabled:opacity-40 ${
              state === 'listening'
                ? 'border-emerald-300 bg-emerald-500/25 text-emerald-200 shadow-[0_0_24px_rgba(52,211,153,0.55)]'
                : 'border-brdr-cyan/80 bg-brdr-cyan/15 text-brdr-cyan shadow-[0_0_22px_rgba(34,211,238,0.42)] hover:bg-brdr-cyan/25'
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
              <rect x="9" y="3" width="6" height="11" rx="3" stroke="currentColor" strokeWidth="1.8" />
              <path
                d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21m-3 0h6"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </button>

          {state === 'listening' ? (
            <button
              type="button"
              data-testid="voice-stop-transcribe"
              aria-label="Stop & transcribe"
              title="Stop & transcribe"
              onClick={() => {
                void voice.stopAndTranscribe();
              }}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-rose-400/85 bg-rose-500/20 text-rose-300 shadow-[0_0_22px_rgba(251,113,133,0.45)] transition hover:bg-rose-500/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300"
            >
              <span className="h-3.5 w-3.5 rounded-[3px] bg-current" aria-hidden="true" />
              <span className="sr-only">Stop &amp; transcribe</span>
            </button>
          ) : null}

          {state === 'speaking' ? (
            <button
              type="button"
              data-testid="voice-stop-speaking"
              aria-label="Stop speaking"
              title="Stop speaking"
              onClick={voice.stopSpeaking}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-rose-400/85 bg-rose-500/20 text-rose-300 shadow-[0_0_22px_rgba(251,113,133,0.45)] transition hover:bg-rose-500/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300"
            >
              <span className="h-3.5 w-3.5 rounded-[3px] bg-current" aria-hidden="true" />
              <span className="sr-only">Stop speaking</span>
            </button>
          ) : null}

          {state === 'listening' || state === 'requesting-microphone' ? (
            <button
              type="button"
              data-testid="voice-cancel"
              onClick={voice.cancelListening}
              className="rounded-full border border-brdr-cyan/25 bg-brdr-bg/70 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-brdr-text transition hover:bg-brdr-cyan/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brdr-cyan"
            >
              Cancel
            </button>
          ) : null}
        </div>

        {/* Right: Language selector, quick speak controls & status pills */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <label className="sr-only" htmlFor="voice-recognition-lang">
            Speech recognition language
          </label>
          <select
            id="voice-recognition-lang"
            data-testid="voice-lang"
            value={voice.recognitionLang}
            disabled={busy}
            onChange={(event) => {
              voice.setRecognitionLang(event.target.value as RecognitionLang);
            }}
            className="rounded-full border border-brdr-cyan/25 bg-brdr-bg/85 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-brdr-text transition disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brdr-cyan"
          >
            {RECOGNITION_LANGUAGES.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label} ({item.code})
              </option>
            ))}
          </select>

          {speakableText && (state === 'idle' || state === 'error') ? (
            <button
              type="button"
              data-testid="voice-speak"
              onClick={() => {
                void voice.speakText(speakableText);
              }}
              className="rounded-full border border-brdr-cyan/35 bg-brdr-cyan/10 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-brdr-cyan transition hover:bg-brdr-cyan/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brdr-cyan"
            >
              {voice.reply ? 'Speak identity reply' : 'Speak transcript'}
            </button>
          ) : null}

          <button
            type="button"
            data-testid="voice-speak-greeting"
            disabled={busy}
            onClick={() => {
              void voice.speakText(greeting);
            }}
            className="rounded-full border border-purple-400/35 bg-purple-500/10 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-purple-200 transition hover:bg-purple-500/20 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-400"
          >
            Speak greeting
          </button>
        </div>
      </div>

      {/* Compact live badges + transcript & reply strip */}
      <div className="mt-2.5 grid gap-2.5 lg:grid-cols-2" aria-live="polite">
        <div className="rounded-xl border border-brdr-cyan/15 bg-brdr-bg/60 px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-brdr-cyan">
              Speech to text
            </p>
            <span
              data-testid="voice-config"
              className="rounded border border-brdr-cyan/15 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-brdr-muted"
            >
              {voice.configured === null
                ? 'Checking voice status'
                : voice.configured
                  ? 'Voice service configured'
                  : 'Voice service not configured'}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-brdr-text" data-testid="voice-transcript">
            {voice.transcript ??
              (state === 'listening'
                ? 'Listening… speak now. Your words will appear here.'
                : voice.recognitionSupported
                  ? 'Click Start listening and speak. Browser speech recognition may send audio to an online browser service.'
                  : 'Web Speech Recognition is not supported in this browser. Try Chrome or Edge on Windows.')}
          </p>
          {voice.capturedBytes !== null ? (
            <p className="mt-1 font-mono text-[9px] text-brdr-muted">
              Captured {voice.capturedBytes} bytes · uploaded only after your explicit action
            </p>
          ) : null}
        </div>

        <div className="rounded-xl border border-purple-400/20 bg-brdr-bg/60 px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-purple-300">
              Text to speech / identity reply
            </p>
            <span
              data-testid="voice-active"
              className="max-w-[260px] truncate rounded border border-brdr-cyan/15 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-brdr-muted"
            >
              {voice.status
                ? voice.status.ttsProvider === 'browser'
                  ? `Voice: ${voice.status.browserVoice?.voiceName ?? 'browser'} · free browser · ${voice.status.approvedByUser ? 'approved by you' : 'provisional'}`
                  : `Voice: ${voice.status.ttsVoice} · OpenAI · ${voice.status.approvedByUser ? 'approved by you' : 'provisional'}`
                : 'Voice: checking'}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-brdr-text" data-testid="voice-reply">
            {voice.reply ??
              (voice.transcript
                ? 'Transcript received. No AI conversation model is connected yet — only fixed identity responses are available in Phase 1.'
                : 'Click Speak greeting to hear the session greeting, or speak an identity question after transcription.')}
          </p>
        </div>
      </div>

      {voice.errorMessage ? (
        <div
          role="alert"
          data-testid="voice-error"
          className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-400/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200"
        >
          <span>{voice.errorMessage}</span>
          <button
            type="button"
            onClick={voice.clearError}
            className="rounded border border-rose-400/45 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-rose-200 hover:bg-rose-400/15"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <p className="mt-2 font-mono text-[9px] leading-relaxed text-brdr-muted/85">
        No wake-word detection. No background listening. Recognition starts only when you click
        Start listening and stops when you finish speaking, click Stop &amp; transcribe, or click
        Cancel. Browser Speech Recognition may send microphone audio to an online browser vendor
        service (it is not guaranteed local or offline). Fixed identity replies are spoken
        automatically only using your approved free browser TTS voice — no paid OpenAI STT or TTS
        calls are made. API keys stay on the local server.
      </p>
    </section>
  );
}
