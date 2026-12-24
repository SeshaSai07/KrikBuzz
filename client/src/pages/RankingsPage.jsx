import { useState } from 'react';
import { RefreshCw, Trophy } from 'lucide-react';
import { CountryFlag } from '../components/CountryFlag.jsx';
import { AppHeader } from '../components/AppHeader.jsx';
import { AppBottomNav } from '../components/AppBottomNav.jsx';
import { TEAM_NAMES } from '../data/cricketContent.js';

const TEAM_RANKINGS_SNAPSHOT = {
  T20I: [
    { rank: 1, code: 'IND', matches: 62, points: 16582, rating: 267 },
    { rank: 2, code: 'AUS', matches: 50, points: 12910, rating: 258 },
    { rank: 3, code: 'ENG', matches: 48, points: 12192, rating: 254 },
    { rank: 4, code: 'SA', matches: 44, points: 10912, rating: 248 },
    { rank: 5, code: 'NZ', matches: 46, points: 11224, rating: 244 },
    { rank: 6, code: 'WI', matches: 45, points: 10845, rating: 241 },
    { rank: 7, code: 'PAK', matches: 52, points: 12376, rating: 238 },
    { rank: 8, code: 'SL', matches: 41, points: 9389, rating: 229 },
    { rank: 9, code: 'AFG', matches: 39, points: 8658, rating: 222 },
    { rank: 10, code: 'BAN', matches: 42, points: 9198, rating: 219 },
  ],
  ODI: [
    { rank: 1, code: 'IND', matches: 48, points: 5664, rating: 118 },
    { rank: 2, code: 'AUS', matches: 42, points: 4872, rating: 116 },
    { rank: 3, code: 'SA', matches: 36, points: 3960, rating: 110 },
    { rank: 4, code: 'PAK', matches: 38, points: 4104, rating: 108 },
    { rank: 5, code: 'NZ', matches: 39, points: 4056, rating: 104 },
    { rank: 6, code: 'ENG', matches: 40, points: 4040, rating: 101 },
    { rank: 7, code: 'SL', matches: 41, points: 3936, rating: 96 },
    { rank: 8, code: 'BAN', matches: 35, points: 3045, rating: 87 },
    { rank: 9, code: 'AFG', matches: 32, points: 2720, rating: 85 },
    { rank: 10, code: 'WI', matches: 34, points: 2346, rating: 69 },
  ],
  Test: [
    { rank: 1, code: 'AUS', matches: 34, points: 4216, rating: 124 },
    { rank: 2, code: 'IND', matches: 37, points: 4440, rating: 120 },
    { rank: 3, code: 'ENG', matches: 41, points: 4387, rating: 107 },
    { rank: 4, code: 'SA', matches: 28, points: 2940, rating: 105 },
    { rank: 5, code: 'NZ', matches: 30, points: 2970, rating: 99 },
    { rank: 6, code: 'SL', matches: 27, points: 2349, rating: 87 },
    { rank: 7, code: 'PAK', matches: 26, points: 2184, rating: 84 },
    { rank: 8, code: 'WI', matches: 25, points: 1875, rating: 75 },
    { rank: 9, code: 'BAN', matches: 24, points: 1416, rating: 59 },
  ],
};

const FORMATS = ['T20I', 'ODI', 'Test'];

export function RankingsPage({
  entries = [],
  currentUserId,
  loading = false,
  error = '',
  onRefresh,
  onNavigate,
  onNavigateLogin,
}) {
  const [section, setSection] = useState('fans');
  const [format, setFormat] = useState('T20I');

  const topThree = entries.slice(0, 3);
  const teams = TEAM_RANKINGS_SNAPSHOT[format] || [];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <AppHeader
        activeView="rankings"
        onNavigate={onNavigate}
        onNavigateLogin={onNavigateLogin}
      />

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8 pb-24 lg:pb-12 animate-page-in">
        {/* Header & section toggle */}
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
          <div>
            <p className="text-xs font-semibold text-emerald-800 tracking-wide">
              Standings &amp; Ratings
            </p>
            <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
              Rankings
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 max-w-xl">
              Track live over-prediction fan standings alongside international team rating tables.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Rankings view"
            className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1 shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={section === 'fans'}
              onClick={() => setSection('fans')}
              className={`min-h-[38px] rounded-lg px-4 py-1.5 text-xs font-semibold whitespace-nowrap transition-all duration-200 ${
                section === 'fans'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Fan Leaderboard
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === 'teams'}
              onClick={() => setSection('teams')}
              className={`min-h-[38px] rounded-lg px-4 py-1.5 text-xs font-semibold whitespace-nowrap transition-all duration-200 ${
                section === 'teams'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Team Standings
            </button>
          </div>
        </div>

        {section === 'fans' ? (
          <div className="mt-6 space-y-6 animate-page-in">
            {/* Podium highlight when at least 1 fan exists */}
            {topThree.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {topThree.map((entry, idx) => {
                  const isFirst = idx === 0;
                  return (
                    <div
                      key={`podium-${entry.userId}`}
                      className={`rounded-2xl border p-5 animate-rise-in stagger-${idx + 1} ${
                        isFirst
                          ? 'bg-slate-900 text-white border-emerald-700/70'
                          : 'bg-white text-slate-900 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`font-mono-num text-xs font-bold ${
                            isFirst ? 'text-emerald-300' : 'text-slate-500'
                          }`}
                        >
                          Rank #{idx + 1}
                        </span>
                        <Trophy
                          className={`h-4 w-4 ${
                            isFirst ? 'text-amber-400' : idx === 1 ? 'text-slate-400' : 'text-amber-700'
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-3 text-lg font-bold truncate">{entry.name}</p>
                      <div className="mt-2 flex items-baseline justify-between">
                        <span className="font-mono-num text-2xl font-bold tabular-nums">
                          {entry.points}{' '}
                          <span
                            className={`text-xs font-normal ${
                              isFirst ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            pts
                          </span>
                        </span>
                        <span
                          className={`font-mono-num text-xs ${
                            isFirst ? 'text-emerald-300' : 'text-slate-500'
                          }`}
                        >
                          {entry.correctCount ?? 0} exact
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {/* Full live table */}
            <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Live Prediction Standings</h2>
                  <p className="text-xs text-slate-500">
                    Updates automatically at the end of every completed over
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={loading}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Refresh
                </button>
              </div>

              {error ? (
                <div role="alert" className="m-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
                  {error}
                </div>
              ) : null}

              {entries.length === 0 ? (
                <div className="px-6 py-14 text-center">
                  <Trophy className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
                  <p className="mt-3 text-sm font-semibold text-slate-800">No scored predictions yet</p>
                  <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                    Place an over prediction in the Live Match Centre to claim the top spot on the leaderboard.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate?.('match')}
                    className="mt-4 inline-flex min-h-[40px] items-center rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 transition-colors"
                  >
                    Go to Live Match
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-5 py-3 w-20">Rank</th>
                        <th className="px-5 py-3">Fan</th>
                        <th className="px-5 py-3 text-right">Exact Calls</th>
                        <th className="px-5 py-3 text-right">Points</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {entries.map((entry, idx) => {
                        const isMe = currentUserId && String(entry.userId) === String(currentUserId);
                        return (
                          <tr
                            key={entry.userId}
                            className={`transition-colors ${
                              isMe ? 'bg-emerald-50/70' : 'hover:bg-slate-50/80'
                            }`}
                          >
                            <td className="px-5 py-3 font-mono-num font-bold text-slate-700">
                              {idx + 1}
                            </td>
                            <td className="px-5 py-3 font-semibold text-slate-900">
                              {entry.name}
                              {isMe ? (
                                <span className="ml-2 text-xs font-medium text-emerald-800">
                                  (You)
                                </span>
                              ) : null}
                            </td>
                            <td className="px-5 py-3 text-right font-mono-num text-slate-600">
                              {entry.correctCount ?? 0}
                            </td>
                            <td className="px-5 py-3 text-right font-mono-num font-bold text-slate-900">
                              {entry.points}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        ) : (
          <div className="mt-6 space-y-5 animate-page-in">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 rounded-xl bg-slate-200/70 p-1">
                {FORMATS.map((f) => {
                  const active = format === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFormat(f)}
                      className={`min-h-[38px] rounded-lg px-4 py-1.5 text-xs font-semibold transition-all duration-200 ${
                        active
                          ? 'bg-emerald-900 text-white shadow-sm'
                          : 'text-slate-700 hover:text-slate-900'
                      }`}
                    >
                      {f}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-slate-500">
                Illustrative international standings snapshot
              </p>
            </div>

            <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-900 text-xs font-semibold text-slate-300">
                    <tr>
                      <th className="px-5 py-3.5 w-20">Pos</th>
                      <th className="px-5 py-3.5">Team</th>
                      <th className="px-5 py-3.5 text-right">Matches</th>
                      <th className="px-5 py-3.5 text-right">Points</th>
                      <th className="px-5 py-3.5 text-right">Rating</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {teams.map((row, idx) => (
                      <tr
                        key={`${format}-${row.code}`}
                        className={`hover:bg-slate-50 transition-colors animate-rise-in stagger-${Math.min(
                          idx + 1,
                          4
                        )}`}
                      >
                        <td className="px-5 py-3.5 font-mono-num font-bold text-slate-700">
                          {String(row.rank).padStart(2, '0')}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <CountryFlag code={row.code} size="md" />
                            <div>
                              <p className="font-semibold text-slate-900">
                                {TEAM_NAMES[row.code] || row.code}
                              </p>
                              <p className="font-mono-num text-[11px] text-slate-400">{row.code}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono-num text-slate-600">
                          {row.matches}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono-num text-slate-600">
                          {row.points.toLocaleString()}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono-num font-bold text-emerald-900">
                          {row.rating}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>

      <AppBottomNav activeView="rankings" onNavigate={onNavigate} />
    </div>
  );
}
