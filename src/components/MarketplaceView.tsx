import { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  HelpCircle,
  Lock,
  Search,
  Sparkles,
  Star,
} from 'lucide-react';
import { CATEGORIES, LEVELS, MAX_ACTIVE_BOOKINGS, MSG, ROLL_NUMBER } from '../core/config.ts';
import {
  filterAndSortOffers,
  formatDateTime,
  getMemberBalance,
  getOfferRating,
  getOpenSlots,
  getRecommendedOffers,
} from '../core/rules.ts';
import type { AppState, MarketFilterOptions, Offer } from '../core/types.ts';

function formatStartsIn(startsAt: number, now: number): string {
  const diffMin = Math.round((startsAt - now) / 60_000);
  if (diffMin <= 0) return 'now';
  if (diffMin < 60) return `in ${diffMin} min`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours < 24) {
    return mins > 0 ? `in ${hours}h ${mins}m` : `in ${hours}h`;
  }
  const days = Math.floor(hours / 24);
  return days === 1 ? 'in 1 day' : `in ${days} days`;
}

interface MarketplaceViewProps {
  state: AppState;
  currentMemberId: string;
  now: number;
  onSelectOfferToBook: (offer: Offer) => void;
  onBlockedClick: (message: string) => void;
  onResetDemo: () => void;
}

export function MarketplaceView({
  state,
  currentMemberId,
  now,
  onSelectOfferToBook,
  onBlockedClick,
  onResetDemo,
}: MarketplaceViewProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [level, setLevel] = useState('All');
  const [sort, setSort] = useState<MarketFilterOptions['sort']>('default');

  const memberById = new Map(state.members.map((m) => [m.id, m.name]));
  const currentMemberName = memberById.get(currentMemberId) || 'Member';
  const currentBalance = getMemberBalance(state, currentMemberId);
  const activeBookingCount = state.bookings.filter(
    (b) => b.learnerId === currentMemberId && b.status === 'Booked',
  ).length;

  const filteredOffers = filterAndSortOffers(
    state,
    { search, category, level, sort },
    now,
  );

  const anyFutureOpenSlot = state.offers.some((o) => getOpenSlots(state, o, now).length > 0);
  const recommended = getRecommendedOffers(state, currentMemberId, now);

  const clearFilters = () => {
    setSearch('');
    setCategory('All');
    setLevel('All');
    setSort('default');
  };

  const hasActiveFilters = search.trim() !== '' || category !== 'All' || level !== 'All' || sort !== 'default';

  const renderOfferCard = (offer: Offer, recommendationReason?: string) => {
    const mentorName = memberById.get(offer.mentorId) || 'Member';
    const isOwn = offer.mentorId === currentMemberId;
    const openSlots = getOpenSlots(state, offer, now);
    const isFullyBooked = openSlots.length === 0;
    const nextSlot = openSlots[0];
    const rating = getOfferRating(state, offer);
    const blocked = isOwn || isFullyBooked;

    return (
      <article
        key={recommendationReason ? `rec-${offer.id}` : offer.id}
        className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
      >
        <div>
          {/* Quiet single-line unboxed metadata */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
            <span>
              {offer.category} · {offer.level} · {offer.durationMin} min
            </span>
            {isOwn && (
              <span className="font-semibold text-blue-700 dark:text-blue-400">
                Your offer
              </span>
            )}
          </div>

          {recommendationReason && (
            <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400">
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Because you booked {recommendationReason}</span>
            </p>
          )}

          <h2 className="mt-2 font-display text-lg font-bold leading-snug text-slate-900 dark:text-slate-100">
            {offer.title}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Mentor: <span className="font-semibold text-slate-800 dark:text-slate-100">{mentorName}</span>
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-sm dark:border-slate-800">
            <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
              <Star className="h-4 w-4 fill-amber-500 text-amber-500" aria-hidden="true" />
              <span className="tabular-nums font-mono text-xs sm:text-sm">{rating.display}</span>
            </div>
            <div className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
              {offer.cost} {offer.cost === 1 ? 'credit' : 'credits'}
            </div>
          </div>

          <div className="mt-2.5 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            {isFullyBooked ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-red-700 dark:text-red-400">
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Fully Booked (0 open slots)</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <span>
                  <strong className="font-semibold tabular-nums">{openSlots.length}</strong>{' '}
                  {openSlots.length === 1 ? 'open slot' : 'open slots'} · Next:{' '}
                  <span className="font-mono">{formatDateTime(nextSlot.startsAt)}</span>{' '}
                  <span className="text-slate-500 dark:text-slate-400">
                    ({formatStartsIn(nextSlot.startsAt, now)})
                  </span>
                </span>
              </span>
            )}
          </div>
          {!isOwn && !isFullyBooked && currentBalance < offer.cost && (
            <p className="mt-1.5 text-xs font-medium text-amber-800 dark:text-amber-300">
              Needs {offer.cost} {offer.cost === 1 ? 'credit' : 'credits'} · you currently have {currentBalance}
            </p>
          )}
        </div>

        <div className="mt-4 pt-2">
          <button
            type="button"
            aria-disabled={blocked ? 'true' : undefined}
            onClick={() => {
              if (isOwn) {
                onBlockedClick(MSG.OWN_OFFER);
              } else if (isFullyBooked) {
                onBlockedClick(MSG.FULLY_BOOKED);
              } else {
                onSelectOfferToBook(offer);
              }
            }}
            className={`min-h-[44px] w-full rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              blocked
                ? 'cursor-not-allowed border border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                : 'bg-blue-700 text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700'
            }`}
          >
            {isOwn ? 'Your offer' : isFullyBooked ? 'Fully Booked' : 'Book session'}
          </button>
        </div>
      </article>
    );
  };

  return (
    <section aria-labelledby="market-heading" className="space-y-6">
      {/* Compact Hero */}
      <div className="flex flex-col gap-2 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <h1
            id="market-heading"
            className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white"
          >
            Skill Marketplace
          </h1>
          <p className="mt-1 text-sm text-slate-600 sm:text-base dark:text-slate-300">
            Teach one hour. Learn one hour. Keep every credit honest.
          </p>
        </div>
        <div className="flex flex-col items-start gap-1 text-xs font-medium text-slate-600 sm:items-end dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            <span>Verified Peer Ledger · Roll No {ROLL_NUMBER}</span>
          </div>
          <p className="font-mono text-xs text-slate-700 dark:text-slate-300">
            {currentMemberName}: <strong>{currentBalance}</strong> {currentBalance === 1 ? 'credit' : 'credits'} ·{' '}
            <strong>{activeBookingCount}/{MAX_ACTIVE_BOOKINGS}</strong> active bookings
          </p>
        </div>
      </div>

      {/* Plain-English Guide for First-Time Users */}
      <details className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold text-slate-900 dark:text-slate-100">
          <span className="inline-flex items-center gap-1.5">
            <HelpCircle className="h-4 w-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
            <span>How SkillSwap works (10 credits, 2-hour refund rule, max 3 active bookings)</span>
          </span>
          <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400">Toggle guide</span>
        </summary>
        <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-3 dark:border-slate-800">
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">1. Switch members anytime</p>
            <p className="mt-0.5 leading-relaxed text-slate-600 dark:text-slate-400">
              No login required. Every member starts with 10 credits. Use <strong>Acting as</strong> above to explore as a learner or mentor.
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">2. Book &amp; cancel fairly</p>
            <p className="mt-0.5 leading-relaxed text-slate-600 dark:text-slate-400">
              Hold up to 3 active bookings (1–5 credits each). Cancel 2+ hours before start for a 100% refund, or under 2 hours for 50% back.
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">3. Earn when you teach</p>
            <p className="mt-0.5 leading-relaxed text-slate-600 dark:text-slate-400">
              Booked credits stay held until the session starts and the mentor marks it <strong>Completed</strong> in Mentor Desk.
            </p>
          </div>
        </div>
      </details>

      {/* Expired demo slots banner */}
      {!anyFutureOpenSlot && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-100"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Demo slots have expired. Reset the demo to generate fresh upcoming times.</span>
          </div>
          <button
            type="button"
            onClick={onResetDemo}
            className="min-h-[40px] rounded-lg bg-amber-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-900"
          >
            Reset demo
          </button>
        </div>
      )}

      {/* Optional Enhancement: Recommended for you */}
      {recommended.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Recommended for you
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recommended.map((item) => renderOfferCard(item.offer, item.reasonCategory))}
          </div>
        </div>
      )}

      {/* Search + Filters + Sort Toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <label
              htmlFor="market-search"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Search by title or mentor
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="market-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="e.g. Python or Diya"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="market-category"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Category
            </label>
            <select
              id="market-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="All">All categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="market-level"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Level
            </label>
            <select
              id="market-level"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="All">All levels</option>
              {LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="market-sort"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Sort by
            </label>
            <select
              id="market-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as MarketFilterOptions['sort'])}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="default">Default (soonest slot)</option>
              <option value="cost-asc">Cost: Low to High</option>
              <option value="cost-desc">Cost: High to Low</option>
              <option value="rating-desc">Rating: High to Low</option>
              <option value="rating-asc">Rating: Low to High</option>
            </select>
          </div>

          <div className="flex items-end lg:col-span-2">
            <button
              type="button"
              onClick={clearFilters}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Clear filters
            </button>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
          <span aria-live="polite" data-testid="market-count" className="tabular-nums">
            Showing {filteredOffers.length} of {state.offers.length}
          </span>
          {hasActiveFilters && <span>Filters active</span>}
        </div>
      </div>

      {/* Offer Grid */}
      {filteredOffers.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No skill offers match your search or filter settings.
          </p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Try clearing your filters or searching a different topic or mentor name.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-4 min-h-[44px] rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div
          data-testid="market-grid"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {filteredOffers.map((offer) => renderOfferCard(offer))}
        </div>
      )}
    </section>
  );
}
