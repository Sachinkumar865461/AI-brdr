import { CORE_STATUS_PRESENTATION } from '@ai-brdr/ui';
import type { ServerStatusState } from '../lib/server-status';

export interface StatusPanelProps {
  readonly state: ServerStatusState;
  readonly onRecheck?: (() => void) | undefined;
  readonly isRechecking?: boolean | undefined;
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  parts.push(`${secs}s`);
  return parts.join(' ');
}

function formatCheckedAt(iso: string): string {
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? iso : parsed.toLocaleTimeString();
}

export function StatusPanel({ state, onRecheck, isRechecking = false }: StatusPanelProps): React.JSX.Element {
  const presentation = CORE_STATUS_PRESENTATION[state.status];
  const hasHealth = 'health' in state;
  const message = 'reason' in state ? state.reason : presentation.detail;

  const rows: ReadonlyArray<{ readonly label: string; readonly value: string }> = [
    { label: 'Base URL', value: state.baseUrl },
    { label: 'Service', value: hasHealth ? state.health.service : '—' },
    { label: 'Version', value: hasHealth ? state.health.version : '—' },
    { label: 'Uptime', value: hasHealth ? formatUptime(state.health.uptimeSeconds) : '—' },
    { label: 'Database', value: hasHealth ? state.readiness.database : '—' },
    { label: 'Last check', value: formatCheckedAt(state.checkedAt) },
  ];

  return (
    <section
      aria-labelledby="status-panel-title"
      className="rounded-xl border border-brdr-cyan/15 bg-brdr-bg/45 p-4"
    >
      <div className="flex items-center justify-between gap-3 border-b border-brdr-cyan/15 pb-2.5">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-brdr-muted">Telemetry</p>
          <h2 id="status-panel-title" className="text-sm font-semibold tracking-wide text-brdr-text">
            Local Server
          </h2>
        </div>
        <button
          type="button"
          onClick={onRecheck}
          disabled={isRechecking || !onRecheck}
          className="rounded-lg border border-brdr-cyan/35 bg-brdr-cyan/10 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-brdr-cyan transition hover:bg-brdr-cyan/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brdr-cyan disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isRechecking ? 'Checking…' : 'Recheck'}
        </button>
      </div>

      <div
        aria-live="polite"
        className="mt-3 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.2em]"
        style={{ color: presentation.color }}
      >
        <span
          className="h-2 w-2 rounded-full"
          style={{
            backgroundColor: presentation.color,
            boxShadow: `0 0 10px ${presentation.color}`,
          }}
        />
        {presentation.label}
      </div>
      <p className="mt-1 text-xs leading-relaxed text-brdr-muted">{message}</p>

      <dl className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((row) => (
          <div key={row.label} className="rounded-lg border border-brdr-cyan/15 bg-brdr-panel/60 px-3 py-2">
            <dt className="font-mono text-[9px] uppercase tracking-[0.18em] text-brdr-muted">{row.label}</dt>
            <dd className="mt-0.5 truncate font-mono text-xs text-brdr-text" title={row.value}>
              {row.value}
            </dd>
          </div>
        ))}
      </dl>

      <p className="mt-3 border-t border-brdr-cyan/10 pt-2.5 font-mono text-[10px] leading-relaxed text-brdr-muted">
        Live data from GET /api/health and GET /api/health/ready · No simulated metrics
      </p>
    </section>
  );
}
