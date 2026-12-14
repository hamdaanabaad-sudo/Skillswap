import { useState } from 'react';
import {
  Ban,
  Calendar,
  CheckCircle2,
  Clock,
  List,
  Star,
  XCircle,
} from 'lucide-react';
import { FULL_REFUND_WINDOW_MS } from '../core/config.ts';
import {
  formatDateTime,
  formatTimeOnly,
  formatTimeRange,
  previewCancellation,
} from '../core/rules.ts';
import type { AppState, Booking, BookingStatus } from '../core/types.ts';
import { Modal } from './Modal.tsx';

interface MySessionsViewProps {
  state: AppState;
  currentMemberId: string;
  now: number;
  onCancelBooking: (bookingId: string) => Promise<boolean>;
  onBlockedCancel: (bookingId: string) => Promise<void>;
  onRateSession: (bookingId: string, rating: number) => Promise<boolean>;
  onGoToMarket: () => void;
}

export function MySessionsView({
  state,
  currentMemberId,
  now,
  onCancelBooking,
  onBlockedCancel,
  onRateSession,
  onGoToMarket,
}: MySessionsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | BookingStatus>('All');
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [cancelModalBookingId, setCancelModalBookingId] = useState<string | null>(null);
  const [submittingCancel, setSubmittingCancel] = useState(false);
  const [draftRatings, setDraftRatings] = useState<Record<string, number>>({});
  const [submittingRatingId, setSubmittingRatingId] = useState<string | null>(null);

  const memberById = new Map(state.members.map((m) => [m.id, m.name]));

  const learnerBookings = state.bookings.filter((b) => b.learnerId === currentMemberId);

  const counts = {
    All: learnerBookings.length,
    Booked: learnerBookings.filter((b) => b.status === 'Booked').length,
    Completed: learnerBookings.filter((b) => b.status === 'Completed').length,
    Cancelled: learnerBookings.filter((b) => b.status === 'Cancelled').length,
  };

  // Order: Booked first (soonest first), then the rest (most recent first)
  const ordered = learnerBookings
    .filter((b) => (statusFilter === 'All' ? true : b.status === statusFilter))
    .slice()
    .sort((a, b) => {
      if (a.status === 'Booked' && b.status !== 'Booked') return -1;
      if (a.status !== 'Booked' && b.status === 'Booked') return 1;
      if (a.status === 'Booked' && b.status === 'Booked') {
        return a.startsAt - b.startsAt;
      }
      const timeA = a.completedAt ?? a.cancelledAt ?? a.startsAt;
      const timeB = b.completedAt ?? b.cancelledAt ?? b.startsAt;
      return timeB - timeA;
    });

  const cancelTarget = cancelModalBookingId
    ? state.bookings.find((b) => b.id === cancelModalBookingId) || null
    : null;
  const cancelPreview = cancelTarget
    ? previewCancellation(state, { bookingId: cancelTarget.id }, now)
    : null;

  const renderStatusBadge = (status: BookingStatus) => {
    if (status === 'Booked') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Booked</span>
        </span>
      );
    }
    if (status === 'Completed') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Completed</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-400">
        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Cancelled</span>
      </span>
    );
  };

  const renderCancelledNote = (b: Booking) => {
    const refund = typeof b.refundAmount === 'number' ? b.refundAmount : 0;
    const cancelTime = b.cancelledAt ?? b.createdAt;
    const wasFull = b.startsAt - cancelTime >= FULL_REFUND_WINDOW_MS;
    const reason = wasFull ? 'full refund' : '50%, rounded down';
    const creditWord = b.cost === 1 ? 'credit' : 'credits';
    return `Refunded ${refund} of ${b.cost} ${creditWord} (${reason})`;
  };

  const renderBookedRefundHint = (b: Booking) => {
    const msBefore = b.startsAt - now;
    const isFull = msBefore >= FULL_REFUND_WINDOW_MS;
    if (msBefore <= 0) {
      return `Session already started · cancelling now refunds ${Math.floor(b.cost * 0.5)} of ${b.cost} (50%)`;
    }
    const minsTotal = Math.round(msBefore / 60_000);
    const timeDesc =
      minsTotal < 60
        ? `in ${minsTotal}m`
        : minsTotal < 24 * 60
          ? `in ${Math.floor(minsTotal / 60)}h ${minsTotal % 60}m`
          : `in ${Math.floor(minsTotal / (24 * 60))}d`;
    return isFull
      ? `Starts ${timeDesc} · cancelling now gives 100% refund (${b.cost})`
      : `Starts ${timeDesc} (<2h) · cancelling now gives 50% refund (${Math.floor(b.cost * 0.5)})`;
  };

  // Optional Enhancement: 7-day Calendar agenda (learning + teaching)
  const buildCalendarDays = () => {
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const days: Array<{
      dateKey: string;
      label: string;
      sessions: Array<{ booking: Booking; role: 'Learning' | 'Teaching' }>;
    }> = [];

    const relevant = state.bookings.filter(
      (b) =>
        b.status !== 'Cancelled' &&
        (b.learnerId === currentMemberId || b.mentorId === currentMemberId),
    );

    for (let i = 0; i < 7; i++) {
      const dayStart = new Date(startOfToday);
      dayStart.setDate(startOfToday.getDate() + i);
      const dayEnd = new Date(dayStart);
      dayEnd.setDate(dayStart.getDate() + 1);

      const label = new Intl.DateTimeFormat(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }).format(dayStart);

      const daySessions = relevant
        .filter((b) => b.startsAt >= dayStart.getTime() && b.startsAt < dayEnd.getTime())
        .sort((a, b) => a.startsAt - b.startsAt)
        .map((booking) => ({
          booking,
          role: (booking.learnerId === currentMemberId ? 'Learning' : 'Teaching') as
            | 'Learning'
            | 'Teaching',
        }));

      days.push({
        dateKey: dayStart.toISOString().slice(0, 10),
        label,
        sessions: daySessions,
      });
    }
    return days;
  };

  return (
    <section aria-labelledby="sessions-heading" className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <h1
            id="sessions-heading"
            className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white"
          >
            My Sessions
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Track active bookings, cancel under the 2-hour policy, and rate completed sessions.
          </p>
        </div>

        {/* Optional Enhancement: List | Calendar toggle */}
        <div
          role="group"
          aria-label="Session view mode"
          className="inline-flex self-start rounded-lg border border-slate-300 bg-white p-1 sm:self-auto dark:border-slate-700 dark:bg-slate-800"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'list'}
            onClick={() => setViewMode('list')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
              viewMode === 'list'
                ? 'bg-blue-700 text-white dark:bg-blue-600'
                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
            <span>List</span>
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'calendar'}
            onClick={() => setViewMode('calendar')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
              viewMode === 'calendar'
                ? 'bg-blue-700 text-white dark:bg-blue-600'
                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Calendar</span>
          </button>
        </div>
      </div>

      {viewMode === 'calendar' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded border border-blue-700 bg-blue-100 dark:bg-blue-900" aria-hidden="true" />
              <span>Learning session</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded border border-emerald-700 bg-emerald-100 dark:bg-emerald-900" aria-hidden="true" />
              <span>Teaching session</span>
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
            {buildCalendarDays().map((day) => (
              <div
                key={day.dateKey}
                className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
              >
                <h2 className="border-b border-slate-100 pb-2 font-display text-xs font-bold text-slate-800 dark:border-slate-800 dark:text-slate-200">
                  {day.label}
                </h2>
                {day.sessions.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-400">No sessions</p>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {day.sessions.map(({ booking, role }) => (
                      <li
                        key={`${booking.id}-${role}`}
                        className={`rounded-lg border p-2 text-xs ${
                          role === 'Learning'
                            ? 'border-blue-200 bg-blue-50 text-blue-950 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-100'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-100'
                        }`}
                      >
                        <div className="font-semibold">{role}</div>
                        <div className="mt-0.5 font-medium leading-snug">{booking.offerTitle}</div>
                        <div className="mt-1 font-mono text-[11px] opacity-80">
                          {formatTimeOnly(booking.startsAt)} – {formatTimeOnly(booking.endsAt)}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Status filter chips with counts */}
          <div
            role="group"
            aria-label="Filter sessions by status"
            className="flex flex-wrap items-center gap-2"
          >
            {(['All', 'Booked', 'Completed', 'Cancelled'] as const).map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={statusFilter === status}
                onClick={() => setStatusFilter(status)}
                className={`min-h-[40px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === status
                    ? 'bg-blue-700 text-white dark:bg-blue-600'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {status} ({counts[status]})
              </button>
            ))}
          </div>

          {learnerBookings.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
              <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
                You haven&apos;t booked any sessions yet.
              </p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Explore the Skill Marketplace to reserve your first peer session.
              </p>
              <button
                type="button"
                onClick={onGoToMarket}
                className="mt-4 min-h-[44px] rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Browse Marketplace
              </button>
            </div>
          ) : ordered.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
              <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
                No {statusFilter.toLowerCase()} sessions found.
              </p>
              <button
                type="button"
                onClick={() => setStatusFilter('All')}
                className="mt-3 min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Show all sessions
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {ordered.map((booking) => {
                const mentorName = memberById.get(booking.mentorId) || 'Mentor';
                const selectedDraft = draftRatings[booking.id] ?? 0;
                const isBooked = booking.status === 'Booked';

                return (
                  <article
                    key={booking.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-400">
                            {booking.id}
                          </span>
                          {renderStatusBadge(booking.status)}
                        </div>
                        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                          {booking.offerTitle}
                        </h2>
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Mentor: <span className="font-semibold text-slate-900 dark:text-slate-100">{mentorName}</span>
                          {' · '}
                          <span className="font-mono text-xs sm:text-sm">
                            {formatTimeRange(booking.startsAt, booking.endsAt)}
                          </span>
                        </p>
                        <p className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {booking.cost} {booking.cost === 1 ? 'credit' : 'credits'}
                        </p>

                        {booking.status === 'Booked' && (
                          <p className="pt-1 text-xs font-medium text-blue-800 dark:text-blue-300">
                            {renderBookedRefundHint(booking)}
                          </p>
                        )}

                        {booking.status === 'Cancelled' && (
                          <p className="pt-1 text-xs font-medium text-amber-800 dark:text-amber-300">
                            {renderCancelledNote(booking)}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-col items-stretch gap-2 sm:items-end">
                        <button
                          type="button"
                          aria-disabled={!isBooked ? 'true' : undefined}
                          onClick={() => {
                            if (isBooked) {
                              setCancelModalBookingId(booking.id);
                            } else {
                              void onBlockedCancel(booking.id);
                            }
                          }}
                          className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                            isBooked
                              ? 'border border-red-300 bg-red-50 text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200 dark:hover:bg-red-900/60'
                              : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          <Ban className="h-4 w-4" aria-hidden="true" />
                          <span>Cancel session</span>
                        </button>
                      </div>
                    </div>

                    {/* Rating Section for Completed sessions */}
                    {booking.status === 'Completed' && (
                      <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                        {typeof booking.rating === 'number' ? (
                          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
                            <Star className="h-4 w-4 fill-amber-500 text-amber-500" aria-hidden="true" />
                            <span>Your rating: {booking.rating}</span>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <fieldset>
                              <legend className="mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                                Rate this completed session (1 to 5 stars)
                                {selectedDraft > 0 ? ` — Selected: ${selectedDraft}/5` : ''}
                              </legend>
                              <div className="flex items-center gap-1">
                                {[1, 2, 3, 4, 5].map((starVal) => {
                                  const active = selectedDraft >= starVal;
                                  return (
                                    <button
                                      key={starVal}
                                      type="button"
                                      aria-label={`Rate ${starVal} ${starVal === 1 ? 'star' : 'stars'}`}
                                      aria-pressed={selectedDraft === starVal}
                                      onClick={() =>
                                        setDraftRatings((prev) => ({
                                          ...prev,
                                          [booking.id]: starVal,
                                        }))
                                      }
                                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border transition-colors ${
                                        active
                                          ? 'border-amber-400 bg-amber-50 text-amber-600 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                                          : 'border-slate-300 bg-white text-slate-400 hover:border-amber-400 dark:border-slate-700 dark:bg-slate-800'
                                      }`}
                                    >
                                      <Star
                                        className={`h-4 w-4 ${active ? 'fill-amber-500 text-amber-500' : ''}`}
                                        aria-hidden="true"
                                      />
                                    </button>
                                  );
                                })}
                              </div>
                            </fieldset>

                            <button
                              type="button"
                              disabled={submittingRatingId === booking.id}
                              onClick={async () => {
                                setSubmittingRatingId(booking.id);
                                await onRateSession(booking.id, selectedDraft);
                                setSubmittingRatingId(null);
                              }}
                              className="min-h-[44px] self-start rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 sm:self-end dark:bg-blue-600 dark:hover:bg-blue-700"
                            >
                              {submittingRatingId === booking.id ? 'Submitting...' : 'Submit rating'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Cancel Confirm Modal with Live Refund Preview */}
      <Modal
        open={Boolean(cancelTarget)}
        title="Confirm Cancellation"
        onClose={() => {
          if (!submittingCancel) setCancelModalBookingId(null);
        }}
      >
        {cancelTarget && cancelPreview && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Cancel booking <strong className="font-mono">{cancelTarget.id}</strong> for{' '}
              <strong>{cancelTarget.offerTitle}</strong>?
            </p>
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-100">
              {cancelPreview.explanation}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Scheduled time: <span className="font-mono">{formatDateTime(cancelTarget.startsAt)}</span>. Cancelling reopens this slot for other learners if it is still in the future.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelModalBookingId(null)}
                className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Keep booking
              </button>
              <button
                type="button"
                disabled={submittingCancel}
                onClick={async () => {
                  setSubmittingCancel(true);
                  const ok = await onCancelBooking(cancelTarget.id);
                  setSubmittingCancel(false);
                  if (ok) {
                    setCancelModalBookingId(null);
                  }
                }}
                className="min-h-[44px] rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                {submittingCancel ? 'Cancelling...' : 'Confirm cancellation'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}
