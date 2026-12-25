import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FileText, ShieldCheck } from 'lucide-react';

function formatSummaryTime(iso) {
  if (!iso) return '';
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function normalizeHighlights(rawHighlights) {
  if (!Array.isArray(rawHighlights)) return [];
  return rawHighlights
    .map((item) => String(item ?? '').trim())
    .filter(Boolean)
    .slice(0, 3);
}

/**
 * G2: AI Innings Summary Card.
 * Consumes summary records from `GET /api/matches/:id/summary` and WS `{ type: "summary", innings, summary, highlights }`.
 * Renders an empty in-progress state before an innings concludes, and exactly up to 3 grounded bullet highlights once complete.
 */
export function SummaryCard({ summaries = [], loading = false, currentInnings = 1 }) {
  const orderedSummaries = useMemo(() => {
    if (!Array.isArray(summaries)) return [];
    const byInnings = new Map();
    for (const item of summaries) {
      if (!item || typeof item !== 'object') continue;
      const inningsNum = Number(item.innings) === 2 ? 2 : 1;
      const text = String(item.summary ?? '').trim();
      if (!text) continue;
      byInnings.set(inningsNum, {
        innings: inningsNum,
        summary: text,
        highlights: normalizeHighlights(item.highlights),
        scoreSnapshot: item.scoreSnapshot ? String(item.scoreSnapshot) : '',
        createdAt: item.createdAt || '',
        source: item.source || 'grounded',
      });
    }
    return [...byInnings.values()].sort((a, b) => b.innings - a.innings);
  }, [summaries]);

  const [selectedInnings, setSelectedInnings] = useState(null);

  useEffect(() => {
    if (orderedSummaries.length === 0) {
      setSelectedInnings(null);
      return;
    }
    setSelectedInnings((prev) =>
      orderedSummaries.some((s) => s.innings === prev) ? prev : orderedSummaries[0].innings
    );
  }, [orderedSummaries]);

  const activeSummary =
    orderedSummaries.find((s) => s.innings === selectedInnings) ?? orderedSummaries[0] ?? null;

  if (loading && !activeSummary) {
    return (
      <section
        aria-label="Innings summary"
        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
      >
        <div className="animate-pulse space-y-3">
          <div className="h-4 w-36 rounded bg-slate-200" />
          <div className="h-3 w-full rounded bg-slate-200" />
          <div className="h-3 w-5/6 rounded bg-slate-200" />
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="AI innings summary"
      aria-live="polite"
      className="rounded-2xl border border-slate-200 bg-white overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-emerald-900/5 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="h-4 w-4 text-emerald-800 shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900">
            {activeSummary ? `Innings ${activeSummary.innings} Summary` : 'Innings Summary'}
          </h2>
          {activeSummary?.scoreSnapshot ? (
            <span className="font-mono-num text-xs font-semibold text-emerald-900">
              {activeSummary.scoreSnapshot}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {orderedSummaries.length > 1 ? (
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label="Select innings summary">
              {orderedSummaries
                .slice()
                .sort((a, b) => a.innings - b.innings)
                .map((item) => {
                  const selected = activeSummary?.innings === item.innings;
                  return (
                    <button
                      key={item.innings}
                      type="button"
                      onClick={() => setSelectedInnings(item.innings)}
                      className={`min-h-[28px] rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                        selected
                          ? 'bg-emerald-800 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Inn {item.innings}
                    </button>
                  );
                })}
            </div>
          ) : null}

          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-900 whitespace-nowrap">
            <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
            Grounded data
          </span>
        </div>
      </div>

      <div className="p-4 sm:p-5">
        {!activeSummary ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-center">
            <p className="text-sm font-medium text-slate-700">
              Innings summary appears when the innings ends
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Innings {currentInnings} is live. A grounded recap with 3 key highlights will land here automatically at the break.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            <p className="text-sm leading-relaxed text-slate-800">{activeSummary.summary}</p>

            {activeSummary.highlights.length > 0 ? (
              <ul className="space-y-2" aria-label="Innings highlights">
                {activeSummary.highlights.map((highlight, idx) => (
                  <li
                    key={`${activeSummary.innings}-hl-${idx}`}
                    className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm text-slate-800"
                  >
                    <CheckCircle2
                      className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="leading-snug">{highlight}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            {activeSummary.createdAt ? (
              <p className="text-[11px] text-slate-500 font-mono-num">
                Summarized at {formatSummaryTime(activeSummary.createdAt)} · verified from recorded deliveries
              </p>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
