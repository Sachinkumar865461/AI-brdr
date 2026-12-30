/**
 * Shared visual design tokens used by the web and (later) desktop dashboards.
 * Status names describe real backend connection states only.
 */

export const BRDR_COLORS = {
  background: '#050b14',
  panel: '#081322',
  cyan: '#22d3ee',
  amber: '#f59e0b',
  rose: '#fb7185',
  text: '#e2f3f8',
  muted: '#8aa7b8',
} as const;

export type BrdrColor = (typeof BRDR_COLORS)[keyof typeof BRDR_COLORS];

export type CoreStatus = 'checking' | 'connected' | 'degraded' | 'offline';

export interface CoreStatusPresentation {
  readonly label: string;
  readonly detail: string;
  readonly color: BrdrColor;
  readonly accentClass: string;
  readonly animationClass: string;
}

export const CORE_STATUS_PRESENTATION: Readonly<Record<CoreStatus, CoreStatusPresentation>> = {
  checking: {
    label: 'CONNECTING',
    detail: 'Checking local server…',
    color: BRDR_COLORS.muted,
    accentClass: 'text-slate-300',
    animationClass: 'core-checking',
  },
  connected: {
    label: 'ONLINE',
    detail: 'API reachable · database ready',
    color: BRDR_COLORS.cyan,
    accentClass: 'text-cyan-300',
    animationClass: 'core-online',
  },
  degraded: {
    label: 'DEGRADED',
    detail: 'API reachable · database error',
    color: BRDR_COLORS.amber,
    accentClass: 'text-amber-300',
    animationClass: 'core-degraded',
  },
  offline: {
    label: 'OFFLINE',
    detail: 'Local server unreachable',
    color: BRDR_COLORS.rose,
    accentClass: 'text-rose-300',
    animationClass: 'core-offline',
  },
};
