import { getBallBadgeMeta } from './Scoreboard.jsx';

function formatDeliveryOver(ball) {
  const overNum = Number(ball.over ?? 0);
  if (!ball.isLegal) {
    return `${overNum}.x`;
  }
  return `${overNum}.${ball.ballInOver ?? 1}`;
}

export function BallFeed({
  balls = [],
  loading = false,
  error = '',
  onRetry,
  replayedCount = 0,
}) {
  // Maintain ascending-seq source integrity, render reverse-chronological for live viewing.
  const orderedReverse = [...balls].sort((a, b) => b.seq - a.seq);

  return (
    <section
      aria-label="Ball-by-ball commentary feed"
      className="rounded-2xl bg-white border border-slate-200 overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5 border-b border-slate-200">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Live Commentary</h2>
          <p className="text-xs text-slate-500">
            {balls.length === 0
              ? 'Waiting for deliveries'
              : `${balls.length} deliver${balls.length === 1 ? 'y' : 'ies'} recorded`}
            {replayedCount > 0 ? ` · ${replayedCount} replayed after reconnect` : ''}
          </p>
        </div>
        {error && onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[36px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Sync feed
          </button>
        ) : null}
      </div>

      {error ? (
        <div
          role="alert"
          className="mx-4 mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
        >
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="divide-y divide-slate-100" aria-busy="true" aria-label="Loading commentary">
          {[1, 2, 3, 4, 5].map((item) => (
            <div key={item} className="flex items-start gap-3 px-4 py-4 sm:px-5">
              <div className="h-9 w-9 rounded-full bg-slate-200 animate-pulse shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-36 rounded bg-slate-200 animate-pulse" />
                <div className="h-4 w-full rounded bg-slate-100 animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : orderedReverse.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-700">No deliveries yet</p>
          <p className="mt-1 text-xs text-slate-500">
            New balls will appear here instantly as soon as play starts.
          </p>
        </div>
      ) : (
        <ol className="divide-y divide-slate-100 max-h-[600px] lg:max-h-[640px] overflow-y-auto">
          {orderedReverse.map((ball, index) => {
            const badge = getBallBadgeMeta(ball);
            const isOverEnd =
              ball.isLegal && Number(ball.ballInOver) === 6;

            return (
              <li
                key={ball.seq}
                className={`px-4 py-3.5 sm:px-5 transition-colors ${
                  index === 0 ? 'bg-emerald-50/40' : 'bg-white hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-start gap-3">
                  {/* Over number & high-contrast outcome badge */}
                  <div className="flex flex-col items-center gap-1 w-11 shrink-0">
                    <span className="font-mono-num text-xs font-semibold text-slate-600">
                      {formatDeliveryOver(ball)}
                    </span>
                    <span
                      title={badge.title}
                      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full px-1.5 font-mono-num text-xs font-bold ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  {/* Delivery description and non-blocking AI commentary line */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-semibold text-slate-900">
                        {ball.bowler} to {ball.batsman}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Innings {ball.innings}</span>
                      {!ball.isLegal ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-purple-700">
                            Extra (+{ball.totalRuns})
                          </span>
                        </>
                      ) : null}
                      {ball.isWicket ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-red-700">
                            Wicket ({ball.wicketType || 'out'})
                          </span>
                        </>
                      ) : null}
                      {isOverEnd ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-emerald-800">
                            End of over {Number(ball.over) + 1}
                          </span>
                        </>
                      ) : null}
                    </div>

                    <p className="mt-1 text-sm leading-relaxed text-slate-800 break-words">
                      {ball.commentary || badge.title}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
