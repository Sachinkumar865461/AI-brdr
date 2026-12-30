import { CORE_STATUS_PRESENTATION } from '@ai-brdr/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AiCore } from './components/AiCore';
import { ChatPanel } from './components/ChatPanel';
import { IdentityPanel } from './components/IdentityPanel';
import { ProgressPanel } from './components/ProgressPanel';
import { StatusPanel } from './components/StatusPanel';
import { VoicePanel } from './components/VoicePanel';
import { VoiceStudioPanel } from './components/VoiceStudioPanel';
import { ASSISTANT_SPOKEN_NAME, getGreeting } from './lib/identity';
import { createCheckingStatus, getServerStatus, type ServerStatusState } from './lib/server-status';

const POLL_INTERVAL_MS = 15_000;

type BottomTab = 'identity' | 'studio' | 'status' | 'progress';
type NavId = 'home' | 'chat' | 'voice' | BottomTab;

interface FeatureCardItem {
  readonly id: NavId;
  readonly title: string;
  readonly subtitle: string;
  readonly accent: 'cyan' | 'purple';
  readonly keywords: string;
}

const FEATURE_CARDS: readonly FeatureCardItem[] = [
  {
    id: 'identity',
    title: 'Identity',
    subtitle: 'Greeting & Q&A',
    accent: 'cyan',
    keywords: 'identity greeting name creator hindi english',
  },
  {
    id: 'voice',
    title: 'Voice',
    subtitle: 'Live mic & TTS',
    accent: 'cyan',
    keywords: 'voice microphone stt tts speech recognition',
  },
  {
    id: 'studio',
    title: 'Voice Studio',
    subtitle: 'Select voice',
    accent: 'purple',
    keywords: 'studio browser openai voices audition approve',
  },
  {
    id: 'status',
    title: 'Server Status',
    subtitle: 'Live telemetry',
    accent: 'cyan',
    keywords: 'server status health database api telemetry',
  },
  {
    id: 'chat',
    title: 'Chat',
    subtitle: 'Layout ready',
    accent: 'cyan',
    keywords: 'chat conversation messages assistant',
  },
  {
    id: 'progress',
    title: 'Progress',
    subtitle: 'Build snapshot',
    accent: 'purple',
    keywords: 'progress modules snapshot complete pending',
  },
];

const NAV_ITEMS: readonly { readonly id: NavId; readonly label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'chat', label: 'Chat' },
  { id: 'voice', label: 'Voice' },
  { id: 'identity', label: 'Identity' },
  { id: 'studio', label: 'Studio' },
  { id: 'status', label: 'Status' },
  { id: 'progress', label: 'Progress' },
];

const BOTTOM_TABS: readonly { readonly id: BottomTab; readonly label: string }[] = [
  { id: 'identity', label: 'Identity' },
  { id: 'studio', label: 'Voice Studio' },
  { id: 'status', label: 'Status' },
  { id: 'progress', label: 'Progress' },
];

function NavIcon({ id }: { readonly id: NavId }): React.JSX.Element {
  switch (id) {
    case 'home':
      return (
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" aria-hidden="true">
          <path
            d="M3.5 10.5 12 3.5l8.5 7v9a1 1 0 0 1-1 1h-5v-6h-5v6h-5a1 1 0 0 1-1-1v-9Z"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'chat':
      return (
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" aria-hidden="true">
          <path
            d="M4 5.5h16v10.5H10l-4.5 3.5V16H4V5.5Z"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M8.5 10.5h7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
    case 'voice':
      return (
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" aria-hidden="true">
          <rect x="9" y="3.5" width="6" height="10.5" rx="3" stroke="currentColor" strokeWidth="1.7" />
          <path
            d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'identity':
      return (
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" aria-hidden="true">
          <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.7" />
          <path
            d="M5 19.5c.8-3.4 3.6-5.5 7-5.5s6.2 2.1 7 5.5"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'studio':
      return (
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" aria-hidden="true">
          <path
            d="M4 10v4m4-7v10m4-12v14m4-10v6m4-4v2"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'status':
      return (
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" aria-hidden="true">
          <path
            d="M12 3 19 6v6c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9V6l7-3Z"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path
            d="m9 12 2 2 4-4"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'progress':
      return (
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" aria-hidden="true">
          <path
            d="M6 4.5h9l3 3v12H6v-15Z"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path
            d="M9 11h6M9 14.5h4.5"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

export function App(): React.JSX.Element {
  const [status, setStatus] = useState<ServerStatusState>(() => createCheckingStatus());
  const [isRechecking, setIsRechecking] = useState(false);
  const [activeNav, setActiveNav] = useState<NavId>('home');
  const [activeTab, setActiveTab] = useState<BottomTab>('identity');
  const [featureQuery, setFeatureQuery] = useState('');
  // Computed once per session so the greeting never repeats after messages or polls.
  const [sessionGreeting] = useState(() => getGreeting());

  const chatSectionRef = useRef<HTMLDivElement | null>(null);
  const voiceDockRef = useRef<HTMLDivElement | null>(null);
  const bottomPanelRef = useRef<HTMLDivElement | null>(null);

  const refresh = useCallback(async () => {
    setIsRechecking(true);
    try {
      setStatus(await getServerStatus());
    } finally {
      setIsRechecking(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const navigate = useCallback((target: NavId) => {
    setActiveNav(target);
    if (target === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (target === 'chat') {
      chatSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    if (target === 'voice') {
      voiceDockRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    setActiveTab(target);
    bottomPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);

  const filteredCards = useMemo(() => {
    const q = featureQuery.trim().toLowerCase();
    if (!q) return FEATURE_CARDS;
    return FEATURE_CARDS.filter(
      (card) =>
        card.title.toLowerCase().includes(q) ||
        card.subtitle.toLowerCase().includes(q) ||
        card.keywords.includes(q),
    );
  }, [featureQuery]);

  const presentation = CORE_STATUS_PRESENTATION[status.status];

  return (
    <div className="relative min-h-dvh overflow-x-hidden bg-brdr-bg text-brdr-text">
      <div aria-hidden="true" className="brdr-grid-bg pointer-events-none fixed inset-0 opacity-45" />

      <div className="relative mx-auto flex min-h-dvh w-full max-w-[1440px] flex-col p-2.5 sm:p-3.5">
        <div className="brdr-shell flex flex-1 flex-col gap-3 rounded-2xl p-3 sm:p-4">
          {/* Top header bar */}
          <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brdr-cyan/25 bg-brdr-panel/80 px-4 py-2.5 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-brdr-cyan/60 bg-brdr-cyan/10 text-brdr-cyan shadow-[0_0_18px_rgba(34,211,238,0.38)]">
                <svg viewBox="0 0 40 40" className="h-5 w-5" fill="none" aria-hidden="true">
                  <path
                    d="M20 3 35 11.5v17L20 37 5 28.5v-17L20 3Z"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <circle cx="20" cy="20" r="4.5" fill="currentColor" fillOpacity="0.9" />
                </svg>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-base font-semibold tracking-[0.14em] text-brdr-text sm:text-lg">
                  {ASSISTANT_SPOKEN_NAME}
                </h1>
                <span
                  className="flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em]"
                  style={{
                    color: presentation.color,
                    borderColor: `${presentation.color}55`,
                    backgroundColor: `${presentation.color}14`,
                  }}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{
                      backgroundColor: presentation.color,
                      boxShadow: `0 0 10px ${presentation.color}`,
                    }}
                  />
                  {presentation.label}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {'health' in status ? (
                <span className="rounded-full border border-brdr-cyan/25 bg-brdr-bg/60 px-2.5 py-1 font-mono text-[10px] text-brdr-muted">
                  v{status.health.version}
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  void refresh();
                }}
                disabled={isRechecking}
                aria-label="Recheck local server status"
                title="Recheck local server status"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-brdr-cyan/30 bg-brdr-bg/60 text-brdr-cyan transition hover:border-brdr-cyan/70 hover:bg-brdr-cyan/10 disabled:opacity-50"
              >
                <svg
                  viewBox="0 0 24 24"
                  className={`h-4 w-4 ${isRechecking ? 'animate-spin' : ''}`}
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5M20 4v4.5h-4.5"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
          </header>

          {/* Main unified desktop layout: Sidebar + Left Avatar + Center/Right Workspace */}
          <div className="flex flex-1 flex-col gap-3 lg:flex-row">
            {/* Compact vertical sidebar */}
            <nav
              aria-label="Primary navigation"
              className="brdr-glass flex shrink-0 flex-row gap-1.5 overflow-x-auto rounded-2xl p-2 lg:w-[78px] lg:flex-col lg:items-center lg:gap-2 lg:overflow-visible lg:py-3"
            >
              {NAV_ITEMS.map((item) => {
                const isActive = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    onClick={() => navigate(item.id)}
                    className={`flex min-w-[58px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-[10px] font-medium transition lg:w-full ${
                      isActive
                        ? 'border border-brdr-cyan/70 bg-gradient-to-b from-sky-500/40 to-cyan-500/20 text-white shadow-[0_0_18px_rgba(34,211,238,0.38)]'
                        : 'border border-transparent text-brdr-muted hover:border-brdr-cyan/25 hover:bg-brdr-cyan/10 hover:text-brdr-text'
                    }`}
                  >
                    <NavIcon id={item.id} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Content columns */}
            <main className="grid flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
              {/* Left large AI Brother avatar / pedestal column */}
              <div className="lg:col-span-4 xl:col-span-3">
                <AiCore state={status} />
              </div>

              {/* Center & Right area */}
              <div className="flex flex-col gap-3 lg:col-span-8 xl:col-span-9">
                {/* Upper row: Center Chat + Right 2x3 Feature Cards */}
                <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
                  <div ref={chatSectionRef} className="xl:col-span-7">
                    <ChatPanel
                      onQuickSelect={(target) => {
                        navigate(target);
                      }}
                    />
                  </div>

                  {/* Right top: Search + 2x3 glowing feature cards */}
                  <section
                    aria-label="Features and quick actions"
                    className="brdr-glass flex flex-col gap-3 rounded-2xl p-3.5 xl:col-span-5"
                  >
                    <div className="relative">
                      <svg
                        viewBox="0 0 24 24"
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brdr-cyan/80"
                        fill="none"
                        aria-hidden="true"
                      >
                        <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8" />
                        <path
                          d="m16 16 4 4"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                      </svg>
                      <label htmlFor="feature-search" className="sr-only">
                        Search existing features
                      </label>
                      <input
                        id="feature-search"
                        type="search"
                        value={featureQuery}
                        onChange={(event) => setFeatureQuery(event.target.value)}
                        placeholder="Search features…"
                        className="w-full rounded-full border border-brdr-cyan/40 bg-brdr-bg/80 py-2 pl-9 pr-3 text-xs text-brdr-text shadow-[0_0_16px_rgba(14,165,233,0.14)] placeholder:text-brdr-muted/75 focus:border-brdr-cyan focus:outline-none"
                      />
                    </div>

                    <div className="grid flex-1 grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-3">
                      {filteredCards.map((card) => {
                        const isPurple = card.accent === 'purple';
                        const isSelected = activeNav === card.id || activeTab === card.id;
                        return (
                          <button
                            key={card.id}
                            type="button"
                            onClick={() => navigate(card.id)}
                            className={`flex flex-col items-center justify-center gap-2 rounded-xl px-2 py-3 text-center ${
                              isPurple ? 'brdr-neon-card-purple' : 'brdr-neon-card'
                            } ${isSelected ? 'ring-1 ring-brdr-cyan/70' : ''}`}
                          >
                            <div
                              className={`relative flex h-11 w-11 items-center justify-center rounded-full border ${
                                isPurple
                                  ? 'border-purple-400/55 bg-purple-500/15 text-purple-200 shadow-[0_0_18px_rgba(168,85,247,0.38)]'
                                  : 'border-brdr-cyan/55 bg-brdr-cyan/15 text-brdr-cyan shadow-[0_0_18px_rgba(34,211,238,0.36)]'
                              }`}
                            >
                              <NavIcon id={card.id} />
                            </div>
                            <div>
                              <p className="text-[11px] font-semibold leading-tight text-brdr-text">
                                {card.title}
                              </p>
                              <p className="mt-0.5 text-[9px] leading-tight text-brdr-muted">
                                {card.subtitle}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                      {filteredCards.length === 0 ? (
                        <p className="col-span-full py-6 text-center font-mono text-[10px] text-brdr-muted">
                          No matching modules
                        </p>
                      ) : null}
                    </div>
                  </section>
                </div>

                {/* Spacious bottom panel housing Identity, Voice Studio, Server Status, and Progress */}
                <section
                  ref={bottomPanelRef}
                  aria-label="Assistant modules workspace"
                  className="brdr-glass relative overflow-hidden rounded-2xl p-3"
                >
                  <div className="flex flex-col gap-3 md:flex-row">
                    {/* Slim tab rail */}
                    <div
                      role="tablist"
                      aria-label="Module sections"
                      className="flex shrink-0 flex-row gap-1.5 overflow-x-auto md:w-[132px] md:flex-col md:overflow-visible md:border-r md:border-brdr-cyan/15 md:pr-2.5"
                    >
                      {BOTTOM_TABS.map((tab) => {
                        const selected = activeTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            role="tab"
                            type="button"
                            aria-selected={selected}
                            onClick={() => {
                              setActiveTab(tab.id);
                              setActiveNav(tab.id);
                            }}
                            className={`flex shrink-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left font-mono text-[10px] uppercase tracking-[0.12em] transition ${
                              selected
                                ? 'border-brdr-cyan/60 bg-brdr-cyan/15 text-brdr-cyan shadow-[0_0_14px_rgba(34,211,238,0.24)]'
                                : 'border-transparent text-brdr-muted hover:border-brdr-cyan/25 hover:bg-brdr-cyan/10 hover:text-brdr-text'
                            }`}
                          >
                            <NavIcon id={tab.id} />
                            <span>{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Active existing module panel */}
                    <div className="min-w-0 flex-1">
                      {activeTab === 'identity' ? <IdentityPanel greeting={sessionGreeting} /> : null}
                      {activeTab === 'studio' ? <VoiceStudioPanel /> : null}
                      {activeTab === 'status' ? (
                        <StatusPanel
                          state={status}
                          onRecheck={() => {
                            void refresh();
                          }}
                          isRechecking={isRechecking}
                        />
                      ) : null}
                      {activeTab === 'progress' ? <ProgressPanel /> : null}
                    </div>
                  </div>
                </section>
              </div>
            </main>
          </div>

          {/* Persistent bottom voice dock bar */}
          <div ref={voiceDockRef}>
            <VoicePanel greeting={sessionGreeting} />
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-2 px-1 font-mono text-[9px] uppercase tracking-[0.18em] text-brdr-muted/80">
            <span>Local-first · Real backend telemetry · No simulated AI or progress</span>
            <span>AI-brdr Desktop UI</span>
          </footer>
        </div>
      </div>
    </div>
  );
}
