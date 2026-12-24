import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { ArticleMedia } from './ArticleMedia.jsx';
import { CountryFlag } from './CountryFlag.jsx';

export function ArticleModal({ article, articles = [], onSelectArticle, onClose }) {
  useEffect(() => {
    if (!article) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [article, onClose]);

  if (!article) return null;

  const currentIdx = articles.findIndex((a) => a.id === article.id);
  const prevArticle = currentIdx > 0 ? articles[currentIdx - 1] : null;
  const nextArticle =
    currentIdx >= 0 && currentIdx < articles.length - 1 ? articles[currentIdx + 1] : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="article-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="relative flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-2xl bg-white overflow-hidden border border-slate-200 animate-modal-in">
        {/* Hero image header */}
        <div className="relative h-56 sm:h-64 shrink-0 bg-slate-900 overflow-hidden">
          <ArticleMedia src={article.image} artwork={article.artwork} alt={article.title} />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close article"
            className="absolute top-3 right-3 inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/70 text-white hover:bg-slate-950 transition-colors"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>

          <div className="absolute bottom-4 left-5 right-5 text-white">
            <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-200 font-medium">
              <span>{article.category}</span>
              <span aria-hidden="true">·</span>
              <span>{article.published}</span>
              <span aria-hidden="true">·</span>
              <span>{article.readTime}</span>
            </div>
            <h2
              id="article-modal-title"
              className="mt-1.5 font-display text-2xl sm:text-3xl font-bold leading-tight text-white"
            >
              {article.title}
            </h2>
          </div>
        </div>

        {/* Scrollable editorial body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6 space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3 text-xs text-slate-600">
            <span>
              By <strong className="text-slate-900">{article.author}</strong>
            </span>
            {article.teams?.length === 2 ? (
              <div className="flex items-center gap-1.5">
                <CountryFlag code={article.teams[0]} size="sm" />
                <span className="font-semibold text-slate-700">{article.teams[0]}</span>
                <span className="text-slate-400">vs</span>
                <CountryFlag code={article.teams[1]} size="sm" />
                <span className="font-semibold text-slate-700">{article.teams[1]}</span>
              </div>
            ) : null}
          </div>

          {article.pullQuote ? (
            <blockquote className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm font-medium text-emerald-950 leading-relaxed">
              &ldquo;{article.pullQuote}&rdquo;
            </blockquote>
          ) : null}

          <div className="space-y-3.5 text-sm sm:text-[15px] leading-relaxed text-slate-700">
            {article.body.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
        </div>

        {/* Footer article navigation */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-6 shrink-0">
          {prevArticle ? (
            <button
              type="button"
              onClick={() => onSelectArticle?.(prevArticle)}
              className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-emerald-800"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </button>
          ) : (
            <span />
          )}
          {nextArticle ? (
            <button
              type="button"
              onClick={() => onSelectArticle?.(nextArticle)}
              className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-emerald-800"
            >
              Next Article
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Done reading
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
