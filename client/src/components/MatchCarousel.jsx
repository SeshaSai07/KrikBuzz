import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CountryFlag } from './CountryFlag.jsx';
import { SHOWCASE_FIXTURES, TEAM_NAMES } from '../data/cricketContent.js';

export function MatchCarousel({
  liveMatches = [],
  activeMatchId = 'demo',
  scoreboard,
  connectionStatus = 'connecting',
  onSelectLiveMatch,
  onSelectFixture,
}) {
  const scrollRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(0);

  // Merge real live backend matches first, followed by curated showcase fixtures.
  const cards = [
    ...liveMatches.map((m) => {
      const id = m.matchId ?? m.id;
      const isSelected = id === activeMatchId;
      const sb = isSelected && scoreboard ? scoreboard : m.scoreboard;
      const battingIsTwo = sb?.innings === 2;
      return {
        id,
        series: m.title || `${m.teamA} vs ${m.teamB} · Live T20`,
        teamA: m.teamA || 'IND',
        teamB: m.teamB || 'AUS',
        statusLabel: connectionStatus === 'live' ? 'LIVE' : connectionStatus.toUpperCase(),
        isLive: true,
        isBackendLive: true,
        scoreA: !battingIsTwo && sb ? `${sb.runs}/${sb.wickets}` : sb ? '1st Inn Done' : '0/0',
        oversA: !battingIsTwo && sb ? `(${sb.overs})` : '',
        scoreB: battingIsTwo && sb ? `${sb.runs}/${sb.wickets}` : 'Yet to bat',
        oversB: battingIsTwo && sb ? `(${sb.overs})` : '',
        note: sb
          ? `Run rate ${Number(sb.runRate ?? 0).toFixed(2)} · Innings ${sb.innings}`
          : 'Live ball-by-ball coverage',
        format: 'T20',
      };
    }),
    ...SHOWCASE_FIXTURES,
  ];

  // Fallback card while matches API is still fetching on first load.
  if (liveMatches.length === 0) {
    cards.unshift({
      id: 'demo',
      series: 'India vs Australia · Live T20',
      teamA: 'IND',
      teamB: 'AUS',
      statusLabel: 'LIVE',
      isLive: true,
      isBackendLive: true,
      scoreA: scoreboard ? `${scoreboard.runs}/${scoreboard.wickets}` : '0/0',
      oversA: scoreboard ? `(${scoreboard.overs})` : '(0.0)',
      scoreB: 'Yet to bat',
      oversB: '',
      note: 'Connecting to live match centre',
      format: 'T20',
    });
  }

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const handleScroll = () => {
      const cardWidth = el.firstElementChild?.getBoundingClientRect().width || 300;
      const idx = Math.round(el.scrollLeft / (cardWidth + 16));
      setActiveIndex(Math.min(cards.length - 1, Math.max(0, idx)));
    };
    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, [cards.length]);

  function scrollToIndex(idx) {
    const el = scrollRef.current;
    if (!el) return;
    const clamped = Math.min(cards.length - 1, Math.max(0, idx));
    const cardWidth = el.firstElementChild?.getBoundingClientRect().width || 300;
    el.scrollTo({ left: clamped * (cardWidth + 16), behavior: 'smooth' });
    setActiveIndex(clamped);
  }

  return (
    <section
      aria-label="Featured matches carousel"
      className="bg-gradient-to-b from-emerald-900 via-emerald-900 to-emerald-950 text-white"
    >
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:py-5">
        <div className="flex items-center justify-between gap-4 mb-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white leading-none">
              Matches
            </h1>
            <p className="mt-1 text-xs text-emerald-100/80">
              Live ball-by-ball scoreboard, upcoming tours, and recent results
            </p>
          </div>

          <div className="hidden sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => scrollToIndex(activeIndex - 1)}
              disabled={activeIndex <= 0}
              aria-label="Previous match card"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-35 transition-colors"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollToIndex(activeIndex + 1)}
              disabled={activeIndex >= cards.length - 1}
              aria-label="Next match card"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-35 transition-colors"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Horizontal snap carousel */}
        <div
          ref={scrollRef}
          className="no-scrollbar flex gap-4 overflow-x-auto snap-x snap-mandatory pb-2"
        >
          {cards.map((card) => {
            const isSelected = card.isBackendLive && card.id === activeMatchId;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  if (card.isBackendLive) {
                    onSelectLiveMatch?.(card.id);
                  } else {
                    onSelectFixture?.(card);
                  }
                }}
                className={`snap-start shrink-0 w-[290px] sm:w-[320px] rounded-2xl text-left transition-colors overflow-hidden border ${
                  isSelected
                    ? 'bg-slate-900 border-emerald-400/70'
                    : 'bg-slate-900/95 border-white/10 hover:border-white/25'
                }`}
              >
                <div className="p-4">
                  {/* Top metadata line */}
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-300 truncate font-medium">
                      {card.series}
                    </span>
                    {card.isLive ? (
                      <span className="inline-flex items-center gap-1 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-white shrink-0">
                        <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" aria-hidden="true" />
                        {card.statusLabel}
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold tracking-wider text-slate-400 shrink-0">
                        {card.statusLabel}
                      </span>
                    )}
                  </div>

                  {/* Teams + Country flags + Tabular scores */}
                  <div className="mt-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CountryFlag code={card.teamA} size="md" />
                        <div className="min-w-0">
                          <span className="font-display text-lg font-bold tracking-wide text-white leading-none">
                            {card.teamA}
                          </span>
                          <span className="hidden sm:inline ml-2 text-xs text-slate-400 truncate">
                            {TEAM_NAMES[card.teamA] || ''}
                          </span>
                        </div>
                      </div>
                      <div className="text-right font-mono-num whitespace-nowrap">
                        <span className="text-base font-bold text-white">{card.scoreA}</span>
                        {card.oversA ? (
                          <span className="ml-1 text-xs text-slate-400">{card.oversA}</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CountryFlag code={card.teamB} size="md" />
                        <div className="min-w-0">
                          <span className="font-display text-lg font-bold tracking-wide text-white leading-none">
                            {card.teamB}
                          </span>
                          <span className="hidden sm:inline ml-2 text-xs text-slate-400 truncate">
                            {TEAM_NAMES[card.teamB] || ''}
                          </span>
                        </div>
                      </div>
                      <div className="text-right font-mono-num whitespace-nowrap">
                        <span
                          className={`text-base font-bold ${
                            card.scoreB === 'Yet to bat' || card.scoreB === '—'
                              ? 'text-xs font-medium text-slate-400'
                              : 'text-white'
                          }`}
                        >
                          {card.scoreB}
                        </span>
                        {card.oversB ? (
                          <span className="ml-1 text-xs text-slate-400">{card.oversB}</span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Match status note */}
                  <p className="mt-3 text-xs text-emerald-200 truncate">{card.note}</p>
                </div>

                {/* Card footer strip */}
                <div className="flex items-center justify-between border-t border-white/10 bg-slate-950/60 px-4 py-2 text-[11px] font-medium text-slate-300">
                  <span>{card.venue || card.format}</span>
                  <span className="text-emerald-300">
                    {card.isBackendLive ? 'Open Live Centre' : 'Fixture Info'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Pagination dots */}
        <div className="mt-2.5 flex items-center justify-center gap-1.5" role="group" aria-label="Carousel pagination">
          {cards.map((card, idx) => (
            <button
              key={card.id}
              type="button"
              onClick={() => scrollToIndex(idx)}
              aria-label={`View match card ${idx + 1}`}
              aria-current={idx === activeIndex ? 'true' : undefined}
              className={`h-1.5 rounded-full transition-all ${
                idx === activeIndex ? 'w-6 bg-white' : 'w-1.5 bg-white/35 hover:bg-white/60'
              }`}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
