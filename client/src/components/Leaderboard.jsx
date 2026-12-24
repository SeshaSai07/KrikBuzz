import { RefreshCw } from 'lucide-react';

export function Leaderboard({
  entries = [],
  currentUserId = '',
  loading = false,
  error = '',
  onRefresh,
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Leaderboard</h2>
          <p className="text-xs text-slate-500">
            Updates automatically when an over finishes.
          </p>
        </div>

        {onRefresh ? (
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors"
            aria-label="Refresh leaderboard"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        ) : null}
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
        >
          {error}
        </div>
      ) : null}

      {loading && entries.length === 0 ? (
        <div className="space-y-2" aria-busy="true" aria-label="Loading leaderboard">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="h-12 rounded-xl bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-10 text-center">
          <p className="text-sm font-medium text-slate-700">No scored predictions yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Submit an over prediction before play starts to claim the top spot.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 pl-3 pr-2 w-12">Rank</th>
                <th className="py-2.5 px-2">Fan</th>
                <th className="py-2.5 px-2 text-right">Exact</th>
                <th className="py-2.5 pl-2 pr-3 text-right">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {entries.map((entry, idx) => {
                const isSelf = currentUserId && String(entry.userId) === String(currentUserId);
                return (
                  <tr
                    key={entry.userId || `${entry.name}-${idx}`}
                    className={isSelf ? 'bg-emerald-50/70' : 'hover:bg-slate-50/70'}
                  >
                    <td className="py-3 pl-3 pr-2 font-mono-num text-sm font-bold text-slate-600">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-2 text-sm font-medium text-slate-900 truncate max-w-[160px]">
                      {entry.name || 'Fan'}
                      {isSelf ? (
                        <span className="ml-1.5 text-xs font-semibold text-emerald-800">
                          (You)
                        </span>
                      ) : null}
                    </td>
                    <td className="py-3 px-2 text-right font-mono-num text-sm text-slate-600">
                      {entry.correctCount ?? 0}
                    </td>
                    <td className="py-3 pl-2 pr-3 text-right font-mono-num text-sm font-bold text-slate-900">
                      {entry.points ?? 0}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
