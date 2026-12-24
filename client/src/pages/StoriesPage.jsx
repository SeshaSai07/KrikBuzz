import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ARTICLE_CATEGORIES, EDITORIAL_ARTICLES } from '../data/cricketContent.js';
import { AppHeader } from '../components/AppHeader.jsx';
import { AppBottomNav } from '../components/AppBottomNav.jsx';
import { ArticleMedia } from '../components/ArticleMedia.jsx';
import { ArticleModal } from '../components/ArticleModal.jsx';
import { LiveMomentsGallery } from '../components/LiveMomentsGallery.jsx';

export function StoriesPage({
  activeMatch,
  balls = [],
  scoreboard,
  onNavigate,
  onNavigateLogin,
}) {
  const [category, setCategory] = useState('All');
  const [activeArticle, setActiveArticle] = useState(null);

  const filtered = useMemo(() => {
    if (category === 'All') return EDITORIAL_ARTICLES;
    return EDITORIAL_ARTICLES.filter((a) => a.category === category);
  }, [category]);

  const leadStory = filtered[0] ?? null;
  const gridStories = filtered.slice(1);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <AppHeader
        activeView="stories"
        onNavigate={onNavigate}
        onNavigateLogin={onNavigateLogin}
      />

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8 pb-24 lg:pb-12 space-y-8 animate-page-in">
        {/* Clean Editorial Header */}
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
          <div>
            <p className="text-xs font-semibold text-emerald-800 tracking-wide">
              News, Blogs &amp; Match Photography
            </p>
            <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
              Stories &amp; Coverage
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 max-w-xl">
              Tactical breakdowns, feature blogs, and action frames synced directly to live match play.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter story category"
            className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1 overflow-x-auto no-scrollbar shrink-0"
          >
            {ARTICLE_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategory(cat)}
                  className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all duration-200 ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Featured Lead Story */}
        {leadStory ? (
          <button
            type="button"
            onClick={() => setActiveArticle(leadStory)}
            className="group w-full text-left grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-slate-200 bg-white overflow-hidden card-lift animate-rise-in items-stretch"
          >
            <div className="lg:col-span-7 relative min-h-[240px] lg:min-h-[340px] overflow-hidden bg-slate-900">
              <div className="h-full w-full transition-transform duration-500 ease-out group-hover:scale-[1.03]">
                <ArticleMedia
                  src={leadStory.image}
                  artwork={leadStory.artwork}
                  alt={leadStory.title}
                />
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent lg:hidden"
              />
            </div>

            <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div>
                <p className="text-xs font-semibold text-emerald-800">
                  {leadStory.category} · {leadStory.published}
                </p>
                <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold leading-tight text-slate-900 text-balance group-hover:text-emerald-900 transition-colors">
                  {leadStory.title}
                </h2>
                <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                  {leadStory.excerpt}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-100 text-xs text-slate-500">
                <span>
                  {leadStory.author} · {leadStory.readTime}
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                  Read article
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </div>
            </div>
          </button>
        ) : null}

        {/* Story Grid */}
        {gridStories.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {gridStories.map((article, idx) => (
              <button
                key={article.id}
                type="button"
                onClick={() => setActiveArticle(article)}
                className={`group text-left rounded-2xl border border-slate-200 bg-white overflow-hidden card-lift animate-rise-in stagger-${Math.min(
                  idx + 1,
                  4
                )} flex flex-col`}
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-slate-900">
                  <div className="h-full w-full transition-transform duration-500 ease-out group-hover:scale-[1.04]">
                    <ArticleMedia
                      src={article.image}
                      artwork={article.artwork}
                      alt={article.title}
                    />
                  </div>
                </div>
                <div className="p-4 flex flex-col flex-1 justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-medium text-emerald-800">
                      {article.category} · {article.published}
                    </p>
                    <h3 className="mt-1.5 text-sm font-bold leading-snug text-slate-900 line-clamp-3 group-hover:text-emerald-900 transition-colors">
                      {article.title}
                    </h3>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {article.author} · {article.readTime}
                  </p>
                </div>
              </button>
            ))}
          </div>
        ) : null}

        {/* Embedded Live Match Photos Gallery */}
        <LiveMomentsGallery
          balls={balls}
          scoreboard={scoreboard}
          teamA={activeMatch?.teamA || 'IND'}
          teamB={activeMatch?.teamB || 'AUS'}
        />
      </main>

      <AppBottomNav activeView="stories" onNavigate={onNavigate} />

      <ArticleModal
        article={activeArticle}
        articles={EDITORIAL_ARTICLES}
        onSelectArticle={(a) => setActiveArticle(a)}
        onClose={() => setActiveArticle(null)}
      />
    </div>
  );
}
