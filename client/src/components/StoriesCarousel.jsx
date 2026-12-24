import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ARTICLE_CATEGORIES, EDITORIAL_ARTICLES } from '../data/cricketContent.js';
import { ArticleMedia } from './ArticleMedia.jsx';
import { CountryFlag } from './CountryFlag.jsx';

export function StoriesCarousel({ onOpenArticle }) {
  const [category, setCategory] = useState('All');
  const scrollRef = useRef(null);

  const filtered =
    category === 'All'
      ? EDITORIAL_ARTICLES
      : EDITORIAL_ARTICLES.filter((art) => art.category === category);

  function scrollByAmount(direction) {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * 340, behavior: 'smooth' });
  }

  return (
    <section
      id="stories"
      aria-label="Top cricket stories, blogs, and articles"
      className="space-y-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Top Stories &amp; Blogs
          </h2>
          <p className="text-xs sm:text-sm text-slate-600">
            Match reports, tactical breakdowns, and feature articles from across the game
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => scrollByAmount(-1)}
            aria-label="Scroll stories left"
            className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollByAmount(1)}
            aria-label="Scroll stories right"
            className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Category filter buttons */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
        {ARTICLE_CATEGORIES.map((cat) => {
          const active = category === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              aria-pressed={active}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border ${
                active
                  ? 'bg-emerald-800 border-emerald-800 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Horizontal editorial carousel */}
      <div
        ref={scrollRef}
        className="no-scrollbar flex gap-4 overflow-x-auto snap-x snap-mandatory pb-2"
      >
        {filtered.map((article) => (
          <article
            key={article.id}
            className="snap-start shrink-0 w-[280px] sm:w-[320px] rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col group hover:border-slate-300 transition-colors"
          >
            <button
              type="button"
              onClick={() => onOpenArticle?.(article)}
              className="text-left flex flex-col flex-1 w-full"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900">
                <ArticleMedia
                  src={article.image}
                  artwork={article.artwork}
                  alt={article.title}
                  className="transition-transform duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
                {article.teams?.length === 2 ? (
                  <div className="absolute bottom-3 left-3 flex items-center gap-1.5">
                    <CountryFlag code={article.teams[0]} size="sm" />
                    <span className="text-[10px] font-bold text-white/90">vs</span>
                    <CountryFlag code={article.teams[1]} size="sm" />
                  </div>
                ) : null}
              </div>

              <div className="flex flex-col flex-1 p-4">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-800">
                  <span>{article.category}</span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="text-slate-500">{article.published}</span>
                </div>

                <h3 className="mt-1.5 text-sm font-bold leading-snug text-slate-900 line-clamp-2 group-hover:text-emerald-900 transition-colors">
                  {article.title}
                </h3>

                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 line-clamp-2">
                  {article.excerpt}
                </p>

                <div className="mt-auto pt-3 flex items-center justify-between text-[11px] text-slate-500">
                  <span>{article.author}</span>
                  <span>{article.readTime}</span>
                </div>
              </div>
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
