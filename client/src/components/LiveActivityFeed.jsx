import { useEffect, useMemo, useState } from 'react';
import { MessageSquare, Sparkles, Trophy, Zap } from 'lucide-react';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'ai', label: 'AI Pulse' },
  { id: 'boundary', label: 'Boundaries' },
  { id: 'wicket', label: 'Wickets' },
  { id: 'chat', label: 'Chat' },
];

function relativeTime(timestamp, nowMs) {
  if (!timestamp) return '';
  const ms = new Date(timestamp).getTime();
  if (Number.isNaN(ms)) return '';
  const sec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (sec < 10) return 'Just now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ago`;
}

export function LiveActivityFeed({ balls = [], chatMessages = [], leaderboard = [], liveUpdates = [] }) {
  const [filter, setFilter] = useState('all');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);

  const momentum = useMemo(() => {
    const lastSix = balls.slice(-6);
    const runsLastSix = lastSix.reduce(
      (sum, b) => sum + Number(b.totalRuns ?? Number(b.runs ?? 0) + Number(b.extras ?? 0)),
      0
    );
    const fours = balls.filter((b) => b.runs === 4).length;
    const sixes = balls.filter((b) => b.runs === 6).length;
    const wickets = balls.filter((b) => b.isWicket).length;
    return { runsLastSix, fours, sixes, wickets };
  }, [balls]);

  const activities = useMemo(() => {
    const items = [];

    for (const ball of balls.slice(-24)) {
      let category = 'ball';
      let badge = ball.isLegal ? String(ball.totalRuns) : 'EX';
      let badgeClass = 'bg-slate-200 text-slate-800';
      let title = `${ball.batsman} vs ${ball.bowler}`;

      if (ball.isWicket) {
        category = 'wicket';
        badge = 'W';
        badgeClass = 'bg-red-600 text-white';
        title = `Wicket! ${ball.batsman} (${ball.wicketType || 'out'})`;
      } else if (ball.runs === 6) {
        category = 'boundary';
        badge = '6';
        badgeClass = 'bg-emerald-600 text-white';
        title = `Six by ${ball.batsman} off ${ball.bowler}`;
      } else if (ball.runs === 4) {
        category = 'boundary';
        badge = '4';
        badgeClass = 'bg-amber-600 text-white';
        title = `Four by ${ball.batsman} off ${ball.bowler}`;
      } else if (!ball.isLegal) {
        badgeClass = 'bg-purple-700 text-white';
        title = `Extra (+${ball.totalRuns}) from ${ball.bowler}`;
      } else if (ball.isLegal && ball.ballInOver === 6) {
        title = `End of over ${Number(ball.over) + 1}`;
      }

      items.push({
        id: `ball-${ball.seq}`,
        category,
        badge,
        badgeClass,
        title,
        subtitle: ball.commentary || `Over ${ball.over}.${ball.ballInOver ?? 'x'}`,
        timestamp: ball.timestamp,
        sortTime: new Date(ball.timestamp || 0).getTime() || ball.seq,
      });
    }

    for (const msg of chatMessages.slice(-15)) {
      items.push({
        id: `chat-${msg.id}`,
        category: 'chat',
        icon: 'chat',
        badgeClass: 'bg-emerald-100 text-emerald-900',
        title: `${msg.userName} in fan chat`,
        subtitle: msg.text,
        timestamp: msg.createdAt,
        sortTime: new Date(msg.createdAt || 0).getTime(),
      });
    }

    if (leaderboard.length > 0) {
      const leader = leaderboard[0];
      items.push({
        id: `leader-${leader.userId}-${leader.points}`,
        category: 'leaderboard',
        icon: 'trophy',
        badgeClass: 'bg-amber-100 text-amber-900',
        title: `${leader.name} leads predictions`,
        subtitle: `${leader.points} pts · ${leader.correctCount ?? 0} exact over call${
          leader.correctCount === 1 ? '' : 's'
        }`,
        timestamp: null,
        sortTime: Date.now() - 1000,
      });
    }

    for (const u of liveUpdates.slice(0, 6)) {
      items.push({
        id: `ai-${u.id}`,
        category: 'ai',
        icon: 'ai',
        badgeClass: 'bg-emerald-900 text-emerald-200',
        title: u.headline || 'Live Match Pulse',
        subtitle: `${u.momentumTag || 'Pulse'} · ${u.scoreSnapshot || ''} — ${u.summary || ''}`,
        timestamp: u.createdAt,
        sortTime: new Date(u.createdAt || 0).getTime(),
      });
    }

    return items
      .filter((item) => {
        if (filter === 'all') return true;
        return item.category === filter;
      })
      .sort((a, b) => b.sortTime - a.sortTime)
      .slice(0, 14);
  }, [balls, chatMessages, leaderboard, liveUpdates, filter]);

  return (
    <section
      aria-label="Live activities happening right now"
      className="rounded-2xl border border-slate-200 bg-white overflow-hidden"
    >
      <div className="px-4 py-4 sm:px-5 border-b border-slate-200 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">Happening Right Now</h2>
          <p className="text-xs text-slate-500">
            Real-time stream of wickets, boundaries, fan reactions, and leaderboard shifts
          </p>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(f.id)}
                className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live momentum stats strip */}
      <div className="grid grid-cols-3 divide-x divide-slate-200 bg-slate-50 border-b border-slate-200">
        <div className="px-3 py-2.5 sm:px-5">
          <p className="text-[11px] font-medium text-slate-500">Last 6 Balls</p>
          <p className="font-mono-num text-lg font-bold text-slate-900">
            {momentum.runsLastSix} <span className="text-xs font-normal text-slate-500">runs</span>
          </p>
        </div>
        <div className="px-3 py-2.5 sm:px-5">
          <p className="text-[11px] font-medium text-slate-500">Boundaries</p>
          <p className="font-mono-num text-lg font-bold text-slate-900">
            {momentum.fours}×4 <span className="text-slate-300">/</span> {momentum.sixes}×6
          </p>
        </div>
        <div className="px-3 py-2.5 sm:px-5">
          <p className="text-[11px] font-medium text-slate-500">Wickets</p>
          <p className="font-mono-num text-lg font-bold text-red-700">{momentum.wickets}</p>
        </div>
      </div>

      {activities.length === 0 ? (
        <div className="px-4 py-10 text-center">
          <Zap className="mx-auto h-5 w-5 text-slate-400" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-slate-700">No matching activity yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Live deliveries and fan messages will stream here automatically.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto" aria-live="polite">
          {activities.map((item) => (
            <li
              key={item.id}
              className="flex items-start gap-3 px-4 py-3 sm:px-5 hover:bg-slate-50/80 transition-colors"
            >
              <span
                className={`inline-flex h-8 w-8 items-center justify-center rounded-full font-mono-num text-xs font-bold shrink-0 ${item.badgeClass}`}
                aria-hidden="true"
              >
                {item.icon === 'chat' ? (
                  <MessageSquare className="h-3.5 w-3.5" />
                ) : item.icon === 'trophy' ? (
                  <Trophy className="h-3.5 w-3.5" />
                ) : item.icon === 'ai' ? (
                  <Sparkles className="h-3.5 w-3.5" />
                ) : (
                  item.badge
                )}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900 truncate">{item.title}</p>
                  {item.timestamp ? (
                    <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                      {relativeTime(item.timestamp, nowMs)}
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 text-xs text-slate-600 line-clamp-2 leading-snug">
                  {item.subtitle}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
