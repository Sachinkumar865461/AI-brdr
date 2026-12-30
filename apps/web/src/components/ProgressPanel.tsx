import {
  getModuleCounts,
  MODULE_SNAPSHOT,
  type ModuleEntry,
  type ModuleStatus,
} from '../data/progress-snapshot';

export interface ProgressPanelProps {
  readonly entries?: readonly ModuleEntry[] | undefined;
}

const STATUS_STYLE: Readonly<Record<ModuleStatus, { readonly label: string; readonly dot: string; readonly text: string }>> = {
  complete: { label: 'COMPLETE', dot: 'bg-emerald-400', text: 'text-emerald-300' },
  'in-progress': { label: 'IN PROGRESS', dot: 'bg-brdr-amber', text: 'text-brdr-amber' },
  pending: { label: 'PENDING', dot: 'bg-slate-600', text: 'text-brdr-muted' },
};

const GROUPS: readonly { readonly status: ModuleStatus; readonly heading: string }[] = [
  { status: 'complete', heading: 'Verified complete' },
  { status: 'in-progress', heading: 'In progress' },
  { status: 'pending', heading: 'Pending' },
];

export function ProgressPanel({ entries = MODULE_SNAPSHOT }: ProgressPanelProps): React.JSX.Element {
  const counts = getModuleCounts(entries);

  return (
    <section
      aria-labelledby="progress-panel-title"
      className="rounded-xl border border-brdr-cyan/15 bg-brdr-bg/45 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brdr-cyan/15 pb-2.5">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-brdr-muted">Build status</p>
          <h2 id="progress-panel-title" className="text-sm font-semibold tracking-wide text-brdr-text">
            Module Progress
          </h2>
        </div>
        <p className="rounded-full border border-brdr-cyan/25 bg-brdr-cyan/10 px-2.5 py-1 font-mono text-[10px] text-brdr-cyan">
          {counts.complete} complete · {counts.inProgress} in progress · {counts.pending} pending
        </p>
      </div>

      <div className="brdr-scroll mt-3 max-h-[280px] space-y-4 overflow-y-auto pr-1">
        {GROUPS.map((group) => {
          const items = entries.filter((entry) => entry.status === group.status);
          if (items.length === 0) return null;
          const style = STATUS_STYLE[group.status];

          return (
            <div key={group.status}>
              <h3 className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.22em] text-brdr-muted">
                <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                {group.heading} ({items.length})
              </h3>
              <ul className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-2">
                {items.map((entry) => (
                  <li
                    key={entry.id}
                    className="rounded-lg border border-brdr-cyan/15 bg-brdr-panel/55 px-3 py-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-brdr-text">{entry.label}</span>
                      <span className={`font-mono text-[9px] tracking-[0.14em] ${style.text}`}>
                        {style.label}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-brdr-muted">{entry.detail}</p>
                    {entry.evidence.length > 0 ? (
                      <p className="mt-1 font-mono text-[9px] leading-relaxed text-brdr-muted/80">
                        {entry.evidence.join(' · ')}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      <p className="mt-3 border-t border-brdr-cyan/10 pt-2 font-mono text-[10px] leading-relaxed text-brdr-muted">
        Evidence-based snapshot of files on disk · No invented percentages or simulated features
      </p>
    </section>
  );
}
