import { useMemo, useState } from 'react';
import { ArrowRight, CalendarDays, MapPin, Radio, X } from 'lucide-react';
import { SHOWCASE_FIXTURES, TEAM_NAMES } from '../data/cricketContent.js';
import { CountryFlag } from '../components/CountryFlag.jsx';
import { AppHeader } from '../components/AppHeader.jsx';
import { AppBottomNav } from '../components/AppBottomNav.jsx';

const TABS = [
  { id: 'all', label: 'All Matches' },
  { id: 'live', label: 'Live' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'recent', label: 'Recent' },
];

export function MatchesPage({
  liveMatches = [],
  activeMatchId = 'demo',
  scoreboard,
  connectionStatus = 'connecting',
  onSelectLiveMatch,
  onNavigate,
  onNavigateLogin,
}) {
  const [filter, setFilter] = useState('all');
  const [selectedFixture, setSelectedFixture] = useState(null);

  const cards = useMemo(() => {
    const liveCards = liveMatches.map((m) => {
      const id = m.matchId ?? m.id;
      const isSelected = id === activeMatchId;
      const sb = isSelected && scoreboard ? scoreboard : m.scoreboard;
      const teamA = m.teamA || 'IND';
      const teamB = m.teamB || 'AUS';
      const battingInnings = sb?.innings === 2 ? 2 : 1;
      return {
        id,
        category: 'live',
        series: m.title || `${teamA} vs ${teamB} · Live T20`,
        teamA,
        teamB,
        statusLabel: connectionStatus === 'live' ? 'LIVE' : connectionStatus.toUpperCase(),
        scoreA:
          battingInnings === 1 && sb
            ? `${sb.runs}/${sb.wickets}`
            : 'Completed',
        oversA: battingInnings === 1 && sb ? sb.overs : '',
        scoreB:
          battingInnings === 2 && sb
            ? `${sb.runs}/${sb.wickets}`
            : 'Yet to bat',
        oversB: battingInnings === 2 && sb ? sb.overs : '',
        note: sb
          ? `Innings ${battingInnings} · CRR ${Number(sb.runRate ?? 0).toFixed(2)}`
          : 'Connecting to live ball stream',
        venue: 'Live Broadcast Demo Arena',
        date: 'In progress',
        format: `${m.oversLimit ?? 20}-over T20`,
        isBackendLive: true,
      };
    });

    const fixtureCards = SHOWCASE_FIXTURES.map((fx) => ({
      ...fx,
      category: fx.statusLabel.toLowerCase() === 'recent' ? 'recent' : 'upcoming',
    }));

    return [...liveCards, ...fixtureCards];
  }, [liveMatches, activeMatchId, scoreboard, connectionStatus]);

  const filtered = useMemo(() => {
    if (filter === 'all') return cards;
    return cards.filter((c) => c.category === filter);
  }, [cards, filter]);

  const counts = useMemo(
    () => ({
      all: cards.length,
      live: cards.filter((c) => c.category === 'live').length,
      upcoming: cards.filter((c) => c.category === 'upcoming').length,
      recent: cards.filter((c) => c.category === 'recent').length,
    }),
    [cards]
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <AppHeader
        activeView="matches"
        onNavigate={onNavigate}
        onNavigateLogin={onNavigateLogin}
      />

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8 pb-24 lg:pb-12 animate-page-in">
        {/* Clean Page Header */}
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
          <div>
            <p className="text-xs font-semibold text-emerald-800 tracking-wide">
              International Schedule &amp; Results
            </p>
            <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
              All Matches
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 max-w-xl">
              Follow the live demo stream in real time alongside upcoming bilateral fixtures and recent results.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter matches"
            className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1 overflow-x-auto no-scrollbar shrink-0"
          >
            {TABS.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all duration-200 ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                  <span className="ml-1.5 font-mono-num text-[11px] text-slate-400">
                    {counts[tab.id]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Match Cards Grid */}
        {filtered.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
            <CalendarDays className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-slate-800">No matches in this view</p>
            <p className="mt-1 text-xs text-slate-500">Switch tabs to browse upcoming or live games.</p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((card, idx) => {
              const isLive = card.isBackendLive;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => {
                    if (isLive) {
                      onSelectLiveMatch?.(card.id);
                    } else {
                      setSelectedFixture(card);
                    }
                  }}
                  className={`text-left rounded-2xl border overflow-hidden card-lift animate-rise-in stagger-${Math.min(
                    idx + 1,
                    4
                  )} flex flex-col ${
                    isLive
                      ? 'bg-slate-900 text-white border-emerald-700/70'
                      : 'bg-white text-slate-900 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {/* Top unboxed metadata row */}
                  <div
                    className={`flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b ${
                      isLive ? 'border-slate-800' : 'border-slate-100'
                    }`}
                  >
                    <span
                      className={`text-xs font-medium truncate ${
                        isLive ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {card.series}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider whitespace-nowrap shrink-0 ${
                        isLive
                          ? 'text-emerald-300'
                          : card.category === 'upcoming'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {isLive ? (
                        <Radio className="h-3 w-3" aria-hidden="true" />
                      ) : null}
                      {card.statusLabel}
                    </span>
                  </div>

                  {/* Teams & scores */}
                  <div className="px-5 py-4 space-y-3 flex-1">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CountryFlag code={card.teamA} size="md" />
                        <span className="font-semibold text-sm truncate">
                          {TEAM_NAMES[card.teamA] || card.teamA}
                        </span>
                      </div>
                      <span className="font-mono-num text-sm font-bold shrink-0">
                        {card.scoreA}
                        {card.oversA ? (
                          <span
                            className={`ml-1 text-xs font-normal ${
                              isLive ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            ({card.oversA})
                          </span>
                        ) : null}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CountryFlag code={card.teamB} size="md" />
                        <span className="font-semibold text-sm truncate">
                          {TEAM_NAMES[card.teamB] || card.teamB}
                        </span>
                      </div>
                      <span className="font-mono-num text-sm font-bold shrink-0">
                        {card.scoreB}
                        {card.oversB ? (
                          <span
                            className={`ml-1 text-xs font-normal ${
                              isLive ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            ({card.oversB})
                          </span>
                        ) : null}
                      </span>
                    </div>

                    <p
                      className={`pt-2 text-xs font-medium ${
                        isLive ? 'text-emerald-300' : 'text-emerald-800'
                      }`}
                    >
                      {card.note}
                    </p>
                  </div>

                  {/* Bottom bar */}
                  <div
                    className={`flex items-center justify-between gap-3 px-5 py-3 text-xs border-t ${
                      isLive
                        ? 'bg-slate-950/60 border-slate-800 text-slate-300'
                        : 'bg-slate-50 border-slate-100 text-slate-500'
                    }`}
                  >
                    <span className="truncate">
                      {card.format} · {card.venue}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold whitespace-nowrap shrink-0">
                      {isLive ? 'Open Live' : 'Details'}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Quick Series Calendar Summary */}
        <section className="mt-10 rounded-2xl border border-slate-200 bg-white overflow-hidden animate-rise-in stagger-3">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">Series Snapshot</h2>
            <p className="text-xs text-slate-500">Venue and format overview across featured international fixtures</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Matchup</th>
                  <th className="px-5 py-3">Series</th>
                  <th className="px-5 py-3">Format</th>
                  <th className="px-5 py-3">Venue</th>
                  <th className="px-5 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cards.map((c) => (
                  <tr key={`row-${c.id}`} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-5 py-3 font-semibold text-slate-900 whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <CountryFlag code={c.teamA} size="sm" />
                        <span>{c.teamA}</span>
                        <span className="text-slate-400 font-normal">vs</span>
                        <CountryFlag code={c.teamB} size="sm" />
                        <span>{c.teamB}</span>
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-600 whitespace-nowrap">{c.series}</td>
                    <td className="px-5 py-3 font-mono-num text-xs text-slate-600 whitespace-nowrap">
                      {c.format}
                    </td>
                    <td className="px-5 py-3 text-slate-600 whitespace-nowrap">{c.venue}</td>
                    <td className="px-5 py-3 text-right text-xs font-semibold whitespace-nowrap">
                      <span className={c.isBackendLive ? 'text-emerald-700' : 'text-slate-600'}>
                        {c.isBackendLive ? 'Live now' : c.date}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <AppBottomNav activeView="matches" onNavigate={onNavigate} />

      {/* Fixture Quick-View Modal */}
      {selectedFixture ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedFixture(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white overflow-hidden animate-modal-in">
            <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
              <div className="min-w-0">
                <p className="text-xs font-medium text-emerald-300 truncate">{selectedFixture.series}</p>
                <h2 className="font-display text-xl font-bold leading-tight">
                  {TEAM_NAMES[selectedFixture.teamA] || selectedFixture.teamA} vs{' '}
                  {TEAM_NAMES[selectedFixture.teamB] || selectedFixture.teamB}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFixture(null)}
                aria-label="Close fixture preview"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <CountryFlag code={selectedFixture.teamA} size="lg" />
                    <span className="font-semibold text-slate-900">
                      {TEAM_NAMES[selectedFixture.teamA] || selectedFixture.teamA}
                    </span>
                  </div>
                  <span className="font-mono-num text-base font-bold text-slate-900">
                    {selectedFixture.scoreA}{' '}
                    {selectedFixture.oversA ? `(${selectedFixture.oversA})` : ''}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <CountryFlag code={selectedFixture.teamB} size="lg" />
                    <span className="font-semibold text-slate-900">
                      {TEAM_NAMES[selectedFixture.teamB] || selectedFixture.teamB}
                    </span>
                  </div>
                  <span className="font-mono-num text-base font-bold text-slate-900">
                    {selectedFixture.scoreB}{' '}
                    {selectedFixture.oversB ? `(${selectedFixture.oversB})` : ''}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-700 space-y-1.5">
                <p className="font-semibold text-emerald-900">{selectedFixture.note}</p>
                <p className="inline-flex items-center gap-1.5 text-slate-600">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  {selectedFixture.venue}
                </p>
                <p className="inline-flex items-center gap-1.5 text-slate-600 ml-4">
                  <CalendarDays className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  {selectedFixture.format} · {selectedFixture.date}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedFixture(null)}
                className="w-full min-h-[44px] rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 transition-colors"
              >
                Close details
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
