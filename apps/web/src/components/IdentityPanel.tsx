import { useState } from 'react';
import { ASSISTANT_SPOKEN_NAME, getIdentityResponse, IDENTITY_PROMPTS } from '../lib/identity';

export interface IdentityPanelProps {
  /** Greeting computed once when the user session starts. */
  readonly greeting: string;
}

interface IdentityAnswer {
  readonly question: string;
  readonly response: string;
}

export function IdentityPanel({ greeting }: IdentityPanelProps): React.JSX.Element {
  const [answer, setAnswer] = useState<IdentityAnswer | null>(null);

  function ask(question: string): void {
    const response = getIdentityResponse(question);
    if (response !== null) {
      setAnswer({ question, response });
    }
  }

  return (
    <section
      aria-labelledby="identity-panel-title"
      className="rounded-xl border border-brdr-cyan/15 bg-brdr-bg/45 p-4"
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col justify-between border-b border-brdr-cyan/15 pb-3 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-brdr-muted">
              Identity &amp; greeting
            </p>
            <h2 id="identity-panel-title" className="mt-1 text-sm font-semibold tracking-wide text-brdr-text">
              {ASSISTANT_SPOKEN_NAME}
            </h2>
            <p className="mt-2.5 text-base font-medium text-brdr-cyan drop-shadow-[0_0_12px_rgba(34,211,238,0.3)]" data-testid="session-greeting">
              {greeting}
            </p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-brdr-muted">
              Greeted once at session start using Asia/Kolkata local time.
            </p>
          </div>

          <div aria-live="polite" className="mt-3 min-h-[68px]">
            {answer ? (
              <div className="rounded-xl border border-brdr-cyan/30 bg-brdr-panel/75 px-3 py-2 shadow-[0_0_16px_rgba(34,211,238,0.12)]">
                <p className="font-mono text-[10px] text-brdr-muted">Q: {answer.question}</p>
                <p className="mt-1 text-xs leading-relaxed text-brdr-text" data-testid="identity-response">
                  {answer.response}
                </p>
              </div>
            ) : (
              <p className="font-mono text-[10px] text-brdr-muted/80">
                Fixed identity responses · no AI inference or simulated conversation
              </p>
            )}
          </div>
        </div>

        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-brdr-muted">
            Ask about identity (English / हिंदी)
          </p>
          <div className="mt-2.5 space-y-2">
            {IDENTITY_PROMPTS.map((prompt) => (
              <div
                key={prompt.topic}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brdr-cyan/15 bg-brdr-panel/55 px-3 py-2 transition hover:border-brdr-cyan/40"
              >
                <div>
                  <p className="text-xs text-brdr-text">{prompt.english}</p>
                  <p className="text-[11px] text-brdr-muted">{prompt.hindi}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      ask(prompt.english);
                    }}
                    className="rounded-md border border-brdr-cyan/35 bg-brdr-cyan/10 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-brdr-cyan transition hover:bg-brdr-cyan/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brdr-cyan"
                  >
                    Ask
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      ask(prompt.hindi);
                    }}
                    className="rounded-md border border-purple-400/30 bg-purple-500/10 px-2 py-1 font-mono text-[10px] text-purple-200 transition hover:bg-purple-500/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-400"
                  >
                    पूछें
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
