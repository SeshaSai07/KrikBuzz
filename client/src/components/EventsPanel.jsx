import { useMemo, useState } from 'react';
import { CalendarDays, MapPin, Zap } from 'lucide-react';
import { CountryFlag } from './CountryFlag.jsx';
import { SHOWCASE_FIXTURES, TEAM_NAMES } from '../data/cricketContent.js';

export function EventsPanel({ balls = [], compact = false }) {
  const [view, setView] = useState('highlights');

  // Derive real key game events strictly from live recorded deliveries.
  const keyMoments = useMemo(() => {
    const ordered = [...balls].sort((a, b) => b.seq - a.seq);
    return ordered
      .filter((b) => b.isWicket || b.runs === 6 || b.runs === 4 || (b.isLegal && b.ballInOver === 6))
      .slice(0, compact ? 8 : 12)
      .map((b) => {
        let kind = 'OVER';
        let label = `End of over ${Number(b.over) + 1}`;
        let badgeClass = 'bg-slate-800 text-white';

        if (b.isWicket) {
          kind = 'WICKET';
          label = `Wicket · ${b.batsman} (${b.wicketType || 'out'})`;
          badgeClass = 'bg-red-600 text-white';
        } else if (b.runs === 6) {
          kind = 'SIX';
          label = `Six · ${b.batsman} off ${b.bowler}`;
          badgeClass = 'bg-emerald-600 text-white';
        } else if (b.runs === 4) {
          kind = 'FOUR';
          label = `Four · ${b.batsman} off ${b.bowler}`;
          badgeClass = 'bg-amber-600 text-white';
        }

        return {
          seq: b.seq,
          innings: b.innings,
          overText: b.isLegal ? `${b.over}.${b.ballInOver ?? 1}` : `${b.over}.x`,
          kind,
          label,
          commentary: b.commentary,
          badgeClass,
        };
      });
  }, [balls, compact]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Game Events &amp; Schedule</h2>
          <p className="text-xs text-slate-500">
            Live match milestones and upcoming international fixtures
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setView('highlights')}
            aria-pressed={view === 'highlights'}
            className={`min-h-[34px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              view === 'highlights'
                ? 'bg-white text-slate-900'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Key Moments
          </button>
          <button
            type="button"
            onClick={() => setView('fixtures')}
            aria-pressed={view === 'fixtures'}
            className={`min-h-[34px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              view === 'fixtures'
                ? 'bg-white text-slate-900'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Fixtures
          </button>
        </div>
      </div>

      {view === 'highlights' ? (
        keyMoments.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-center">
            <Zap className="mx-auto h-5 w-5 text-slate-400" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-700">No key events yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Wickets, fours, sixes, and over completions appear here live.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
            {keyMoments.map((event) => (
              <li
                key={event.seq}
                className="flex items-start gap-3 bg-white px-3.5 py-3 hover:bg-slate-50/70 transition-colors"
              >
                <div className="w-12 shrink-0 text-center">
                  <span className="block font-mono-num text-[11px] font-semibold text-slate-500">
                    {event.overText}
                  </span>
                  <span
                    className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${event.badgeClass}`}
                  >
                    {event.kind}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 leading-snug">
                    {event.label}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">
                    {event.commentary}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
          {SHOWCASE_FIXTURES.map((fx) => (
            <li
              key={fx.id}
              className="bg-white px-4 py-3.5 hover:bg-slate-50/70 transition-colors"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-medium text-emerald-800 truncate">{fx.series}</span>
                <span className="shrink-0 font-semibold text-slate-600">{fx.statusLabel}</span>
              </div>

              <div className="mt-2 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CountryFlag code={fx.teamA} size="md" />
                  <span className="font-display text-lg font-bold text-slate-900">
                    {fx.teamA}
                  </span>
                  <span className="text-xs text-slate-400">vs</span>
                  <CountryFlag code={fx.teamB} size="md" />
                  <span className="font-display text-lg font-bold text-slate-900">
                    {fx.teamB}
                  </span>
                </div>
                <span className="text-xs font-medium text-slate-500 shrink-0 hidden sm:inline">
                  {TEAM_NAMES[fx.teamA]} vs {TEAM_NAMES[fx.teamB]}
                </span>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <CalendarDays className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  {fx.note}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  {fx.venue}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
