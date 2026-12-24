import { useEffect, useState } from 'react';
import { ArrowUpRight, Info } from 'lucide-react';
import { api } from '../services/api.js';

const SUGGESTED_QUESTIONS = [
  'What is the current score?',
  'Who is the top scorer?',
  'Who is the top bowler?',
  'How many boundaries so far?',
  'What is the current run rate?',
];

const REFUSAL_PREFIX = 'I cannot answer that from the available match data';

export function AskMatch({ matchId, token }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState([]);

  useEffect(() => {
    setHistory([]);
    setError('');
    setQuestion('');
  }, [matchId]);

  async function submitQuestion(rawQuestion) {
    const clean = String(rawQuestion || '').trim();
    if (!clean || loading) return;

    setLoading(true);
    setError('');
    try {
      const res = await api.askMatch(matchId, clean, token);
      const answer = res?.answer || 'No answer returned.';
      const isRefusal = answer.startsWith(REFUSAL_PREFIX);
      setHistory((prev) => [
        {
          id: `${Date.now()}-${prev.length}`,
          question: clean,
          answer,
          isRefusal,
        },
        ...prev.slice(0, 9),
      ]);
      setQuestion('');
    } catch (err) {
      setError(err?.message || 'Unable to answer right now. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    void submitQuestion(question);
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Ask the Match</h2>
        <p className="text-xs text-slate-500">
          Grounded strictly in recorded deliveries — refuses unstored facts or predictions.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <label htmlFor="ask-match-input" className="block text-xs font-medium text-slate-700">
          Ask a match question
        </label>
        <div className="flex gap-2">
          <input
            id="ask-match-input"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={400}
            placeholder="e.g. Who has the most runs?"
            disabled={loading}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700"
          />
          <button
            type="submit"
            disabled={loading || question.trim().length === 0}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:bg-slate-300 disabled:text-slate-600 transition-colors shrink-0 whitespace-nowrap"
          >
            {loading ? 'Asking...' : 'Ask'}
          </button>
        </div>
      </form>

      {/* Suggested stat prompts */}
      <div>
        <p className="text-xs font-medium text-slate-600 mb-2">Quick questions</p>
        <div className="flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={loading}
              onClick={() => void submitQuestion(prompt)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 transition-colors"
            >
              <span>{prompt}</span>
              <ArrowUpRight className="h-3 w-3 text-slate-400 shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
        >
          {error}
        </div>
      ) : null}

      {/* Answers thread */}
      <div className="space-y-2.5">
        {history.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-center">
            <p className="text-sm font-medium text-slate-700">Ask anything about this match</p>
            <p className="mt-1 text-xs text-slate-500">
              Try a quick prompt above to pull verified live stats.
            </p>
          </div>
        ) : (
          history.map((item) => (
            <article
              key={item.id}
              className={`rounded-xl border p-3.5 text-sm ${
                item.isRefusal
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-slate-200 bg-white text-slate-900'
              }`}
            >
              <p className="text-xs font-semibold text-slate-600">{item.question}</p>
              <div className="mt-1.5 flex items-start gap-2">
                {item.isRefusal ? (
                  <Info className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                ) : null}
                <p className="leading-relaxed break-words">{item.answer}</p>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
