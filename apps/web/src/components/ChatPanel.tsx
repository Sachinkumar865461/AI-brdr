import { useState } from 'react';

const NOW_AVAILABLE = ['Live local server telemetry', 'Evidence-based module status'];
const NOT_YET_AVAILABLE = ['AI conversation & reasoning', 'Wake-word & automation', 'Memory & tools'];

export interface ChatPanelProps {
  readonly onQuickSelect?: ((target: 'identity' | 'studio' | 'status' | 'progress') => void) | undefined;
}

export function ChatPanel({ onQuickSelect }: ChatPanelProps): React.JSX.Element {
  const [draft, setDraft] = useState('');

  return (
    <section
      aria-labelledby="chat-panel-title"
      className="brdr-glass flex h-full flex-col justify-between rounded-2xl p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-brdr-cyan/60 bg-brdr-cyan/10 shadow-[0_0_16px_rgba(34,211,238,0.3)]">
            <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 text-brdr-cyan" fill="none" aria-hidden="true">
              <path
                d="M12 2.5 20 7v10l-8 4.5L4 17V7l8-4.5Z"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="12" r="2.6" fill="currentColor" />
            </svg>
            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-brdr-bg bg-emerald-400" />
          </div>
          <div className="rounded-xl border border-brdr-cyan/25 bg-brdr-bg/65 px-3 py-1.5">
            <h2 id="chat-panel-title" className="text-xs font-semibold tracking-wide text-brdr-text">
              AI Brother Chat
            </h2>
            <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-brdr-muted">
              Conversation Hub
            </p>
          </div>
        </div>
        <span className="rounded-full border border-brdr-amber/35 bg-brdr-amber/10 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.16em] text-brdr-amber">
          Layout only
        </span>
      </div>

      <div
        aria-label="Message list (empty: chat backend not implemented)"
        className="mt-3 flex flex-1 flex-col justify-center gap-3 rounded-xl border border-brdr-cyan/20 bg-brdr-bg/45 p-3.5"
      >
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-brdr-cyan/40 bg-brdr-cyan/10 text-brdr-cyan">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.6" />
              <circle cx="12" cy="4.5" r="1.3" fill="currentColor" />
              <circle cx="12" cy="19.5" r="1.3" fill="currentColor" />
              <circle cx="4.5" cy="12" r="1.3" fill="currentColor" />
              <circle cx="19.5" cy="12" r="1.3" fill="currentColor" />
            </svg>
          </span>
          <div className="flex-1 rounded-xl border border-brdr-cyan/20 bg-brdr-panel/70 px-3 py-2.5">
            <p className="text-xs font-medium text-brdr-text">Chat backend is not connected yet</p>
            <p className="mt-1 text-[11px] leading-relaxed text-brdr-muted">
              Nothing you type is sent or stored yet. Use the Voice Dock below for live identity Q&amp;A
              or jump to an active module using the icons below.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-brdr-cyan/15 bg-brdr-panel/55 px-2.5 py-2">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-brdr-cyan">Available</p>
            <ul className="mt-1 space-y-0.5 text-[10px] text-brdr-muted">
              {NOW_AVAILABLE.map((item) => (
                <li key={item}>• {item}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-purple-400/20 bg-brdr-panel/55 px-2.5 py-2">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-purple-300">Pending</p>
            <ul className="mt-1 space-y-0.5 text-[10px] text-brdr-muted">
              {NOT_YET_AVAILABLE.map((item) => (
                <li key={item}>• {item}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
          {[
            { id: 'identity' as const, label: 'Identity' },
            { id: 'studio' as const, label: 'Studio' },
            { id: 'status' as const, label: 'Status' },
            { id: 'progress' as const, label: 'Progress' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onQuickSelect?.(item.id)}
              className="rounded-lg border border-brdr-cyan/25 bg-brdr-panel/70 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-brdr-cyan transition hover:border-brdr-cyan/60 hover:bg-brdr-cyan/10 hover:shadow-[0_0_12px_rgba(34,211,238,0.22)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brdr-cyan"
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <form
        className="mt-3"
        onSubmit={(event) => {
          event.preventDefault();
        }}
      >
        <label htmlFor="chat-draft" className="sr-only">
          Message draft (chat backend not implemented)
        </label>
        <div className="flex items-center gap-2 rounded-full border border-brdr-cyan/35 bg-brdr-bg/80 px-2 py-1.5 shadow-[0_0_18px_rgba(14,165,233,0.12)] focus-within:border-brdr-cyan/70">
          <button
            type="button"
            disabled
            aria-label="Attachments not available yet"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-brdr-cyan/20 bg-brdr-panel/60 text-brdr-muted opacity-45 disabled:cursor-not-allowed"
          >
            +
          </button>
          <textarea
            id="chat-draft"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={1}
            maxLength={2000}
            placeholder="AI chat backend not available yet…"
            className="h-8 flex-1 resize-none bg-transparent py-1.5 text-xs text-brdr-text placeholder:text-brdr-muted/70 focus:outline-none"
          />
          <button
            type="submit"
            disabled
            aria-label="Send message (disabled until AI backend is implemented)"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-brdr-cyan/40 bg-brdr-cyan/15 text-brdr-cyan opacity-45 disabled:cursor-not-allowed"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
              <path
                d="m4 12 16-7-4 14-4.5-5L4 12Z"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
        <p className="mt-1.5 text-center font-mono text-[9px] uppercase tracking-[0.14em] text-brdr-muted/80">
          Send is disabled until a real AI conversation endpoint is implemented
        </p>
      </form>
    </section>
  );
}
