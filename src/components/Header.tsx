import { ArrowLeftRight, Moon, RotateCcw, Sun, UserPlus } from 'lucide-react';
import { ROLL_NUMBER } from '../core/config.ts';
import { getMemberBalance } from '../core/rules.ts';
import type { AppState } from '../core/types.ts';

export type NavRoute = 'market' | 'wallet' | 'sessions' | 'mentor';

interface HeaderProps {
  state: AppState;
  selectedMemberId: string;
  activeRoute: NavRoute;
  theme: 'light' | 'dark';
  onNavigate: (route: NavRoute) => void;
  onSelectMember: (memberId: string) => void;
  onOpenNewMember: () => void;
  onOpenResetConfirm: () => void;
  onToggleTheme: () => void;
}

const NAV_ITEMS: Array<{ route: NavRoute; label: string; href: string }> = [
  { route: 'market', label: 'Marketplace', href: '#/market' },
  { route: 'wallet', label: 'Wallet', href: '#/wallet' },
  { route: 'sessions', label: 'My Sessions', href: '#/sessions' },
  { route: 'mentor', label: 'Mentor Desk', href: '#/mentor' },
];

export function Header({
  state,
  selectedMemberId,
  activeRoute,
  theme,
  onNavigate,
  onSelectMember,
  onOpenNewMember,
  onOpenResetConfirm,
  onToggleTheme,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
      <div className="mx-auto max-w-7xl px-3 py-2 sm:px-6 sm:py-3">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          {/* Brand + Mandatory Roll No badge + mobile theme button */}
          <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-start">
            <div className="flex items-center gap-2 shrink-0">
              <a
                href="#/market"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('market');
                }}
                className="flex items-center gap-2 font-display text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap sm:text-lg dark:text-white"
              >
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-blue-700 text-white sm:h-8 sm:w-8">
                  <ArrowLeftRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                </span>
                <span>SkillSwap</span>
              </a>
              <span
                data-testid="roll-badge"
                className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-semibold text-white whitespace-nowrap sm:px-2.5 sm:py-1 sm:text-xs dark:bg-blue-600"
              >
                Roll No: {ROLL_NUMBER}
              </span>
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100 sm:hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Desktop Navigation */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-6 md:flex"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeRoute === item.route;
              return (
                <a
                  key={item.route}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(item.route);
                  }}
                  className={`border-b-2 py-2 text-sm font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'border-blue-700 text-blue-700 dark:border-blue-400 dark:text-blue-400'
                      : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          {/* Member switcher + Actions */}
          <div className="flex w-full items-center justify-between gap-1.5 sm:w-auto sm:justify-end sm:gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-initial">
              <label
                htmlFor="acting-as-select"
                className="text-[11px] font-semibold text-slate-700 whitespace-nowrap sm:text-xs dark:text-slate-300"
              >
                Acting as
              </label>
              <select
                id="acting-as-select"
                value={selectedMemberId}
                title="Switch between demo members (no login needed)"
                onChange={(e) => onSelectMember(e.target.value)}
                className="min-h-[38px] w-full min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 sm:min-h-[40px] sm:max-w-[230px] sm:px-2.5 sm:py-1.5 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {state.members.map((m) => {
                  const bal = getMemberBalance(state, m.id);
                  return (
                    <option key={m.id} value={m.id}>
                      {m.name} ({bal} cr)
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="flex items-center gap-1 shrink-0 sm:gap-1.5">
              <button
                type="button"
                title="Add a new member with 10 starting credits"
                onClick={onOpenNewMember}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800 whitespace-nowrap transition-colors hover:bg-slate-100 sm:min-h-[40px] sm:gap-1.5 sm:px-2.5 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <UserPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">New member</span>
                <span className="sm:hidden">New</span>
              </button>

              <button
                type="button"
                title="Restore fresh demo offers, bookings, and balances"
                onClick={onOpenResetConfirm}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800 whitespace-nowrap transition-colors hover:bg-slate-100 sm:min-h-[40px] sm:gap-1.5 sm:px-2.5 sm:py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Reset demo</span>
                <span className="sm:hidden">Reset</span>
              </button>

              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="hidden min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100 sm:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
