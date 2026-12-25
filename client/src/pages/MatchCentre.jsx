import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  CalendarDays,
  MapPin,
  MessageSquare,
  Radio,
  RefreshCw,
  Search,
  Target,
  Trophy,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth.jsx';
import { useWicketAlerts } from '../hooks/useWicketAlerts.jsx';
import { EDITORIAL_ARTICLES, TEAM_NAMES } from '../data/cricketContent.js';
import { Scoreboard } from '../components/Scoreboard.jsx';
import { SummaryCard } from '../components/SummaryCard.jsx';
import { BallFeed } from '../components/BallFeed.jsx';
import { PredictionsPanel } from '../components/PredictionsPanel.jsx';
import { Leaderboard } from '../components/Leaderboard.jsx';
import { ChatPanel } from '../components/ChatPanel.jsx';
import { AskMatch } from '../components/AskMatch.jsx';
import { MatchCarousel } from '../components/MatchCarousel.jsx';
import { StoriesCarousel } from '../components/StoriesCarousel.jsx';
import { EventsPanel } from '../components/EventsPanel.jsx';
import { ArticleModal } from '../components/ArticleModal.jsx';
import { CountryFlag } from '../components/CountryFlag.jsx';
import { LiveMomentsGallery } from '../components/LiveMomentsGallery.jsx';
import { LiveActivityFeed } from '../components/LiveActivityFeed.jsx';
import { GeminiLivePulse } from '../components/GeminiLivePulse.jsx';
import { AppHeader } from '../components/AppHeader.jsx';

const MOBILE_TABS = [
  { id: 'feed', label: 'Feed', icon: Radio },
  { id: 'predict', label: 'Predict', icon: Target },
  { id: 'rank', label: 'Rank', icon: Trophy },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask', icon: Search },
];

const DESKTOP_TABS = [
  { id: 'predict', label: 'Predict' },
  { id: 'rank', label: 'Rank' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' },
  { id: 'events', label: 'Events' },
];

export function MatchCentre({
  matches = [],
  activeMatchId = 'demo',
  activeMatch = null,
  onSelectMatch,
  matchesLoading = false,
  matchesError = '',
  onReloadMatches,
  socketState,
  leaderboardLoading = false,
  leaderboardError = '',
  onRefreshLeaderboard,
  onNavigate,
  onOpenAuth,
  onNavigateLogin,
}) {
  const { user, token, isAuthenticated } = useAuth();

  const [mobileTab, setMobileTab] = useState('feed');
  const [desktopTab, setDesktopTab] = useState('predict');

  const [activeArticle, setActiveArticle] = useState(null);
  const [activeFixture, setActiveFixture] = useState(null);

  const desktopTabRefs = useRef({});
  const mobileTabRefs = useRef({});

  useEffect(() => {
    if (!activeFixture) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') setActiveFixture(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeFixture]);

  const {
    status: connectionStatus,
    balls,
    scoreboard,
    chatMessages,
    leaderboard,
    liveUpdates,
    summaries = [],
    summariesLoading = false,
    geminiConfigured,
    geminiModel,
    lastError: socketError,
    isLoadingHistory,
    replayedCount,
    isUsingCachedSnapshot = false,
    cachedUpdatedAt = '',
    appendChatMessage,
    prependLiveUpdate,
    setLiveUpdates,
    setGeminiConfigured,
    retryNow,
  } = socketState;

  const wicketAlerts = useWicketAlerts(activeMatchId, balls, isLoadingHistory);

  function formatCachedTime(iso) {
    if (!iso) return '';
    try {
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return '';
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  function handleTabKeyDown(event, tabs, currentIndex, onSelect, refMap) {
    let nextIndex = -1;
    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = tabs.length - 1;
    }
    if (nextIndex !== -1) {
      event.preventDefault();
      const targetTab = tabs[nextIndex];
      onSelect(targetTab.id);
      refMap.current[targetTab.id]?.focus();
    }
  }

  function scrollToSection(id) {
    setMobileTab('feed');
    setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <AppHeader
        activeView="match"
        onNavigate={onNavigate}
        onNavigateLogin={onNavigateLogin}
        mobileSubHeader={
          <div className="lg:hidden">
            <Scoreboard
              compact
              matches={matches}
              activeMatchId={activeMatchId}
              onSelectMatch={onSelectMatch}
              scoreboard={scoreboard}
              balls={balls}
              connectionStatus={connectionStatus}
              loading={matchesLoading && !scoreboard}
            />
          </div>
        }
      />

      {/* Instant reconnect / offline cached scorecard banner */}
      {connectionStatus === 'reconnecting' || connectionStatus === 'offline' || isUsingCachedSnapshot ? (
        <div
          role="status"
          aria-live="polite"
          className={`border-b px-4 py-2 text-xs font-medium ${
            connectionStatus === 'offline' || isUsingCachedSnapshot
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 min-w-0">
              {connectionStatus === 'offline' || isUsingCachedSnapshot ? (
                <WifiOff className="h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-amber-800" aria-hidden="true" />
              )}
              <span className="truncate">
                {connectionStatus === 'offline' || isUsingCachedSnapshot
                  ? `OFFLINE — Showing saved scorecard${
                      cachedUpdatedAt ? ` (cached ${formatCachedTime(cachedUpdatedAt)})` : ''
                    }`
                  : 'Connection lost. Reconnecting and catching up on missed balls...'}
              </span>
            </span>
            <button
              type="button"
              onClick={retryNow}
              className="shrink-0 rounded-md border border-current/25 px-2.5 py-1 text-xs font-semibold hover:bg-black/5 whitespace-nowrap"
            >
              Retry
            </button>
          </div>
        </div>
      ) : null}

      {/* Hero Featured Match Carousel with Country Flags (shown on Feed / Desktop) */}
      <div className={mobileTab === 'feed' ? 'block' : 'hidden lg:block'}>
        <MatchCarousel
          liveMatches={matches}
          activeMatchId={activeMatchId}
          scoreboard={scoreboard}
          connectionStatus={connectionStatus}
          onSelectLiveMatch={(id) => {
            onSelectMatch?.(id);
            scrollToSection('live-match');
          }}
          onSelectFixture={(fx) => setActiveFixture(fx)}
        />
      </div>

      {/* Match fetch error banner */}
      {matchesError ? (
        <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6">
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <span>{matchesError}</span>
            <button
              type="button"
              onClick={onReloadMatches}
              className="min-h-[36px] rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100"
            >
              Retry
            </button>
          </div>
        </div>
      ) : null}

      {/* Main Broadcast Command Centre + Stories + Events */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:py-6 pb-24 lg:pb-12 space-y-8 animate-page-in">
        <section
          id="live-match"
          aria-label="Live match workspace"
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start scroll-mt-20"
        >
          {/* LEFT COLUMN (60% on lg+): Scoreboard Hero + Admin Controls + Ball-by-Ball Feed */}
          <div
            className={`lg:col-span-7 space-y-4 min-w-0 ${
              mobileTab !== 'feed' ? 'hidden lg:block' : 'block'
            }`}
          >
            <Scoreboard
              matches={matches}
              activeMatchId={activeMatchId}
              onSelectMatch={onSelectMatch}
              scoreboard={scoreboard}
              balls={balls}
              connectionStatus={connectionStatus}
              onRetry={retryNow}
              loading={matchesLoading && !scoreboard}
            />

            {/* Low-risk toggle row: Wicket Alerts (replay-safe) */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2">
              <span className="text-xs font-medium text-slate-600 truncate">
                Live wicket alerts
                {wicketAlerts.enabled ? (
                  <span className="ml-1.5 text-emerald-800 font-semibold">· On</span>
                ) : (
                  <span className="ml-1.5 text-slate-400">· Off</span>
                )}
              </span>
              <button
                type="button"
                aria-pressed={wicketAlerts.enabled}
                onClick={() => void wicketAlerts.toggleAlerts()}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  wicketAlerts.enabled
                    ? 'border-red-200 bg-red-50 text-red-800 hover:bg-red-100'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {wicketAlerts.enabled ? (
                  <>
                    <Bell className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Alerts On</span>
                  </>
                ) : (
                  <>
                    <BellOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Alerts Off</span>
                  </>
                )}
              </button>
            </div>

            {/* G2: AI Innings Summary Card */}
            <SummaryCard
              summaries={summaries}
              loading={summariesLoading}
              currentInnings={scoreboard?.innings ?? activeMatch?.currentInnings ?? 1}
            />

            <BallFeed
              balls={balls}
              loading={isLoadingHistory && balls.length === 0}
              error={socketError}
              onRetry={retryNow}
              replayedCount={replayedCount}
            />
          </div>

          {/* RIGHT COLUMN (40% on lg+): Tabbed Interactive Sidebar / Mobile Panel */}
          <div
            className={`lg:col-span-5 lg:sticky lg:top-20 min-w-0 ${
              mobileTab === 'feed' ? 'hidden lg:block' : 'block'
            }`}
          >
            <section
              aria-label="Match interaction panels"
              className="rounded-2xl border border-slate-200 bg-white overflow-hidden"
            >
              {/* Desktop tablist */}
              <div
                role="tablist"
                aria-label="Sidebar panels"
                className="hidden lg:grid grid-cols-5 border-b border-slate-200 bg-slate-50 p-1.5 gap-1"
              >
                {DESKTOP_TABS.map((tab, index) => {
                  const selected = desktopTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      ref={(el) => {
                        desktopTabRefs.current[tab.id] = el;
                      }}
                      type="button"
                      role="tab"
                      id={`desktop-tab-${tab.id}`}
                      aria-selected={selected}
                      aria-controls={`panel-${tab.id}`}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => setDesktopTab(tab.id)}
                      onKeyDown={(e) =>
                        handleTabKeyDown(e, DESKTOP_TABS, index, setDesktopTab, desktopTabRefs)
                      }
                      className={`min-h-[40px] rounded-lg px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-white text-emerald-900 border border-slate-200'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
                      }`}
                    >
                      {tab.label}
                      {tab.id === 'chat' && chatMessages.length > 0 ? (
                        <span className="ml-1 font-mono-num text-[11px] text-slate-400">
                          {chatMessages.length}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* Tab panels (kept mounted so unsent drafts, cooldown timers, and chat history persist) */}
              <div className="p-4 sm:p-5">
                <div
                  id="panel-predict"
                  role="tabpanel"
                  aria-labelledby="desktop-tab-predict"
                  className={
                    mobileTab === 'predict'
                      ? 'block'
                      : desktopTab === 'predict'
                        ? 'hidden lg:block'
                        : 'hidden'
                  }
                >
                  <PredictionsPanel
                    matchId={activeMatchId}
                    scoreboard={scoreboard}
                    balls={balls}
                    oversLimit={activeMatch?.oversLimit ?? 20}
                    user={user}
                    token={token}
                    isAuthenticated={isAuthenticated}
                    onRequireAuth={() => onOpenAuth?.('login')}
                  />
                </div>

                <div
                  id="panel-rank"
                  role="tabpanel"
                  aria-labelledby="desktop-tab-rank"
                  className={
                    mobileTab === 'rank'
                      ? 'block'
                      : desktopTab === 'rank'
                        ? 'hidden lg:block'
                        : 'hidden'
                  }
                >
                  <Leaderboard
                    entries={leaderboard}
                    currentUserId={user?.id}
                    loading={leaderboardLoading}
                    error={leaderboardError}
                    onRefresh={onRefreshLeaderboard}
                  />
                </div>

                <div
                  id="panel-chat"
                  role="tabpanel"
                  aria-labelledby="desktop-tab-chat"
                  className={
                    mobileTab === 'chat'
                      ? 'block'
                      : desktopTab === 'chat'
                        ? 'hidden lg:block'
                        : 'hidden'
                  }
                >
                  <ChatPanel
                    matchId={activeMatchId}
                    messages={chatMessages}
                    onMessageSent={appendChatMessage}
                    user={user}
                    token={token}
                    isAuthenticated={isAuthenticated}
                    onRequireAuth={() => onOpenAuth?.('login')}
                  />
                </div>

                <div
                  id="panel-ask"
                  role="tabpanel"
                  aria-labelledby="desktop-tab-ask"
                  className={
                    mobileTab === 'ask'
                      ? 'block'
                      : desktopTab === 'ask'
                        ? 'hidden lg:block'
                        : 'hidden'
                  }
                >
                  <AskMatch matchId={activeMatchId} token={token} />
                </div>

                <div
                  id="panel-events"
                  role="tabpanel"
                  aria-labelledby="desktop-tab-events"
                  className={desktopTab === 'events' ? 'hidden lg:block' : 'hidden'}
                >
                  <EventsPanel balls={balls} compact />
                </div>
              </div>
            </section>
          </div>
        </section>

        {/* Live & Recent Action Photos Gallery with Lightbox */}
        <div
          id="live-photos"
          className={`scroll-mt-20 ${mobileTab === 'feed' ? 'block' : 'hidden lg:block'}`}
        >
          <LiveMomentsGallery
            balls={balls}
            scoreboard={scoreboard}
            teamA={activeMatch?.teamA || 'IND'}
            teamB={activeMatch?.teamB || 'AUS'}
          />
        </div>

        {/* Gemini-Powered Live Match Pulse (recent & live updates) */}
        <div className={mobileTab === 'feed' ? 'block' : 'hidden lg:block'}>
          <GeminiLivePulse
            matchId={activeMatchId}
            updates={liveUpdates}
            chatMessages={chatMessages}
            geminiConfigured={geminiConfigured}
            geminiModel={geminiModel}
            token={token}
            onConfiguredChange={setGeminiConfigured}
            onUpdateGenerated={(update, list) => {
              if (Array.isArray(list)) {
                setLiveUpdates(list);
              } else {
                prependLiveUpdate(update);
              }
            }}
          />
        </div>

        {/* Real-Time Activities Happening Right Now + Fixtures Schedule */}
        <section
          id="events-section"
          className={`grid grid-cols-1 lg:grid-cols-12 gap-6 items-start scroll-mt-20 ${
            mobileTab === 'feed' ? 'block lg:grid' : 'hidden lg:grid'
          }`}
        >
          <div className="lg:col-span-6 min-w-0 mb-6 lg:mb-0">
            <LiveActivityFeed
              balls={balls}
              chatMessages={chatMessages}
              leaderboard={leaderboard}
              liveUpdates={liveUpdates}
            />
          </div>
          <div className="lg:col-span-6 min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <EventsPanel balls={balls} />
          </div>
        </section>

        {/* Top Stories, Blogs & Editorial Articles Carousel */}
        <div className={mobileTab === 'feed' ? 'block' : 'hidden lg:block'}>
          <StoriesCarousel onOpenArticle={(article) => setActiveArticle(article)} />
        </div>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="hidden lg:block border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5 text-xs text-slate-500">
          <span>
            <strong className="text-slate-800">Krikbuzz Live</strong> · Real-time cricket match centre
          </span>
          <span>Live scoreboard, over predictions, fan chat &amp; editorial coverage</span>
        </div>
      </footer>

      {/* Mobile Fixed Bottom Navigation Bar (44px+ thumb targets) */}
      <nav
        aria-label="Match centre navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe"
      >
        <div role="tablist" className="grid grid-cols-5 h-16 items-stretch">
          {MOBILE_TABS.map((tab, index) => {
            const Icon = tab.icon;
            const selected = mobileTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  mobileTabRefs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => {
                  setMobileTab(tab.id);
                  if (tab.id !== 'feed') {
                    setDesktopTab(tab.id);
                  }
                }}
                onKeyDown={(e) =>
                  handleTabKeyDown(e, MOBILE_TABS, index, setMobileTab, mobileTabRefs)
                }
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors ${
                  selected ? 'text-emerald-800' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={selected ? 2.4 : 1.8} aria-hidden="true" />
                <span className={`text-[11px] leading-tight whitespace-nowrap ${selected ? 'font-bold' : 'font-medium'}`}>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Editorial Article Reader Modal */}
      <ArticleModal
        article={activeArticle}
        articles={EDITORIAL_ARTICLES}
        onSelectArticle={(article) => setActiveArticle(article)}
        onClose={() => setActiveArticle(null)}
      />

      {/* Showcase Fixture Quick-View Dialog */}
      {activeFixture ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fixture-dialog-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveFixture(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white overflow-hidden animate-modal-in">
            <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
              <div className="min-w-0">
                <p className="text-xs font-medium text-emerald-300 truncate">
                  {activeFixture.series}
                </p>
                <h2 id="fixture-dialog-title" className="font-display text-xl font-bold leading-tight">
                  {TEAM_NAMES[activeFixture.teamA] || activeFixture.teamA} vs{' '}
                  {TEAM_NAMES[activeFixture.teamB] || activeFixture.teamB}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveFixture(null)}
                aria-label="Close fixture preview"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <CountryFlag code={activeFixture.teamA} size="lg" />
                    <span className="font-semibold text-slate-900">
                      {TEAM_NAMES[activeFixture.teamA] || activeFixture.teamA}
                    </span>
                  </div>
                  <span className="font-mono-num text-base font-bold text-slate-900">
                    {activeFixture.scoreA} {activeFixture.oversA ? `(${activeFixture.oversA})` : ''}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <CountryFlag code={activeFixture.teamB} size="lg" />
                    <span className="font-semibold text-slate-900">
                      {TEAM_NAMES[activeFixture.teamB] || activeFixture.teamB}
                    </span>
                  </div>
                  <span className="font-mono-num text-base font-bold text-slate-900">
                    {activeFixture.scoreB} {activeFixture.oversB ? `(${activeFixture.oversB})` : ''}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-700 space-y-1.5">
                <p className="font-semibold text-emerald-900">{activeFixture.note}</p>
                <p className="inline-flex items-center gap-1.5 text-slate-600">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  {activeFixture.venue}
                </p>
                <p className="inline-flex items-center gap-1.5 text-slate-600 ml-4">
                  <CalendarDays className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  {activeFixture.format} · {activeFixture.date}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setActiveFixture(null)}
                className="w-full min-h-[44px] rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 transition-colors"
              >
                Back to live matches
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {/* Replay-safe Live Wicket Toast Notification */}
      {wicketAlerts.toast ? (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed bottom-20 lg:bottom-6 right-4 z-50 w-[min(340px,calc(100vw-2rem))] rounded-xl border border-red-300 bg-red-600 px-4 py-3 text-white shadow-lg animate-rise-in"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-bold leading-tight">{wicketAlerts.toast.title}</p>
              <p className="mt-0.5 text-xs text-red-100">{wicketAlerts.toast.body}</p>
            </div>
            <button
              type="button"
              onClick={wicketAlerts.dismissToast}
              aria-label="Dismiss wicket alert"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25 shrink-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
