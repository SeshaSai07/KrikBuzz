import { useAuth } from '../hooks/useAuth.jsx';
import { PWAInstallButton } from './PWAInstallButton.jsx';

export const PRIMARY_NAV_ITEMS = [
  { id: 'match', label: 'Live' },
  { id: 'matches', label: 'Matches' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'rankings', label: 'Rankings' },
  { id: 'stories', label: 'Stories' },
];

export function AppHeader({
  activeView = 'match',
  onNavigate,
  onNavigateLogin,
  mobileSubHeader = null,
}) {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();

  return (
    <header className="sticky top-0 z-30 bg-emerald-900 text-white border-b border-emerald-800">
      <div className="mx-auto flex h-12 lg:h-14 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onNavigate?.('match');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="font-display text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
        >
          Krikbuzz Live
        </a>

        {/* Zone 2: Clean single-line page navigation links */}
        <nav
          aria-label="Primary pages"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {PRIMARY_NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  onNavigate?.(item.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`relative py-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  active ? 'text-white font-semibold' : 'text-emerald-100/85 hover:text-white'
                }`}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={`absolute left-0 right-0 -bottom-[11px] lg:-bottom-[13px] h-[2px] bg-emerald-300 transition-transform duration-200 origin-center ${
                    active ? 'scale-x-100' : 'scale-x-0'
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Zone 3: PWA install + single primary auth action */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          {isAuthenticated ? (
            <div className="flex items-center gap-3">
              <span className="hidden sm:inline text-xs font-medium text-emerald-100 truncate max-w-[140px]">
                {user?.name}
                {isAdmin ? ' · Admin' : ''}
              </span>
              <button
                type="button"
                onClick={logout}
                className="inline-flex min-h-[36px] items-center rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onNavigateLogin}
              className="inline-flex min-h-[36px] items-center rounded-lg bg-white px-4 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-50 transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          )}
        </div>
      </div>

      {/* Compact mobile-only horizontal page switcher (non-live pages) or live scoreboard strip */}
      {mobileSubHeader}
    </header>
  );
}
