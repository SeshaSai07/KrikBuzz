import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { LIVE_MOMENT_PHOTOS } from '../data/cricketContent.js';
import { CountryFlag } from './CountryFlag.jsx';

function formatRelativeTime(timestamp, nowMs) {
  if (!timestamp) return 'Live';
  const parsed = new Date(timestamp).getTime();
  if (Number.isNaN(parsed)) return 'Recent';
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return `${Math.floor(diffMin / 60)}h ago`;
}

function deliveryOverLabel(ball) {
  if (!ball) return '';
  return ball.isLegal ? `Over ${ball.over}.${ball.ballInOver ?? 1}` : `Over ${ball.over}.x`;
}

export function LiveMomentsGallery({
  balls = [],
  scoreboard,
  teamA = 'IND',
  teamB = 'AUS',
}) {
  const scrollRef = useRef(null);
  const [selectedIndex, setSelectedIndex] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);

  // Bind real latest deliveries from the live WebSocket feed to action frame photography.
  const moments = useMemo(() => {
    const desc = [...balls].sort((a, b) => b.seq - a.seq);
    const latestWicket = desc.find((b) => b.isWicket);
    const latestSix = desc.find((b) => b.runs === 6);
    const latestFour = desc.find((b) => b.runs === 4);
    const latestBall = desc[0] ?? null;

    const sb = scoreboard ?? { runs: 0, wickets: 0, overs: '0.0', runRate: 0, innings: 1 };

    return [
      {
        id: 'moment-latest',
        image: latestWicket && latestBall?.seq === latestWicket.seq
          ? LIVE_MOMENT_PHOTOS.wicket
          : latestSix && latestBall?.seq === latestSix.seq
            ? LIVE_MOMENT_PHOTOS.six
            : LIVE_MOMENT_PHOTOS.celebration,
        tag: latestBall ? `LIVE · ${deliveryOverLabel(latestBall)}` : 'LIVE MATCH',
        title: latestBall
          ? `${latestBall.batsman} faces ${latestBall.bowler}`
          : `${teamA} vs ${teamB} Live Action`,
        caption:
          latestBall?.commentary ||
          `Current score ${sb.runs}/${sb.wickets} in ${sb.overs} overs (CRR ${Number(sb.runRate ?? 0).toFixed(2)}).`,
        timestamp: latestBall?.timestamp || null,
        teams: [teamA, teamB],
        isHot: true,
      },
      {
        id: 'moment-wicket',
        image: LIVE_MOMENT_PHOTOS.wicket,
        tag: latestWicket ? `WICKET · ${deliveryOverLabel(latestWicket)}` : 'WICKET WATCH',
        title: latestWicket
          ? `${latestWicket.batsman} dismissed (${latestWicket.wicketType || 'out'})`
          : 'Bowlers hunting breakthroughs',
        caption:
          latestWicket?.commentary ||
          `${sb.wickets} wicket${sb.wickets === 1 ? '' : 's'} fallen so far in innings ${sb.innings}.`,
        timestamp: latestWicket?.timestamp || null,
        teams: [teamA, teamB],
        isHot: Boolean(latestWicket),
      },
      {
        id: 'moment-six',
        image: LIVE_MOMENT_PHOTOS.six,
        tag: latestSix ? `SIX · ${deliveryOverLabel(latestSix)}` : 'BIG HITTERS',
        title: latestSix
          ? `${latestSix.batsman} clears the ropes off ${latestSix.bowler}`
          : 'Waiting for the next maximum',
        caption:
          latestSix?.commentary ||
          'Powerplay and death-over sixes will highlight immediately here.',
        timestamp: latestSix?.timestamp || null,
        teams: [teamA, teamB],
        isHot: Boolean(latestSix),
      },
      {
        id: 'moment-fielding',
        image: LIVE_MOMENT_PHOTOS.fielding,
        tag: latestFour ? `FOUR · ${deliveryOverLabel(latestFour)}` : 'BOUNDARY PATROL',
        title: latestFour
          ? `${latestFour.batsman} finds the gap off ${latestFour.bowler}`
          : 'Tight outfielding near the rope',
        caption:
          latestFour?.commentary ||
          'Fielders saving crucial runs around the boundary during live play.',
        timestamp: latestFour?.timestamp || null,
        teams: [teamA, teamB],
        isHot: Boolean(latestFour),
      },
      {
        id: 'moment-crowd',
        image: LIVE_MOMENT_PHOTOS.crowd,
        tag: 'STADIUM ATMOSPHERE',
        title: `Match Momentum · ${sb.runs}/${sb.wickets} (${sb.overs})`,
        caption: `Fans reacting live across ${balls.length} recorded deliver${
          balls.length === 1 ? 'y' : 'ies'
        } at a run rate of ${Number(sb.runRate ?? 0).toFixed(2)}.`,
        timestamp: latestBall?.timestamp || null,
        teams: [teamA, teamB],
        isHot: false,
      },
    ];
  }, [balls, scoreboard, teamA, teamB]);

  useEffect(() => {
    if (selectedIndex === null) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') setSelectedIndex(null);
      if (e.key === 'ArrowRight') {
        setSelectedIndex((prev) => (prev === null ? null : (prev + 1) % moments.length));
      }
      if (e.key === 'ArrowLeft') {
        setSelectedIndex((prev) =>
          prev === null ? null : (prev - 1 + moments.length) % moments.length
        );
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedIndex, moments.length]);

  function scrollByDir(dir) {
    scrollRef.current?.scrollBy({ left: dir * 320, behavior: 'smooth' });
  }

  const activePhoto = selectedIndex !== null ? moments[selectedIndex] : null;

  return (
    <section aria-label="Live and recent match photos" className="space-y-3.5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Live Action &amp; Recent Photos
          </h2>
          <p className="text-xs sm:text-sm text-slate-600">
            Action frames synced with the latest wickets, boundaries, and stadium moments
          </p>
        </div>

        <div className="hidden sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => scrollByDir(-1)}
            aria-label="Scroll photos left"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollByDir(1)}
            aria-label="Scroll photos right"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="no-scrollbar flex gap-4 overflow-x-auto snap-x snap-mandatory pb-2"
      >
        {moments.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSelectedIndex(idx)}
            className="snap-start shrink-0 w-[268px] sm:w-[300px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 text-left group relative"
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden">
              <img
                src={item.image}
                alt={item.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/30 to-transparent" />

              <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-bold tracking-wider ${
                    item.tag.startsWith('WICKET')
                      ? 'bg-red-600 text-white'
                      : item.tag.startsWith('SIX')
                        ? 'bg-emerald-600 text-white'
                        : item.tag.startsWith('FOUR')
                          ? 'bg-amber-600 text-white'
                          : item.tag.startsWith('LIVE')
                            ? 'bg-slate-950/80 text-emerald-300 border border-emerald-400/40'
                            : 'bg-slate-950/75 text-white'
                  }`}
                >
                  {item.tag}
                </span>
                <span className="font-mono-num text-[10px] font-medium text-white/90 bg-slate-950/60 px-1.5 py-0.5 rounded">
                  {formatRelativeTime(item.timestamp, nowMs)}
                </span>
              </div>

              <div className="absolute bottom-3 left-3 right-3 text-white">
                <div className="flex items-center gap-1.5 mb-1">
                  <CountryFlag code={item.teams[0]} size="sm" />
                  <span className="text-[10px] font-semibold text-white/80">vs</span>
                  <CountryFlag code={item.teams[1]} size="sm" />
                </div>
                <p className="text-sm font-bold leading-snug line-clamp-1">{item.title}</p>
                <p className="mt-0.5 text-[11px] text-slate-200/90 line-clamp-2 leading-snug">
                  {item.caption}
                </p>
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* Lightbox photo viewer */}
      {activePhoto ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="lightbox-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedIndex(null);
          }}
        >
          <div className="relative w-full max-w-3xl rounded-2xl overflow-hidden bg-slate-900 border border-slate-700 text-white">
            <div className="relative aspect-[4/3] sm:aspect-[16/10] bg-slate-950">
              <img
                src={activePhoto.image}
                alt={activePhoto.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setSelectedIndex(null)}
                aria-label="Close photo viewer"
                className="absolute top-3 right-3 inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/75 text-white hover:bg-slate-950"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() =>
                  setSelectedIndex((prev) => (prev - 1 + moments.length) % moments.length)
                }
                aria-label="Previous photo"
                className="absolute left-3 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/70 text-white hover:bg-slate-950"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setSelectedIndex((prev) => (prev + 1) % moments.length)}
                aria-label="Next photo"
                className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/70 text-white hover:bg-slate-950"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 sm:p-5 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-emerald-300">{activePhoto.tag}</span>
                <span className="font-mono-num text-slate-400">
                  {formatRelativeTime(activePhoto.timestamp, nowMs)} · {selectedIndex + 1}/
                  {moments.length}
                </span>
              </div>
              <h3 id="lightbox-title" className="font-display text-2xl font-bold leading-tight">
                {activePhoto.title}
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">{activePhoto.caption}</p>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
