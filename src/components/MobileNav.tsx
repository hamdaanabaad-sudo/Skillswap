import { BookOpenCheck, CalendarCheck2, Store, Wallet } from 'lucide-react';
import type { NavRoute } from './Header.tsx';

interface MobileNavProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
}

const ITEMS: Array<{ route: NavRoute; label: string; href: string; Icon: typeof Store }> = [
  { route: 'market', label: 'Market', href: '#/market', Icon: Store },
  { route: 'wallet', label: 'Wallet', href: '#/wallet', Icon: Wallet },
  { route: 'sessions', label: 'Sessions', href: '#/sessions', Icon: CalendarCheck2 },
  { route: 'mentor', label: 'Mentor', href: '#/mentor', Icon: BookOpenCheck },
];

export function MobileNav({ activeRoute, onNavigate }: MobileNavProps) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-slate-200 bg-white/95 backdrop-blur md:hidden dark:border-slate-800 dark:bg-slate-900/95"
    >
      {ITEMS.map(({ route, label, href, Icon }) => {
        const active = activeRoute === route;
        return (
          <a
            key={route}
            href={href}
            aria-current={active ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(route);
            }}
            className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold ${
              active
                ? 'text-blue-700 dark:text-blue-400'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span>{label}</span>
          </a>
        );
      })}
    </nav>
  );
}
