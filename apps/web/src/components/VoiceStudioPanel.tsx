import {
  TTS_VOICES,
  VOICE_AUDITION_SENTENCES,
  type AuditionLanguage,
  type TtsVoice,
} from '@ai-brdr/shared';
import { useState } from 'react';
import type { BrowserVoiceInfo } from '../lib/browser-tts';
import { useVoiceStudio } from '../lib/use-voice-studio';
import {
  browserSampleKey,
  formatAuditionCostEstimate,
  sampleKey,
  STUDIO_COMPARISON_CRITERIA,
  TTS_VOICE_DOCS_URL,
  voiceSupportsAuditionLanguage,
} from '../lib/voice-studio-helpers';

const LANGUAGES: readonly { readonly id: AuditionLanguage; readonly label: string }[] = [
  { id: 'english', label: 'English' },
  { id: 'hindi', label: 'हिंदी' },
];

const BUTTON_CLASS =
  'rounded border border-brdr-cyan/25 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-brdr-text transition hover:bg-brdr-cyan/10 disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brdr-cyan';

export function VoiceStudioPanel(): React.JSX.Element {
  const studio = useVoiceStudio();
  const [paidCallsConfirmed, setPaidCallsConfirmed] = useState(false);
  const [checkedVoices, setCheckedVoices] = useState<TtsVoice[]>([]);
  const [pendingApproval, setPendingApproval] = useState<TtsVoice | null>(null);
  const [pendingBrowserApproval, setPendingBrowserApproval] = useState<BrowserVoiceInfo | null>(null);
  const [includeOnlineVoices, setIncludeOnlineVoices] = useState(false);

  const sentences = studio.status?.auditionSentences ?? VOICE_AUDITION_SENTENCES;
  const configured = studio.status?.configured ?? false;
  const provider = studio.status?.ttsProvider ?? 'openai';
  const activeBrowserVoice = studio.status?.browserVoice ?? null;
  const activeVoice = studio.status?.ttsVoice ?? 'nova';
  const approved = studio.status?.approvedByUser ?? false;
  const busy = studio.generatingBatch || studio.playingKey !== null;
  const checkedSampleCount = checkedVoices.length * LANGUAGES.length;
  const browserActive = provider === 'browser';

  // Show every detected voice so installed/online Hindi voices are never hidden.
  // Online voices remain opt-in: Play/Select are gated until the user enables them.
  const visibleBrowserVoices = studio.browserVoices;
  const browserHindiCount = studio.browserVoices.filter((item) =>
    item.preference.lang.toLowerCase().startsWith('hi'),
  ).length;
  const browserEnInCount = studio.browserVoices.filter(
    (item) => item.preference.lang.toLowerCase() === 'en-in',
  ).length;

  const toggleVoice = (voice: TtsVoice): void => {
    setCheckedVoices((previous) =>
      previous.includes(voice) ? previous.filter((item) => item !== voice) : [...previous, voice],
    );
  };

  const generateChecked = (): void => {
    const keys = checkedVoices.flatMap((voice) =>
      LANGUAGES.map((language) => sampleKey(voice, language.id)),
    );
    void studio.generateBatch(keys, paidCallsConfirmed);
  };

  return (
    <section
      aria-labelledby="studio-panel-title"
      className="brdr-scroll max-h-[380px] overflow-y-auto rounded-xl border border-purple-400/25 bg-brdr-bg/45 p-4 pr-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-brdr-muted">
            Phase 1 · Your decision
          </p>
          <h2 id="studio-panel-title" className="mt-1 text-sm font-semibold tracking-wide text-brdr-text">
            AI brdr Voice Selection Studio
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="studio-provider"
            className="rounded-md border border-brdr-cyan/25 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-brdr-cyan"
          >
            Provider: {browserActive ? 'Free · Browser' : 'OpenAI · paid'}
          </span>
          <span
            data-testid="studio-active-voice"
            className="rounded-md border border-brdr-cyan/25 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-brdr-cyan"
          >
            Active: {browserActive ? activeBrowserVoice?.voiceName ?? 'browser voice' : activeVoice}
          </span>
          <span
            data-testid="studio-approval"
            className={`rounded-md border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] ${
              approved
                ? 'border-emerald-400/40 text-emerald-300'
                : 'border-amber-400/40 text-amber-300'
            }`}
          >
            {approved ? 'Approved by you' : 'Provisional · not approved'}
          </span>
        </div>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-brdr-muted">
        AI brdr uses these exact same Hindi and English identity sentences for every voice so you can
        compare softness, naturalness, pronunciation, clarity and Hindi–English fluency yourself.
        No voice is finalized until you personally approve it.
      </p>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-brdr-cyan/10 bg-brdr-bg/60 px-3 py-2.5">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-brdr-muted">
            Identical English test sentence
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-brdr-text" data-testid="studio-sentence-en">
            {sentences.english}
          </p>
        </div>
        <div className="rounded-xl border border-brdr-cyan/10 bg-brdr-bg/60 px-3 py-2.5">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-brdr-muted">
            Identical Hindi test sentence
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-brdr-text" data-testid="studio-sentence-hi">
            {sentences.hindi}
          </p>
        </div>
      </div>

      {/* Free, local-first option: Web Speech API (window.speechSynthesis) */}
      <div
        className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-500/5 p-4"
        data-testid="studio-browser-section"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-emerald-300">
              Free · Browser Web Speech API
            </p>
            <h3 className="mt-1 text-sm font-semibold text-brdr-text">
              Voices installed on this Windows Chrome (₹0 / $0)
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void studio.refreshBrowserVoices()}
            className={BUTTON_CLASS}
            data-testid="studio-browser-refresh"
          >
            Refresh voices
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-brdr-muted">
          Speaks locally through <code className="text-brdr-text">window.speechSynthesis</code>. No
          OpenAI API call, no cost, no audio file or MP3 cache — Play and Replay are live speech.
          Voices are enumerated from the browser at runtime, never invented. Chrome may cut off long
          utterances (~15s); a watchdog stops playback and reports it honestly.
        </p>

        <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.12em] text-brdr-muted" data-testid="studio-browser-langs">
          Detected: {studio.browserVoices.length} total · {browserHindiCount} Hindi (hi-*) ·{' '}
          {browserEnInCount} English (en-IN) ·{' '}
          {studio.browserVoices.filter((v) => v.preference.localService).length} on-device
        </p>

        {browserHindiCount === 0 || browserEnInCount === 0 ? (
          <p
            role="status"
            data-testid="studio-browser-missing-langs"
            className="mt-2 rounded-lg border border-amber-400/25 bg-amber-500/5 px-3 py-2 text-xs text-amber-100/90"
          >
            {browserHindiCount === 0 ? 'No Hindi (hi-IN) voice is installed' : 'Hindi voice available'}
            ; {browserEnInCount === 0 ? 'no English (India) (en-IN) voice is installed' : 'English (India) voice available'}.
            Install the matching voice pack in Windows Settings → Time &amp; language → Speech →
            Voices to audition those languages. No fake Hindi audio is generated.
          </p>
        ) : null}

        {!studio.browserTtsSupported ? (
          <p role="alert" className="mt-2 text-xs text-rose-300">
            This browser does not support Web Speech synthesis. Free browser TTS is unavailable.
          </p>
        ) : null}

        <label className="mt-2 flex cursor-pointer items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-brdr-muted">
          <input
            type="checkbox"
            data-testid="studio-browser-online"
            checked={includeOnlineVoices}
            onChange={(event) => setIncludeOnlineVoices(event.target.checked)}
            className="h-3.5 w-3.5 accent-cyan-400"
          />
          Allow online browser voices (spoken text may be sent to Microsoft/Google; off by default)
        </label>

        {visibleBrowserVoices.length === 0 ? (
          <p className="mt-3 text-xs text-rose-300">
            No on-device browser voices were detected. Check Windows speech voice packs or enable
            online browser voices above.
          </p>
        ) : null}

        <div
          className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3"
          data-testid="studio-browser-voices"
        >
          {visibleBrowserVoices.map((voice, index) => {
            const isSelected =
              browserActive && activeBrowserVoice?.voiceURI === voice.preference.voiceURI;
            return (
              <article
                key={voice.preference.voiceURI}
                data-testid={`studio-browser-voice-${index}`}
                className={`rounded-xl border px-3 py-2.5 ${
                  isSelected ? 'border-emerald-400/45 bg-emerald-400/5' : 'border-brdr-cyan/10 bg-brdr-bg/60'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-brdr-text">
                    {voice.preference.voiceName}
                  </span>
                  <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-brdr-muted">
                    {voice.preference.lang} · {voice.preference.localService ? 'LOCAL' : 'ONLINE'}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[9px] leading-relaxed text-brdr-muted/80">
                  <span className="text-brdr-muted">voiceURI:</span> {voice.preference.voiceURI}
                  {voice.voiceURIFallback ? ' (display fallback)' : ''}
                </p>
                {isSelected ? (
                  <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.12em] text-emerald-300">
                    {approved ? 'Selected free voice' : 'Selected'}
                  </p>
                ) : null}

                <div className="mt-2.5 space-y-2">
                  {LANGUAGES.map((language) => {
                    const key = browserSampleKey(voice.preference.voiceURI, language.id);
                    const compatible = voiceSupportsAuditionLanguage(
                      voice.preference.lang,
                      language.id,
                    );
                    const isPlaying = studio.playingKey === key;
                    const error = studio.errors[key];
                    return (
                      <div
                        key={key}
                        className="rounded-lg border border-brdr-cyan/10 bg-brdr-panel/50 px-2 py-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-brdr-muted">
                            {language.label}
                          </span>
                          <span className="font-mono text-[9px] text-brdr-muted">
                            {!compatible
                              ? 'VOICE LANGUAGE MISMATCH'
                              : isPlaying
                                ? 'SPEAKING'
                                : 'LIVE · NO FILE'}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          <button
                            type="button"
                            data-testid={`studio-browser-play-${index}-${language.id}`}
                            disabled={!compatible || !studio.browserTtsSupported}
                            onClick={() => {
                              void studio.playBrowserSample(voice, language.id, includeOnlineVoices);
                            }}
                            className={BUTTON_CLASS}
                            title="Free live speech via Web Speech API (no API call)"
                          >
                            Play
                          </button>
                          <button
                            type="button"
                            data-testid={`studio-browser-replay-${index}-${language.id}`}
                            disabled={!compatible || !studio.browserTtsSupported}
                            onClick={() => {
                             void studio.playBrowserSample(voice, language.id, includeOnlineVoices);
                            }}
                            className={BUTTON_CLASS}
                            title="Live replay · no audio file stored"
                          >
                            Replay
                          </button>
                          <button
                            type="button"
                            data-testid={`studio-browser-stop-${index}-${language.id}`}
                            disabled={!isPlaying}
                            onClick={studio.stop}
                            className={BUTTON_CLASS}
                          >
                            Stop
                          </button>
                        </div>
                        {error ? <p className="mt-1 text-[10px] text-rose-300">{error}</p> : null}
                      </div>
                    );
                  })}
                </div>

                <div
                  className="mt-2.5"
                  data-testid={`studio-browser-approve-area-${index}`}
                >
                  {pendingBrowserApproval?.preference.voiceURI === voice.preference.voiceURI ? (
                    <div className="rounded-lg border border-emerald-400/35 bg-emerald-400/10 px-2 py-1.5">
                      <p className="text-[10px] leading-relaxed text-brdr-text">
                        Approve <strong>{voice.preference.voiceName}</strong> as the free AI brdr
                        voice for all speech? No paid API call. Saved centrally for the whole app.
                      </p>
                      <div className="mt-1 flex gap-1">
                        <button
                          type="button"
                          data-testid={`studio-browser-confirm-${index}`}
                          disabled={studio.selecting}
                          onClick={() => {
                          void studio.selectBrowserVoice(voice, includeOnlineVoices).then((ok) => {
                              if (ok) setPendingBrowserApproval(null);
                            });
                          }}
                          className="rounded border border-emerald-400/40 bg-emerald-400/10 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-emerald-300 hover:bg-emerald-400/20 disabled:opacity-40"
                        >
                          Confirm free voice
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingBrowserApproval(null)}
                          className={BUTTON_CLASS}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid={`studio-browser-select-${index}`}
                      onClick={() => setPendingBrowserApproval(voice)}
                      className={BUTTON_CLASS}
                    >
                      {isSelected && approved ? 'Change free voice…' : 'Select free voice…'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Paid OpenAI option: unchanged confirmation gate */}
      <div className="mt-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-amber-300">
          Paid · OpenAI gpt-4o-mini-tts (13 documented voices)
        </p>
        <p className="mt-1.5 text-xs leading-relaxed text-brdr-muted">
          OpenAI documents these{' '}
          <a
            href={TTS_VOICE_DOCS_URL}
            target="_blank"
            rel="noreferrer"
            className="text-brdr-cyan underline underline-offset-2"
          >
            13 built-in voices
          </a>{' '}
          (optimized for English; Hindi supported). OpenAI does not publish per-voice gender labels —
          judge softness, naturalness, pronunciation, clarity and Hindi–English fluency yourself.
          All samples use shared identity instructions and are AI-generated, not human voices.
        </p>
      </div>

      <div className="mt-3 rounded-xl border border-amber-400/25 bg-amber-500/5 px-3 py-2.5 text-xs leading-relaxed text-amber-100/90">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-amber-300">
          API cost · read before generating
        </p>
        <p className="mt-1.5">
          <code className="text-brdr-text">gpt-4o-mini-tts</code> is billed at{' '}
          <strong>$0.60 per 1M text input tokens</strong> +{' '}
          <strong>$12.00 per 1M audio output tokens</strong>; OpenAI&apos;s published average is about
          $0.015 per minute of speech, and actual cost varies with generated audio tokens. These two
          short sentences cost roughly $0.003–$0.01 per voice (both languages); all 13 voices ≈
          $0.04–$0.13. Your checked {checkedSampleCount} sample
          {checkedSampleCount === 1 ? '' : 's'} are estimated at{' '}
          <strong>{formatAuditionCostEstimate(checkedSampleCount)}</strong>. Only your OpenAI billing
          dashboard shows the exact amount. The model is deprecated by OpenAI and shuts down Jan 6,
          2027.
        </p>
        <label className="mt-2 flex cursor-pointer items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-brdr-text">
          <input
            type="checkbox"
            data-testid="studio-confirm-paid"
            checked={paidCallsConfirmed}
            onChange={(event) => setPaidCallsConfirmed(event.target.checked)}
            className="h-3.5 w-3.5 accent-cyan-400"
          />
          I understand generating samples makes paid OpenAI API calls; only generate when I click Play
          or Generate
        </label>
      </div>

      {browserActive ? (
        <p
          role="status"
          data-testid="studio-paid-paused"
          className="mt-3 rounded-xl border border-emerald-400/25 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-200"
        >
          Your approved free browser voice is active. Paid OpenAI sample generation is paused; select
          an OpenAI voice below if you want to switch back (with confirmation).
        </p>
      ) : null}

      {!configured && studio.status !== null ? (
        <p role="alert" data-testid="studio-not-configured" className="mt-3 text-xs text-rose-300">
          Voice service is not configured. Add a billing-enabled OPENAI_API_KEY to
          apps/server/.env and restart the server to generate real samples. No fake audio is shown.
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="studio-generate-checked"
          disabled={
            browserActive || !paidCallsConfirmed || !configured || checkedVoices.length === 0 || busy
          }
          onClick={generateChecked}
          className="rounded-md border border-brdr-cyan/35 bg-brdr-cyan/10 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-brdr-cyan transition hover:bg-brdr-cyan/20 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brdr-cyan"
        >
          Generate {checkedSampleCount} checked sample{checkedSampleCount === 1 ? '' : 's'}
        </button>
        <button
          type="button"
          disabled={checkedVoices.length === 13}
          onClick={() => setCheckedVoices([...TTS_VOICES])}
          className={BUTTON_CLASS}
        >
          Check all 13
        </button>
        <button
          type="button"
          disabled={checkedVoices.length === 0}
          onClick={() => setCheckedVoices([])}
          className={BUTTON_CLASS}
        >
          Clear checks
        </button>
        {busy ? (
          <button type="button" data-testid="studio-stop-all" onClick={studio.stop} className={BUTTON_CLASS}>
            Stop
          </button>
        ) : null}
      </div>

      {studio.globalError ? (
        <div
          role="alert"
          data-testid="studio-global-error"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
        >
          <span>{studio.globalError}</span>
          <button type="button" onClick={studio.clearErrors} className="underline">
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] uppercase tracking-[0.12em] text-brdr-muted">
        <span className="text-brdr-cyan">Compare:</span>
        {STUDIO_COMPARISON_CRITERIA.map((criterion) => (
          <span key={criterion}>{criterion}</span>
        ))}
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="studio-voices">
        {TTS_VOICES.map((voice) => {
          const isChecked = checkedVoices.includes(voice);
          const isActive = !browserActive && voice === activeVoice;
          return (
            <article
              key={voice}
              data-testid={`studio-voice-${voice}`}
              className={`rounded-xl border px-3 py-2.5 ${
                isActive ? 'border-brdr-cyan/45 bg-brdr-cyan/5' : 'border-brdr-cyan/10 bg-brdr-bg/60'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleVoice(voice)}
                    aria-label={`Check ${voice} for batch generation`}
                    className="h-3.5 w-3.5 accent-cyan-400"
                  />
                  <span className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-brdr-text">
                    {voice}
                  </span>
                </label>
                {isActive ? (
                  <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-brdr-cyan">
                    {approved ? 'Selected voice' : 'Provisional default'}
                  </span>
                ) : null}
              </div>

              <div className="mt-2.5 space-y-2">
                {LANGUAGES.map((language) => {
                  const key = sampleKey(voice, language.id);
                  const sample = studio.samples[key];
                  const isLoading = studio.loading[key] ?? false;
                  const isPlaying = studio.playingKey === key;
                  const error = studio.errors[key];
                  return (
                    <div key={key} className="rounded-lg border border-brdr-cyan/10 bg-brdr-panel/50 px-2 py-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-brdr-muted">
                          {language.label}
                        </span>
                        <span className="font-mono text-[9px] text-brdr-muted">
                          {isPlaying
                            ? 'PLAYING'
                            : isLoading
                              ? 'GENERATING…'
                              : sample
                                ? `READY · ${Math.round(sample.bytes / 1024)} KB`
                                : 'NOT GENERATED'}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        <button
                          type="button"
                          data-testid={`studio-play-${key}`}
                          disabled={browserActive || isLoading}
                          onClick={() => {
                            void studio.playSample(voice, language.id, paidCallsConfirmed);
                          }}
                          className={BUTTON_CLASS}
                          title="Generates real audio if needed (paid), then plays it"
                        >
                          Play
                        </button>
                        <button
                          type="button"
                          data-testid={`studio-replay-${key}`}
                          disabled={browserActive || !sample || isLoading}
                          onClick={() => {
                            void studio.playSample(voice, language.id, paidCallsConfirmed, true);
                          }}
                          className={BUTTON_CLASS}
                          title="Replays cached audio with no API call"
                        >
                          Replay
                        </button>
                        <button
                          type="button"
                          data-testid={`studio-stop-${key}`}
                          disabled={!isPlaying && !isLoading}
                          onClick={studio.stop}
                          className={BUTTON_CLASS}
                        >
                          Stop
                        </button>
                      </div>
                      {error ? <p className="mt-1 text-[10px] text-rose-300">{error}</p> : null}
                    </div>
                  );
                })}
              </div>

              <div className="mt-2.5" data-testid={`studio-approve-area-${voice}`}>
                {pendingApproval === voice ? (
                  <div className="rounded-lg border border-brdr-cyan/35 bg-brdr-cyan/10 px-2 py-1.5">
                    <p className="text-[10px] leading-relaxed text-brdr-text">
                      Approve OpenAI <strong>{voice}</strong> for all AI brdr speech?
                    </p>
                    <div className="mt-1 flex gap-1">
                      <button
                        type="button"
                        data-testid={`studio-confirm-voice-${voice}`}
                        disabled={studio.selecting}
                        onClick={() => {
                          void studio.selectVoice(voice).then((ok) => {
                            if (ok) setPendingApproval(null);
                          });
                        }}
                        className="rounded border border-emerald-400/40 bg-emerald-400/10 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-emerald-300 hover:bg-emerald-400/20 disabled:opacity-40"
                      >
                        Confirm selection
                      </button>
                      <button type="button" onClick={() => setPendingApproval(null)} className={BUTTON_CLASS}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid={`studio-select-${voice}`}
                    onClick={() => setPendingApproval(voice)}
                    className={BUTTON_CLASS}
                  >
                    {isActive && approved ? 'Change voice…' : 'Select this voice…'}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      <p className="mt-3 font-mono text-[10px] leading-relaxed text-brdr-muted">
        Provisional default from OPENAI_TTS_VOICE is never final. Only your explicit confirmation
        saves an approved voice centrally (apps/server/data/voice-selection.json), which the entire
        AI brdr application then uses for speech. OpenAI Replay uses cached MP3 audio and makes no
        paid request; free browser Replay speaks live with no audio file stored.
      </p>
    </section>
  );
}
