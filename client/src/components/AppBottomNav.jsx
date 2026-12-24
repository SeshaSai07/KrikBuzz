import { BookOpen, CalendarDays, ClipboardList, Radio, Trophy } from 'lucide-react';

const NAV_ITEMS = [
  { id: 'match', label: 'Live', icon: Radio },
  { id: 'matches', label: 'Matches', icon: CalendarDays },
  { id: 'scorecard', label: 'Scorecard', icon: ClipboardList },
  { id: 'rankings', label: 'Rankings', icon: Trophy },
  { id: 'stories', label: 'Stories', icon: BookOpen },
];

export function AppBottomNav({ activeView, onNavigate }) {
  return (
    <nav
      aria-label="Mobile page navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe"
    >
      <div className="grid grid-cols-5 h-16 items-stretch">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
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
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-emerald-800' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 1.8} aria-hidden="true" />
              <span
                className={`text-[11px] leading-tight whitespace-nowrap ${
                  active ? 'font-bold' : 'font-medium'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
