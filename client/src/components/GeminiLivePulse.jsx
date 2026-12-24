import { useEffect, useState } from 'react';
import { AlertCircle, Clock, Radio, RefreshCw, Sparkles } from 'lucide-react';
import { api } from '../services/api.js';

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

function triggerLabel(trigger) {
  switch (trigger) {
    case 'wicket':
      return 'Wicket flash';
    case 'six':
      return 'Six reaction';
    case 'over_complete':
      return 'Over wrap';
    default:
      return 'Live desk';
  }
}

export function GeminiLivePulse({
  matchId,
  updates = [],
  chatMessages = [],
  geminiConfigured = null,
  geminiModel = 'gemini-helium',
  onUpdateGenerated,
  onConfiguredChange,
  token = '',
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cooldownSec, setCooldownSec] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (cooldownSec <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSec]);

  async function handleGenerate() {
    if (loading || cooldownSec > 0) return;
    setLoading(true);
    setError('');
    try {
      const recentChat = chatMessages.slice(-5).map((m) => ({
        userName: m.userName,
        text: m.text,
      }));
      const res = await api.generateLiveUpdate(matchId, { recentChat }, token);
      if (typeof res?.geminiConfigured === 'boolean') {
        onConfiguredChange?.(res.geminiConfigured);
      }
      if (res?.update) {
        onUpdateGenerated?.(res.update, res.updates);
      }
      setCooldownSec(4);
    } catch (err) {
      if (err?.data?.code === 'GEMINI_KEY_MISSING' || err?.status === 503) {
        onConfiguredChange?.(false);
      }
      if (err?.status === 429 && err?.retryAfter) {
        setCooldownSec(err.retryAfter);
      }
      setError(err?.message || 'Unable to generate a live Gemini update right now.');
    } finally {
      setLoading(false);
    }
  }

  const latest = updates[0] ?? null;
  const previous = updates.slice(1, 5);

  return (
    <section
      id="gemini-pulse"
      aria-label="Gemini live match updates"
      className="rounded-2xl border border-emerald-200 bg-white overflow-hidden scroll-mt-20"
    >
      <div className="px-4 py-4 sm:px-5 bg-emerald-950 text-white flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-300 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold tracking-tight text-white">
              Live Match Pulse
            </h2>
            <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 font-mono-num text-[11px] font-medium text-emerald-200">
              {geminiModel}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-emerald-100/80">
            Real-time match briefings grounded strictly in live ball-by-ball play and fan reactions
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleGenerate()}
          disabled={loading || cooldownSec > 0}
          className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-bold text-emerald-950 hover:bg-emerald-50 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          {loading
            ? 'Generating...'
            : cooldownSec > 0
              ? `Ready in ${cooldownSec}s`
              : 'Generate Live Update'}
        </button>
      </div>

      {/* Inline error / missing-key state */}
      {error ? (
        <div
          role="alert"
          className="mx-4 mt-4 sm:mx-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-950"
        >
          <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold">Live briefing unavailable</p>
            <p className="mt-0.5 text-amber-900/90 leading-relaxed">{error}</p>
          </div>
        </div>
      ) : null}

      {/* Content area */}
      <div className="p-4 sm:p-5">
        {loading && !latest ? (
          <div className="space-y-3 animate-pulse" aria-hidden="true">
            <div className="h-5 w-2/3 rounded bg-slate-200" />
            <div className="h-4 w-full rounded bg-slate-100" />
            <div className="h-4 w-5/6 rounded bg-slate-100" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
              <div className="h-12 rounded-lg bg-slate-100" />
              <div className="h-12 rounded-lg bg-slate-100" />
              <div className="h-12 rounded-lg bg-slate-100" />
            </div>
          </div>
        ) : latest ? (
          <div className="space-y-4">
            <article className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-800 px-2 py-0.5 text-[11px] font-semibold text-white">
                    <Radio className="h-3 w-3" aria-hidden="true" />
                    {latest.momentumTag}
                  </span>
                  <span className="font-mono-num text-xs font-semibold text-slate-700">
                    {latest.scoreSnapshot}
                  </span>
                  <span className="text-[11px] text-slate-500">· {triggerLabel(latest.trigger)}</span>
                </div>
                <span className="inline-flex items-center gap-1 font-mono-num text-[11px] text-slate-500">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {relativeTime(latest.createdAt, nowMs)}
                </span>
              </div>

              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                  {latest.headline}
                </h3>
                <p className="mt-1.5 text-sm text-slate-700 leading-relaxed">{latest.summary}</p>
              </div>

              {Array.isArray(latest.keyHighlights) && latest.keyHighlights.length > 0 ? (
                <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {latest.keyHighlights.map((item, idx) => (
                    <li
                      key={`${latest.id}-hl-${idx}`}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 leading-snug"
                    >
                      {item}
                    </li>
                  ))}
                </ul>
              ) : null}

              {latest.tacticalNote ? (
                <p className="border-t border-slate-200 pt-2.5 text-xs text-slate-600">
                  <strong className="font-semibold text-slate-800">Tactical note:</strong>{' '}
                  {latest.tacticalNote}
                </p>
              ) : null}
            </article>

            {previous.length > 0 ? (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Recent Briefings
                </p>
                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {previous.map((item) => (
                    <li
                      key={item.id}
                      className="px-3.5 py-2.5 bg-white hover:bg-slate-50 transition-colors flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {item.headline}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 line-clamp-1">
                          {item.momentumTag} · {item.scoreSnapshot} · {item.summary}
                        </p>
                      </div>
                      <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                        {relativeTime(item.createdAt, nowMs)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="py-6 text-center space-y-2">
            <Sparkles className="mx-auto h-5 w-5 text-emerald-700" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-900">
              {geminiConfigured === false
                ? 'Waiting for GEMINI_API_KEY configuration'
                : 'Ready to summarize live play'}
            </p>
            <p className="mx-auto max-w-md text-xs text-slate-500 leading-relaxed">
              {geminiConfigured === false
                ? 'Set GEMINI_API_KEY in Settings > Secrets so the server can automatically publish live briefings on wickets, sixes, and completed overs.'
                : 'Click "Generate Live Update" above for an instant briefing, or wait for the next wicket, six, or completed over.'}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
