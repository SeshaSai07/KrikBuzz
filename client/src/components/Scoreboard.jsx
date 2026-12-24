import { RefreshCw } from 'lucide-react';
import { CountryFlag } from './CountryFlag.jsx';

export function getBallBadgeMeta(ball) {
  if (!ball) {
    return { label: '0', title: 'Dot ball', className: 'bg-slate-200 text-slate-700' };
  }
  if (ball.isWicket) {
    return {
      label: 'W',
      title: `Wicket${ball.wicketType ? ` (${ball.wicketType})` : ''}`,
      className: 'bg-red-600 text-white',
    };
  }
  if (!ball.isLegal) {
    const commentary = String(ball.commentary || '').toLowerCase();
    const isNoBall = commentary.includes('no ball') || commentary.includes('no-ball');
    const shortLabel = isNoBall ? 'NB' : 'WD';
    const total = Number(ball.totalRuns ?? Number(ball.runs ?? 0) + Number(ball.extras ?? 0));
    return {
      label: total > 1 ? `${shortLabel}` : shortLabel,
      title: isNoBall ? `No ball (+${total})` : `Wide (+${total})`,
      className: 'bg-purple-700 text-white',
    };
  }
  const runs = Number(ball.runs ?? 0);
  if (runs === 6) {
    return { label: '6', title: 'Six runs', className: 'bg-emerald-600 text-white' };
  }
  if (runs === 4) {
    return { label: '4', title: 'Four runs', className: 'bg-amber-600 text-white' };
  }
  if (runs === 0 && Number(ball.extras ?? 0) === 0) {
    return { label: '·', title: 'Dot ball', className: 'bg-slate-200 text-slate-700' };
  }
  return {
    label: String(ball.totalRuns ?? runs),
    title: `${ball.totalRuns ?? runs} run${(ball.totalRuns ?? runs) === 1 ? '' : 's'}`,
    className: 'bg-slate-800 text-white',
  };
}

const CONNECTION_META = {
  live: {
    label: 'LIVE',
    dot: 'bg-emerald-400',
    text: 'text-emerald-300',
    ring: 'bg-emerald-950/80 border-emerald-700/60',
  },
  connecting: {
    label: 'CONNECTING',
    dot: 'bg-amber-400',
    text: 'text-amber-300',
    ring: 'bg-amber-950/80 border-amber-700/60',
  },
  reconnecting: {
    label: 'RECONNECTING',
    dot: 'bg-amber-400 animate-pulse',
    text: 'text-amber-200',
    ring: 'bg-amber-950/90 border-amber-600/70',
  },
  offline: {
    label: 'OFFLINE',
    dot: 'bg-red-400',
    text: 'text-red-200',
    ring: 'bg-red-950/90 border-red-700/70',
  },
};

export function Scoreboard({
  matches = [],
  activeMatchId = 'demo',
  onSelectMatch,
  scoreboard,
  balls = [],
  connectionStatus = 'connecting',
  onRetry,
  loading = false,
  compact = false,
}) {
  const activeMatch =
    matches.find((m) => (m.matchId ?? m.id) === activeMatchId) ?? matches[0] ?? null;

  const sb = scoreboard ?? activeMatch?.scoreboard ?? {
    innings: 1,
    runs: 0,
    wickets: 0,
    overs: '0.0',
    runRate: 0,
    legalBalls: 0,
  };

  const teamA = activeMatch?.teamA || 'IND';
  const teamB = activeMatch?.teamB || 'AUS';
  const battingTeam = sb.innings === 2 ? teamB : teamA;
  const bowlingTeam = sb.innings === 2 ? teamA : teamB;
  const statusMeta = CONNECTION_META[connectionStatus] ?? CONNECTION_META.connecting;

  // Derive active-cycle balls for the recent over strip and current batter/bowler
  let cycleStart = 0;
  for (let i = 1; i < balls.length; i += 1) {
    if ((balls[i - 1]?.innings ?? 1) === 2 && (balls[i]?.innings ?? 1) === 1) {
      cycleStart = i;
    }
  }
  const activeBalls = cycleStart === 0 ? balls : balls.slice(cycleStart);
  const inningsBalls = activeBalls.filter((b) => (b.innings ?? 1) === sb.innings);
  const recentSix = inningsBalls.slice(-8);
  const latestBall = inningsBalls.length > 0 ? inningsBalls[inningsBalls.length - 1] : null;
  const innings1Balls = activeBalls.filter((b) => (b.innings ?? 1) === 1);
  const firstInningsRuns = innings1Balls.reduce(
    (sum, b) => sum + Number(b.totalRuns ?? Number(b.runs ?? 0) + Number(b.extras ?? 0)),
    0
  );
  const firstInningsWickets = Math.min(
    10,
    innings1Balls.filter((b) => b.isWicket).length
  );

  // Compact sticky strip strictly for mobile (< lg) so total sticky height stays under 15% cap
  if (compact) {
    return (
      <div
        className="flex items-center justify-between gap-3 bg-slate-900 px-4 py-2 text-white border-b border-slate-800"
        aria-live="polite"
        aria-atomic="true"
      >
        <div className="flex items-center gap-2 min-w-0">
          <CountryFlag code={battingTeam} size="sm" />
          <span className="font-display text-lg font-bold tracking-wide text-emerald-300 shrink-0 leading-none">
            {battingTeam}
          </span>
          {loading ? (
            <span className="h-5 w-20 rounded bg-slate-800 animate-pulse" aria-hidden="true" />
          ) : (
            <span className="font-mono-num text-lg font-bold text-white whitespace-nowrap leading-none">
              {sb.runs}/{sb.wickets}
            </span>
          )}
          <span className="font-mono-num text-xs text-slate-300 whitespace-nowrap">
            ({sb.overs})
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="font-mono-num text-xs text-slate-300 hidden min-[370px]:inline whitespace-nowrap">
            CRR {Number(sb.runRate ?? 0).toFixed(2)}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-semibold tracking-wider whitespace-nowrap ${statusMeta.ring} ${statusMeta.text}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} aria-hidden="true" />
            {statusMeta.label}
          </span>
        </div>
      </div>
    );
  }

  return (
    <section
      aria-label="Live match scoreboard"
      className="rounded-2xl bg-slate-900 text-white border border-slate-800 overflow-hidden"
    >
      {/* Top match strip with match switcher and real WS connection indicator */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5 bg-slate-950/60 border-b border-slate-800">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {matches.length > 1 ? (
            <label className="flex items-center gap-2 min-w-0">
              <span className="sr-only">Select match</span>
              <select
                value={activeMatchId}
                onChange={(e) => onSelectMatch?.(e.target.value)}
                className="min-h-[40px] max-w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm font-medium text-white focus:border-emerald-500"
              >
                {matches.map((m) => {
                  const id = m.matchId ?? m.id;
                  return (
                    <option key={id} value={id}>
                      {m.title || `${m.teamA} vs ${m.teamB}`}
                    </option>
                  );
                })}
              </select>
            </label>
          ) : (
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-200 truncate">
                {activeMatch?.title || `${teamA} vs ${teamB} — Live T20`}
              </p>
              <p className="text-xs text-slate-400">
                Innings {sb.innings} · {activeMatch?.oversLimit ?? 20} overs limit
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold tracking-wider whitespace-nowrap ${statusMeta.ring} ${statusMeta.text}`}
          >
            <span className={`h-2 w-2 rounded-full ${statusMeta.dot}`} aria-hidden="true" />
            {statusMeta.label}
          </span>

          {(connectionStatus === 'reconnecting' || connectionStatus === 'offline') && onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          ) : null}
        </div>
      </div>

      {/* Main score hero row */}
      <div className="px-4 py-5 sm:px-6 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/70">
        {loading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading scoreboard">
            <div className="h-4 w-32 rounded bg-slate-800 animate-pulse" />
            <div className="h-12 w-56 rounded bg-slate-800 animate-pulse" />
            <div className="h-4 w-48 rounded bg-slate-800 animate-pulse" />
          </div>
        ) : (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div aria-live="polite" aria-atomic="true">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-300 tracking-wide">
                <CountryFlag code={battingTeam} size="md" />
                <span>{battingTeam} batting</span>
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span className="inline-flex items-center gap-1.5 text-slate-300">
                  <span>vs {bowlingTeam}</span>
                  <CountryFlag code={bowlingTeam} size="sm" />
                </span>
              </div>

              <div className="mt-1 flex items-baseline gap-3">
                <p
                  key={`${sb.innings}-${sb.runs}-${sb.wickets}`}
                  className="font-display text-5xl sm:text-6xl font-bold leading-none tracking-tight text-white tabular-nums animate-score-pop"
                >
                  {sb.runs}
                  <span className="text-slate-400">/</span>
                  {sb.wickets}
                </p>
                <span className="font-mono-num text-xl sm:text-2xl font-semibold text-slate-300">
                  ({sb.overs})
                </span>
              </div>

              {sb.innings === 2 ? (
                <p className="mt-2 text-xs text-slate-300 tabular-nums">
                  {teamA} posted {firstInningsRuns}/{firstInningsWickets} · Target{' '}
                  {firstInningsRuns + 1} (need {Math.max(0, firstInningsRuns + 1 - sb.runs)} runs)
                </p>
              ) : (
                <p className="mt-2 text-xs text-slate-300">
                  {latestBall
                    ? `On strike: ${latestBall.batsman} · Bowling: ${latestBall.bowler}`
                    : 'Waiting for first delivery'}
                </p>
              )}
            </div>

            {/* Key numeric rates */}
            <div className="grid grid-cols-3 gap-4 sm:gap-6 border-t border-slate-800 pt-3 sm:border-t-0 sm:pt-0 shrink-0">
              <div>
                <p className="text-[11px] font-medium text-slate-400">Run Rate</p>
                <p className="font-mono-num text-lg font-bold text-white">
                  {Number(sb.runRate ?? 0).toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-400">Overs</p>
                <p className="font-mono-num text-lg font-bold text-white">
                  {sb.overs}
                  <span className="text-xs font-normal text-slate-400">
                    /{activeMatch?.oversLimit ?? 20}
                  </span>
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-400">Innings</p>
                <p className="font-mono-num text-lg font-bold text-white">
                  {sb.innings === 2 ? '2nd' : '1st'}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Recent deliveries strip (no horizontal scroll on mobile: fits 6 compact badges cleanly) */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 sm:justify-start sm:gap-3 sm:px-6 sm:py-3 bg-slate-950/70 border-t border-slate-800">
        <span className="text-[11px] sm:text-xs font-medium text-slate-400 shrink-0">Recent</span>
        {recentSix.length === 0 ? (
          <span className="text-xs text-slate-500">No deliveries bowled yet</span>
        ) : (
          <div className="flex items-center gap-1.5 sm:gap-2 flex-nowrap">
            {recentSix.map((ball, idx) => {
              const meta = getBallBadgeMeta(ball);
              const hideOnMobile = recentSix.length > 6 && idx < recentSix.length - 6;
              return (
                <span
                  key={ball.seq}
                  title={`Over ${ball.over}.${ball.ballInOver ?? 'x'} — ${meta.title}`}
                  className={`${
                    hideOnMobile ? 'hidden sm:inline-flex' : 'inline-flex'
                  } h-7 w-7 sm:h-8 sm:w-auto sm:min-w-8 items-center justify-center rounded-full sm:px-1.5 font-mono-num text-[11px] sm:text-xs font-bold shrink-0 ${meta.className}`}
                >
                  {meta.label}
                </span>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
