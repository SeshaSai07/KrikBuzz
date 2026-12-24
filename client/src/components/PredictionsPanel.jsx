import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Lock } from 'lucide-react';
import { api } from '../services/api.js';

const BUCKETS = [
  { id: '0-5', label: '0–5 runs', hint: 'Tight over / wicket' },
  { id: '6-10', label: '6–10 runs', hint: 'Steady scoring' },
  { id: '11+', label: '11+ runs', hint: 'Big hitting over' },
];

const BUCKET_INDEX = { '0-5': 0, '6-10': 1, '11+': 2 };

function bucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

function pointsForBuckets(predicted, actual) {
  const diff = Math.abs((BUCKET_INDEX[predicted] ?? 0) - (BUCKET_INDEX[actual] ?? 0));
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

function storageKey(matchId, userId) {
  return `krikbuzz_preds_${matchId}_${userId}`;
}

function loadSavedPredictions(matchId, userId) {
  if (!userId) return [];
  try {
    const raw = window.localStorage.getItem(storageKey(matchId, userId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePredictions(matchId, userId, items) {
  if (!userId) return;
  try {
    window.localStorage.setItem(storageKey(matchId, userId), JSON.stringify(items.slice(-25)));
  } catch {
    // Ignore storage quota errors
  }
}

export function PredictionsPanel({
  matchId,
  scoreboard,
  balls = [],
  oversLimit = 20,
  user,
  token,
  isAuthenticated,
  onRequireAuth,
}) {
  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [targetOver, setTargetOver] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [savedPreds, setSavedPreds] = useState(() =>
    loadSavedPredictions(matchId, user?.id)
  );

  useEffect(() => {
    setSavedPreds(loadSavedPredictions(matchId, user?.id));
    setError('');
    setNotice('');
  }, [matchId, user?.id]);

  // Active match cycle balls mirror server scoreboard/locking rules.
  const { activeBalls, currentInnings, currentOver, hasOverStarted } = useMemo(() => {
    let cycleStart = 0;
    for (let i = 1; i < balls.length; i += 1) {
      if ((balls[i - 1]?.innings ?? 1) === 2 && (balls[i]?.innings ?? 1) === 1) {
        cycleStart = i;
      }
    }
    const active = cycleStart === 0 ? balls : balls.slice(cycleStart);
    const inn = scoreboard?.innings === 2 ? 2 : 1;
    const curOver = Number(scoreboard?.currentOver ?? 0);
    const started = active.some((b) => (b.innings ?? 1) === inn && Number(b.over) === curOver);
    return { activeBalls: active, currentInnings: inn, currentOver: curOver, hasOverStarted: started };
  }, [balls, scoreboard]);

  const nextUnlockedOver = Math.min(oversLimit - 1, currentOver + (hasOverStarted ? 1 : 0));

  useEffect(() => {
    setTargetOver((prev) => {
      if (prev < nextUnlockedOver || prev >= oversLimit) {
        return nextUnlockedOver;
      }
      return prev;
    });
  }, [nextUnlockedOver, oversLimit]);

  const isTargetLocked =
    targetOver < currentOver || (targetOver === currentOver && hasOverStarted);
  const inningsComplete = currentOver >= oversLimit;

  const existingForTarget = savedPreds.find(
    (p) => p.innings === currentInnings && p.over === targetOver
  );

  const overOptions = useMemo(() => {
    const start = Math.max(0, currentOver);
    const end = Math.min(oversLimit, start + 5);
    const list = [];
    for (let o = start; o < end; o += 1) {
      list.push(o);
    }
    return list;
  }, [currentOver, oversLimit]);

  // Compute live outcome feedback for saved predictions once overs complete.
  const evaluatedPredictions = useMemo(() => {
    return [...savedPreds]
      .sort((a, b) => b.innings - a.innings || b.over - a.over)
      .slice(0, 6)
      .map((pred) => {
        const overBalls = activeBalls.filter(
          (b) => (b.innings ?? 1) === pred.innings && Number(b.over) === pred.over
        );
        const legalCount = overBalls.filter((b) => b.isLegal).length;
        const totalRuns = overBalls.reduce(
          (sum, b) => sum + Number(b.totalRuns ?? Number(b.runs ?? 0) + Number(b.extras ?? 0)),
          0
        );
        const completed = legalCount >= 6 || pred.innings < currentInnings || pred.over < currentOver;
        if (!completed || overBalls.length === 0) {
          return { ...pred, completed: false, totalRuns, actualBucket: null, points: null };
        }
        const actualBucket = bucketForRuns(totalRuns);
        return {
          ...pred,
          completed: true,
          totalRuns,
          actualBucket,
          points: pointsForBuckets(pred.bucket, actualBucket),
        };
      });
  }, [savedPreds, activeBalls, currentInnings, currentOver]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!isAuthenticated) {
      onRequireAuth?.();
      return;
    }
    if (isTargetLocked || existingForTarget || inningsComplete) return;

    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const res = await api.submitPrediction(
        matchId,
        { innings: currentInnings, over: targetOver, bucket: selectedBucket },
        token
      );
      const entry = {
        id: res?.prediction?.id || `${currentInnings}-${targetOver}`,
        innings: currentInnings,
        over: targetOver,
        bucket: selectedBucket,
        submittedAt: new Date().toISOString(),
      };
      const updated = [...savedPreds.filter((p) => !(p.innings === currentInnings && p.over === targetOver)), entry];
      setSavedPreds(updated);
      savePredictions(matchId, user?.id, updated);
      setNotice(`Locked "${selectedBucket}" for innings ${currentInnings}, over ${targetOver + 1}.`);
    } catch (err) {
      setError(err?.message || 'Could not submit prediction.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Predict the Over</h2>
          <p className="text-xs text-slate-500">
            10 pts exact · 3 pts adjacent · 0 pts miss. Locks on first delivery.
          </p>
        </div>
        <span className="font-mono-num text-xs font-semibold text-slate-600 whitespace-nowrap">
          Inn {currentInnings}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <span className="block text-xs font-medium text-slate-700 mb-2">Choose over</span>
          {overOptions.length === 0 ? (
            <p className="text-xs text-slate-500">All overs in this innings have been bowled.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {overOptions.map((overIdx) => {
                const locked =
                  overIdx < currentOver || (overIdx === currentOver && hasOverStarted);
                const selected = overIdx === targetOver;
                const alreadyPredicted = savedPreds.some(
                  (p) => p.innings === currentInnings && p.over === overIdx
                );
                return (
                  <button
                    key={overIdx}
                    type="button"
                    onClick={() => {
                      setTargetOver(overIdx);
                      setError('');
                      setNotice('');
                    }}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono-num text-xs font-semibold transition-colors whitespace-nowrap ${
                      selected
                        ? 'border-emerald-800 bg-emerald-800 text-white'
                        : locked
                          ? 'border-slate-200 bg-slate-100 text-slate-500'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
                    }`}
                  >
                    {locked ? <Lock className="h-3 w-3" aria-hidden="true" /> : null}
                    {alreadyPredicted && !locked ? (
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    ) : null}
                    Over {overIdx + 1}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <fieldset disabled={isTargetLocked || Boolean(existingForTarget) || inningsComplete}>
          <legend className="block text-xs font-medium text-slate-700 mb-2">
            Total runs in over {targetOver + 1} (including extras)
          </legend>
          <div className="grid grid-cols-3 gap-2">
            {BUCKETS.map((bucket) => {
              const active = selectedBucket === bucket.id;
              return (
                <button
                  key={bucket.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedBucket(bucket.id)}
                  className={`flex min-h-[60px] flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-center transition-colors disabled:opacity-60 ${
                    active
                      ? 'border-emerald-800 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
                  }`}
                >
                  <span className="font-mono-num text-sm font-bold">{bucket.label}</span>
                  <span className="mt-0.5 text-[11px] text-slate-500 leading-tight">
                    {bucket.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {isTargetLocked ? (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-900">
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            Over {targetOver + 1} has started — predictions are locked.
          </div>
        ) : existingForTarget ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            Already predicted <span className="font-mono-num font-bold">{existingForTarget.bucket}</span> for over {targetOver + 1}.
          </div>
        ) : null}

        {notice ? (
          <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
            {notice}
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
            {error}
          </p>
        ) : null}

        {isAuthenticated ? (
          <button
            type="submit"
            disabled={submitting || isTargetLocked || Boolean(existingForTarget) || inningsComplete}
            className="w-full min-h-[44px] rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:bg-slate-300 disabled:text-slate-600 transition-colors"
          >
            {submitting
              ? 'Submitting...'
              : existingForTarget
                ? 'Prediction Submitted'
                : isTargetLocked
                  ? 'Over Locked'
                  : `Submit ${selectedBucket} for Over ${targetOver + 1}`}
          </button>
        ) : (
          <button
            type="button"
            onClick={onRequireAuth}
            className="w-full min-h-[44px] rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
          >
            Sign in to predict
          </button>
        )}
      </form>

      {/* Recent submitted predictions with live scoring feedback */}
      <div className="border-t border-slate-200 pt-4">
        <h3 className="text-xs font-semibold text-slate-700 mb-2">Your recent picks</h3>
        {evaluatedPredictions.length === 0 ? (
          <p className="text-xs text-slate-500">
            Pick a run bucket before the next over begins to earn leaderboard points.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
            {evaluatedPredictions.map((pred) => (
              <li
                key={`${pred.innings}-${pred.over}`}
                className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs bg-white"
              >
                <div className="min-w-0">
                  <span className="font-medium text-slate-900">
                    Inn {pred.innings} · Over {pred.over + 1}
                  </span>
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                  <span className="font-mono-num font-semibold text-slate-700">
                    Pick {pred.bucket}
                  </span>
                </div>

                {pred.completed ? (
                  <span
                    className={`font-mono-num font-bold whitespace-nowrap ${
                      pred.points === 10
                        ? 'text-emerald-700'
                        : pred.points === 3
                          ? 'text-amber-700'
                          : 'text-slate-500'
                    }`}
                  >
                    {pred.totalRuns}r · +{pred.points} pts
                  </span>
                ) : (
                  <span className="text-slate-500 whitespace-nowrap">Pending</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
