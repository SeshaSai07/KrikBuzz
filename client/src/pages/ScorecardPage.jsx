import { useMemo, useState } from 'react';
import { BarChart3, Radio } from 'lucide-react';
import { CountryFlag } from '../components/CountryFlag.jsx';
import { AppHeader } from '../components/AppHeader.jsx';
import { AppBottomNav } from '../components/AppBottomNav.jsx';
import { TEAM_NAMES } from '../data/cricketContent.js';

function getActiveCycle(balls) {
  let start = 0;
  for (let i = 1; i < balls.length; i += 1) {
    if ((balls[i - 1]?.innings ?? 1) === 2 && (balls[i]?.innings ?? 1) === 1) {
      start = i;
    }
  }
  return start === 0 ? balls : balls.slice(start);
}

function formatOversFromBalls(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

export function ScorecardPage({
  activeMatch,
  balls = [],
  scoreboard,
  connectionStatus = 'connecting',
  onNavigate,
  onNavigateLogin,
}) {
  const activeBalls = useMemo(() => getActiveCycle(balls), [balls]);
  const hasInnings2 = activeBalls.some((b) => (b.innings ?? 1) === 2);
  const [selectedInnings, setSelectedInnings] = useState(null);
  const effectiveInnings =
    selectedInnings === 2 && hasInnings2
      ? 2
      : selectedInnings === 1
        ? 1
        : scoreboard?.innings === 2 && hasInnings2
          ? 2
          : 1;

  const teamA = activeMatch?.teamA || 'IND';
  const teamB = activeMatch?.teamB || 'AUS';
  const battingTeam = effectiveInnings === 2 ? teamB : teamA;
  const bowlingTeam = effectiveInnings === 2 ? teamA : teamB;

  const stats = useMemo(() => {
    const inningsBalls = activeBalls.filter((b) => (b.innings ?? 1) === effectiveInnings);
    const battersMap = new Map();
    const bowlersMap = new Map();
    const overMap = new Map();
    const fallOfWickets = [];

    let runs = 0;
    let wickets = 0;
    let legalBalls = 0;
    let extras = 0;
    let fours = 0;
    let sixes = 0;

    for (const ball of inningsBalls) {
      const batRuns = Number(ball.runs ?? 0);
      const ballExtras = Number(ball.extras ?? 0);
      const total =
        typeof ball.totalRuns === 'number' ? ball.totalRuns : batRuns + ballExtras;
      const isLegal = ball.isLegal !== false;
      const isWicket = Boolean(ball.isWicket);

      runs += total;
      extras += ballExtras;
      if (isLegal) legalBalls += 1;
      if (batRuns === 4) fours += 1;
      if (batRuns === 6) sixes += 1;

      if (ball.batsman) {
        let entry = battersMap.get(ball.batsman);
        if (!entry) {
          entry = {
            name: ball.batsman,
            runs: 0,
            balls: 0,
            fours: 0,
            sixes: 0,
            dismissal: 'not out',
          };
          battersMap.set(ball.batsman, entry);
        }
        entry.runs += batRuns;
        if (isLegal) entry.balls += 1;
        if (batRuns === 4) entry.fours += 1;
        if (batRuns === 6) entry.sixes += 1;
        if (isWicket) {
          entry.dismissal = `${ball.wicketType || 'out'} b ${ball.bowler || ''}`.trim();
        }
      }

      if (ball.bowler) {
        let entry = bowlersMap.get(ball.bowler);
        if (!entry) {
          entry = { name: ball.bowler, legalBalls: 0, runs: 0, wickets: 0 };
          bowlersMap.set(ball.bowler, entry);
        }
        entry.runs += total;
        if (isLegal) entry.legalBalls += 1;
        if (isWicket && ball.wicketType !== 'run out') entry.wickets += 1;
      }

      const overNum = Number(ball.over ?? 0);
      let overEntry = overMap.get(overNum);
      if (!overEntry) {
        overEntry = { over: overNum + 1, runs: 0, wickets: 0 };
        overMap.set(overNum, overEntry);
      }
      overEntry.runs += total;
      if (isWicket) {
        wickets += 1;
        overEntry.wickets += 1;
        fallOfWickets.push({
          wicketNo: Math.min(10, wickets),
          score: `${runs}/${Math.min(10, wickets)}`,
          over: formatOversFromBalls(legalBalls),
          batsman: ball.batsman || 'Batter',
        });
      }
    }

    const batters = [...battersMap.values()].map((b) => ({
      ...b,
      strikeRate: b.balls === 0 ? '0.0' : ((b.runs * 100) / b.balls).toFixed(1),
    }));

    const bowlers = [...bowlersMap.values()].map((b) => ({
      ...b,
      overs: formatOversFromBalls(b.legalBalls),
      economy: b.legalBalls === 0 ? '0.00' : ((b.runs * 6) / b.legalBalls).toFixed(2),
    }));

    const overs = [...overMap.values()].sort((a, b) => a.over - b.over);
    const maxOverRuns = Math.max(12, ...overs.map((o) => o.runs));
    const runRate = legalBalls === 0 ? '0.00' : ((runs * 6) / legalBalls).toFixed(2);

    return {
      runs,
      wickets: Math.min(10, wickets),
      oversText: formatOversFromBalls(legalBalls),
      extras,
      fours,
      sixes,
      runRate,
      batters,
      bowlers,
      overs,
      maxOverRuns,
      fallOfWickets,
      count: inningsBalls.length,
    };
  }, [activeBalls, effectiveInnings]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <AppHeader
        activeView="scorecard"
        onNavigate={onNavigate}
        onNavigateLogin={onNavigateLogin}
      />

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8 pb-24 lg:pb-12 space-y-6 animate-page-in">
        {/* Hero Scoreboard Summary Strip */}
        <section className="rounded-2xl bg-slate-900 text-white border border-slate-800 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 bg-slate-950/60 border-b border-slate-800">
            <div className="flex items-center gap-3 min-w-0">
              <CountryFlag code={battingTeam} size="lg" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-emerald-300 truncate">
                  {activeMatch?.title || `${teamA} vs ${teamB} — Live T20`}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
                  {TEAM_NAMES[battingTeam] || battingTeam} Scorecard
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                {connectionStatus === 'live' ? 'Live updating' : connectionStatus}
              </span>
              {hasInnings2 ? (
                <div className="flex items-center gap-1 rounded-lg bg-slate-800 p-1">
                  <button
                    type="button"
                    onClick={() => setSelectedInnings(1)}
                    className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                      effectiveInnings === 1
                        ? 'bg-white text-slate-900'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    1st Inn
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedInnings(2)}
                    className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                      effectiveInnings === 2
                        ? 'bg-white text-slate-900'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    2nd Inn
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-800 px-5 py-4 gap-y-4 sm:gap-y-0">
            <div className="col-span-2 sm:col-span-1">
              <p className="text-xs text-slate-400">Total</p>
              <p className="font-display text-4xl font-bold text-white tabular-nums leading-tight">
                {stats.runs}/{stats.wickets}{' '}
                <span className="font-mono-num text-base font-normal text-slate-400">
                  ({stats.oversText})
                </span>
              </p>
            </div>
            <div className="sm:pl-5">
              <p className="text-xs text-slate-400">Run Rate</p>
              <p className="font-mono-num text-xl font-bold text-white mt-1">{stats.runRate}</p>
            </div>
            <div className="sm:pl-5">
              <p className="text-xs text-slate-400">Boundaries</p>
              <p className="font-mono-num text-xl font-bold text-white mt-1">
                {stats.fours}×4 <span className="text-slate-500">/</span> {stats.sixes}×6
              </p>
            </div>
            <div className="sm:pl-5">
              <p className="text-xs text-slate-400">Extras</p>
              <p className="font-mono-num text-xl font-bold text-white mt-1">{stats.extras}</p>
            </div>
            <div className="sm:pl-5">
              <p className="text-xs text-slate-400">Bowling</p>
              <p className="inline-flex items-center gap-2 text-base font-semibold text-white mt-1.5">
                <CountryFlag code={bowlingTeam} size="sm" />
                {TEAM_NAMES[bowlingTeam] || bowlingTeam}
              </p>
            </div>
          </div>
        </section>

        {stats.count === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
            <BarChart3 className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-slate-800">Waiting for live deliveries</p>
            <p className="mt-1 text-xs text-slate-500">
              Batting, bowling, and over-by-over progression populate automatically as balls arrive.
            </p>
          </div>
        ) : (
          <>
            {/* Animated Over-by-Over Runs Chart (no horizontal scroll on mobile) */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 animate-rise-in stagger-1">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900">Over-by-Over Progression</h2>
                  <p className="text-xs text-slate-500">
                    Runs per over (red bar indicates wicket fell)
                  </p>
                </div>
                <span className="font-mono-num text-xs text-slate-500 shrink-0">
                  {stats.overs.length} ov
                </span>
              </div>

              <div className="flex items-end justify-between sm:justify-start gap-1.5 sm:gap-2.5 h-40 sm:h-44 pt-6 pb-2 border-b border-slate-200">
                {stats.overs.map((o, idx) => {
                  const pct = Math.max(8, Math.round((o.runs / stats.maxOverRuns) * 100));
                  const hideOnMobile = stats.overs.length > 8 && idx < stats.overs.length - 8;
                  return (
                    <div
                      key={`ov-${o.over}`}
                      className={`${
                        hideOnMobile ? 'hidden sm:flex' : 'flex'
                      } flex-col items-center gap-1.5 flex-1 min-w-0 max-w-[54px] h-full justify-end`}
                      title={`Over ${o.over}: ${o.runs} runs, ${o.wickets} wicket${o.wickets === 1 ? '' : 's'}`}
                    >
                      <span className="font-mono-num text-[10px] sm:text-[11px] font-semibold text-slate-700">
                        {o.runs}
                      </span>
                      <div className="relative w-full flex-1 flex items-end">
                        <div
                          className={`w-full rounded-t-md animate-bar-grow ${
                            o.wickets > 0
                              ? 'bg-red-600'
                              : o.runs >= 12
                                ? 'bg-emerald-700'
                                : 'bg-slate-800'
                          }`}
                          style={{
                            height: `${pct}%`,
                            animationDelay: `${Math.min(idx * 35, 300)}ms`,
                          }}
                        />
                        {o.wickets > 0 ? (
                          <span
                            className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-[9px] sm:text-[10px] font-bold text-red-600"
                            aria-label={`${o.wickets} wicket`}
                          >
                            W
                          </span>
                        ) : null}
                      </div>
                      <span className="font-mono-num text-[10px] sm:text-[11px] text-slate-500 whitespace-nowrap">
                        {o.over}
                      </span>
                    </div>
                  );
                })}
              </div>
              {stats.overs.length > 8 ? (
                <p className="mt-2 text-[11px] text-slate-400 sm:hidden">
                  Showing latest 8 overs
                </p>
              ) : null}
            </section>

            {/* Batting & Bowling Tables (fitted cleanly to mobile width, zero horizontal scroll) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
              <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white overflow-hidden animate-rise-in stagger-2">
                <div className="px-3.5 py-3.5 sm:px-5 sm:py-4 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">Batting</h2>
                  <span className="text-xs text-slate-500">
                    {TEAM_NAMES[battingTeam] || battingTeam}
                  </span>
                </div>
                <table className="w-full table-fixed sm:table-auto text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 text-[11px] sm:text-xs font-semibold text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 sm:px-5 sm:py-3 w-[44%] sm:w-auto">Batter</th>
                      <th className="px-1 py-2.5 sm:px-3 sm:py-3 text-right w-[10%] sm:w-auto">R</th>
                      <th className="px-1 py-2.5 sm:px-3 sm:py-3 text-right w-[10%] sm:w-auto">B</th>
                      <th className="px-1 py-2.5 sm:px-3 sm:py-3 text-right w-[9%] sm:w-auto">4s</th>
                      <th className="px-1 py-2.5 sm:px-3 sm:py-3 text-right w-[9%] sm:w-auto">6s</th>
                      <th className="px-3 py-2.5 sm:px-5 sm:py-3 text-right w-[18%] sm:w-auto">SR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stats.batters.map((b) => (
                      <tr key={b.name} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-3 py-2.5 sm:px-5 sm:py-3">
                          <p className="font-semibold text-slate-900 truncate">{b.name}</p>
                          <p className="text-[10px] sm:text-xs text-slate-500 truncate">
                            {b.dismissal}
                          </p>
                        </td>
                        <td className="px-1 py-2.5 sm:px-3 sm:py-3 text-right font-mono-num font-bold text-slate-900">
                          {b.runs}
                        </td>
                        <td className="px-1 py-2.5 sm:px-3 sm:py-3 text-right font-mono-num text-slate-600">
                          {b.balls}
                        </td>
                        <td className="px-1 py-2.5 sm:px-3 sm:py-3 text-right font-mono-num text-slate-600">
                          {b.fours}
                        </td>
                        <td className="px-1 py-2.5 sm:px-3 sm:py-3 text-right font-mono-num text-slate-600">
                          {b.sixes}
                        </td>
                        <td className="px-3 py-2.5 sm:px-5 sm:py-3 text-right font-mono-num text-slate-700">
                          {b.strikeRate}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white overflow-hidden animate-rise-in stagger-3">
                <div className="px-3.5 py-3.5 sm:px-5 sm:py-4 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">Bowling</h2>
                  <span className="text-xs text-slate-500">
                    {TEAM_NAMES[bowlingTeam] || bowlingTeam}
                  </span>
                </div>
                <table className="w-full table-fixed sm:table-auto text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 text-[11px] sm:text-xs font-semibold text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 sm:px-5 sm:py-3 w-[42%] sm:w-auto">Bowler</th>
                      <th className="px-1 py-2.5 sm:px-3 sm:py-3 text-right w-[13%] sm:w-auto">O</th>
                      <th className="px-1 py-2.5 sm:px-3 sm:py-3 text-right w-[12%] sm:w-auto">R</th>
                      <th className="px-1 py-2.5 sm:px-3 sm:py-3 text-right w-[12%] sm:w-auto">W</th>
                      <th className="px-3 py-2.5 sm:px-5 sm:py-3 text-right w-[21%] sm:w-auto">Econ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stats.bowlers.map((b) => (
                      <tr key={b.name} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-3 py-2.5 sm:px-5 sm:py-3 font-semibold text-slate-900 truncate">
                          {b.name}
                        </td>
                        <td className="px-1 py-2.5 sm:px-3 sm:py-3 text-right font-mono-num text-slate-600">
                          {b.overs}
                        </td>
                        <td className="px-1 py-2.5 sm:px-3 sm:py-3 text-right font-mono-num text-slate-600">
                          {b.runs}
                        </td>
                        <td className="px-1 py-2.5 sm:px-3 sm:py-3 text-right font-mono-num font-bold text-red-700">
                          {b.wickets}
                        </td>
                        <td className="px-3 py-2.5 sm:px-5 sm:py-3 text-right font-mono-num text-slate-700">
                          {b.economy}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Fall of Wickets */}
                <div className="border-t border-slate-200 px-5 py-4 bg-slate-50/70">
                  <h3 className="text-xs font-semibold text-slate-700 mb-2">Fall of Wickets</h3>
                  {stats.fallOfWickets.length === 0 ? (
                    <p className="text-xs text-slate-500">No wickets fallen yet in this innings.</p>
                  ) : (
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-700">
                      {stats.fallOfWickets.map((fow) => (
                        <span key={`fow-${fow.wicketNo}`} className="font-mono-num">
                          <strong className="text-red-700">{fow.score}</strong> ({fow.batsman},{' '}
                          {fow.over} ov)
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </div>
          </>
        )}
      </main>

      <AppBottomNav activeView="scorecard" onNavigate={onNavigate} />
    </div>
  );
}
