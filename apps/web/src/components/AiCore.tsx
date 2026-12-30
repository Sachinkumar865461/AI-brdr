import { CORE_STATUS_PRESENTATION } from '@ai-brdr/ui';
import type { ServerStatusState } from '../lib/server-status';

export interface AiCoreProps {
  readonly state: ServerStatusState;
}

export function AiCore({ state }: AiCoreProps): React.JSX.Element {
  const presentation = CORE_STATUS_PRESENTATION[state.status];
  const hasHealth = 'health' in state;
  const readout = hasHealth
    ? `v${state.health.version} · uptime ${state.health.uptimeSeconds}s`
    : 'reason' in state
      ? state.reason
      : state.baseUrl;

  return (
    <section
      aria-labelledby="ai-core-title"
      className={`brdr-glass relative flex h-full min-h-[380px] flex-col items-center justify-between overflow-hidden rounded-2xl p-5 ${presentation.animationClass}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-75"
        style={{
          background: `radial-gradient(circle at 50% 42%, ${presentation.color}2b 0%, rgba(139,92,246,0.12) 38%, transparent 70%)`,
        }}
      />
      <div aria-hidden="true" className="brdr-grid-bg pointer-events-none absolute inset-0 opacity-50" />
      <div
        aria-hidden="true"
        className="brdr-holo-beam pointer-events-none absolute inset-x-0 bottom-0 h-56"
      />

      <div className="relative z-10 flex w-full items-center justify-between">
        <p
          id="ai-core-title"
          className="font-mono text-[10px] uppercase tracking-[0.3em] text-brdr-cyan/90"
        >
          AI Brother Core
        </p>
        <span
          className="rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.18em]"
          style={{
            color: presentation.color,
            borderColor: `${presentation.color}55`,
            backgroundColor: `${presentation.color}14`,
          }}
        >
          {presentation.label}
        </span>
      </div>

      <div
        role="status"
        aria-live="polite"
        aria-label={`AI Core status: ${presentation.label}`}
        className="relative z-10 my-4 flex flex-1 flex-col items-center justify-center"
      >
        <div className="relative flex h-56 w-56 items-center justify-center sm:h-64 sm:w-64">
          <div
            aria-hidden="true"
            className="core-glow absolute h-32 w-32 rounded-full blur-2xl"
            style={{ backgroundColor: `${presentation.color}52` }}
          />
          <div
            aria-hidden="true"
            className="absolute h-44 w-44 rounded-full border border-purple-400/20"
            style={{ boxShadow: '0 0 36px rgba(168, 85, 247, 0.16)' }}
          />
          <svg
            aria-hidden="true"
            viewBox="0 0 240 240"
            className="core-ring-cw absolute inset-0 h-full w-full"
            fill="none"
          >
            <circle
              cx="120"
              cy="120"
              r="108"
              stroke={presentation.color}
              strokeOpacity="0.34"
              strokeWidth="1.2"
              strokeDasharray="6 10"
            />
            <circle
              cx="120"
              cy="120"
              r="88"
              stroke={presentation.color}
              strokeOpacity="0.72"
              strokeWidth="1.8"
              strokeDasharray="72 28 18 28"
            />
          </svg>
          <svg
            aria-hidden="true"
            viewBox="0 0 240 240"
            className="core-ring-ccw absolute inset-0 h-full w-full"
            fill="none"
          >
            <circle
              cx="120"
              cy="120"
              r="70"
              stroke="#a855f7"
              strokeOpacity="0.52"
              strokeWidth="1.2"
              strokeDasharray="24 12 6 12"
            />
            <circle
              cx="120"
              cy="120"
              r="52"
              stroke={presentation.color}
              strokeOpacity="0.32"
              strokeWidth="1"
            />
          </svg>
          <div
            aria-hidden="true"
            className="relative flex h-28 w-28 items-center justify-center rounded-full border backdrop-blur-md"
            style={{
              borderColor: `${presentation.color}b3`,
              background: `radial-gradient(circle, ${presentation.color}2e 0%, rgba(5,12,30,0.92) 72%)`,
              boxShadow: `0 0 42px ${presentation.color}55, inset 0 0 28px ${presentation.color}33`,
            }}
          >
            <svg viewBox="0 0 48 48" className="h-12 w-12" fill="none" aria-hidden="true">
              <path
                d="M24 5 40 14.5v19L24 43 8 33.5v-19L24 5Z"
                stroke={presentation.color}
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <path
                d="M24 13 33 18.2v10.6L24 34l-9-5.2V18.2L24 13Z"
                stroke="#c084fc"
                strokeOpacity="0.65"
                strokeWidth="1"
                strokeLinejoin="round"
              />
              <circle cx="24" cy="23.5" r="5" fill={presentation.color} fillOpacity="0.92" />
            </svg>
          </div>
        </div>

        {/* Glowing holographic pedestal matching the reference image */}
        <div aria-hidden="true" className="relative -mt-3 flex h-16 w-60 items-center justify-center">
          <div
            className="brdr-pedestal-ring absolute h-12 w-56 opacity-90"
            style={{
              borderColor: `${presentation.color}99`,
              boxShadow: `0 0 28px ${presentation.color}66, inset 0 0 18px ${presentation.color}33`,
            }}
          />
          <div
            className="brdr-pedestal-ring absolute h-8 w-40 opacity-85"
            style={{
              borderColor: `${presentation.color}cc`,
              boxShadow: `0 0 22px ${presentation.color}88, inset 0 0 14px ${presentation.color}44`,
            }}
          />
          <div
            className="h-3 w-24 rounded-full blur-sm"
            style={{ backgroundColor: `${presentation.color}aa` }}
          />
        </div>
      </div>

      <div className="relative z-10 w-full rounded-xl border border-brdr-cyan/20 bg-brdr-bg/55 px-3 py-2.5 text-center backdrop-blur-sm">
        <p
          className={`font-mono text-sm font-semibold uppercase tracking-[0.28em] ${presentation.accentClass}`}
          style={{ color: presentation.color }}
        >
          {presentation.label}
        </p>
        <p className="mt-1 text-[11px] text-brdr-muted">{presentation.detail}</p>
        <p
          className="mt-1 truncate font-mono text-[10px] text-brdr-muted/85"
          title={readout}
        >
          {readout}
        </p>
      </div>
    </section>
  );
}
