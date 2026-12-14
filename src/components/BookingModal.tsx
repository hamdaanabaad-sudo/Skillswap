import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Clock,
  Lock,
} from 'lucide-react';
import { FULL_REFUND_WINDOW_MS } from '../core/config.ts';
import {
  bookSlot,
  formatTimeOnly,
  formatTimeRange,
  getMemberBalance,
  getOfferRating,
  getSlotAvailability,
} from '../core/rules.ts';
import type {
  AppState,
  Booking,
  Member,
  Offer,
  OfferSlot,
  RuleError,
} from '../core/types.ts';
import { Modal } from './Modal.tsx';

interface BookingModalProps {
  open: boolean;
  state: AppState;
  offer: Offer | null;
  currentMemberId: string;
  now: number;
  onClose: () => void;
  onBook: (offerId: string, slotId: string) => Promise<{
    ok: boolean;
    errors?: RuleError[];
    booking?: Booking;
    mentor?: Member;
    newBalance?: number;
  }>;
  onGoToSessions: () => void;
}

function getDayLabel(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(ts));
}

function formatStartsInShort(startsAt: number, now: number): string {
  const diffMin = Math.round((startsAt - now) / 60_000);
  if (diffMin <= 0) return 'started';
  if (diffMin < 60) return `in ${diffMin}m`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours < 24) {
    return mins > 0 ? `in ${hours}h ${mins}m` : `in ${hours}h`;
  }
  const days = Math.floor(hours / 24);
  return `in ${days}d`;
}

export function BookingModal({
  open,
  state,
  offer,
  currentMemberId,
  now,
  onClose,
  onBook,
  onGoToSessions,
}: BookingModalProps) {
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<RuleError[]>([]);
  const [confirmed, setConfirmed] = useState<{
    booking: Booking;
    mentorName: string;
    newBalance: number;
  } | null>(null);

  useEffect(() => {
    if (!open || !offer) {
      setSelectedSlotId('');
      setErrors([]);
      setConfirmed(null);
      setSubmitting(false);
      return;
    }
    const firstAvail = [...offer.slots]
      .sort((a, b) => a.startsAt - b.startsAt)
      .find((s) => getSlotAvailability(state, offer.id, s, now) === 'Available');
    setSelectedSlotId(firstAvail ? firstAvail.id : '');
    setErrors([]);
    setConfirmed(null);
    setSubmitting(false);
  }, [open, offer?.id]);

  if (!offer) return null;

  const mentor = state.members.find((m) => m.id === offer.mentorId);
  const balance = getMemberBalance(state, currentMemberId);
  const rating = getOfferRating(state, offer);

  const sortedSlots = [...offer.slots].sort((a, b) => a.startsAt - b.startsAt);
  const upcomingOrActiveSlots: OfferSlot[] = [];
  const pastSlots: OfferSlot[] = [];

  for (const s of sortedSlots) {
    if (s.startsAt <= now) {
      pastSlots.push(s);
    } else {
      upcomingOrActiveSlots.push(s);
    }
  }

  // Group upcoming/taken slots by day
  const dayGroups = new Map<string, OfferSlot[]>();
  for (const slot of upcomingOrActiveSlots) {
    const label = getDayLabel(slot.startsAt);
    const list = dayGroups.get(label) || [];
    list.push(slot);
    dayGroups.set(label, list);
  }

  const selectedSlot = selectedSlotId
    ? offer.slots.find((s) => s.id === selectedSlotId) || null
    : null;
  const selectedIsNearTerm = selectedSlot
    ? selectedSlot.startsAt - now < FULL_REFUND_WINDOW_MS
    : false;

  const handleBlockedSlotClick = (slotId: string) => {
    const check = bookSlot(
      state,
      { learnerId: currentMemberId, offerId: offer.id, slotId },
      Date.now(),
    );
    if (!check.ok) {
      setErrors(check.errors);
    }
  };

  const handleConfirm = async () => {
    if (!selectedSlotId || submitting) return;
    setSubmitting(true);
    setErrors([]);
    const res = await onBook(offer.id, selectedSlotId);
    setSubmitting(false);
    if (!res.ok) {
      setErrors(res.errors || []);
      return;
    }
    if (res.booking) {
      setConfirmed({
        booking: res.booking,
        mentorName: res.mentor?.name || mentor?.name || 'Mentor',
        newBalance: typeof res.newBalance === 'number' ? res.newBalance : balance - offer.cost,
      });
    }
  };

  if (confirmed) {
    return (
      <Modal open={open} title="Booking Confirmed" onClose={onClose}>
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950/60">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">
                Your session has been reserved.
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tracking-wide text-emerald-800 dark:text-emerald-200">
                {confirmed.booking.id}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 p-4 text-sm sm:grid-cols-2 dark:border-slate-800">
            <div>
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Skill Offer</dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100">{confirmed.booking.offerTitle}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Mentor</dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100">{confirmed.mentorName}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Time</dt>
              <dd className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                {formatTimeRange(confirmed.booking.startsAt, confirmed.booking.endsAt)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Credits</dt>
              <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                Cost {confirmed.booking.cost}, new balance {confirmed.newBalance}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Back to Marketplace
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToSessions();
              }}
              className="min-h-[44px] rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700"
            >
              View in My Sessions
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open={open} title={`Book: ${offer.title}`} onClose={onClose}>
      <div className="space-y-4">
        {/* Offer summary */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Mentor: {mentor?.name || 'Unknown'}
            </span>
            <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
              {offer.cost} {offer.cost === 1 ? 'credit' : 'credits'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {offer.category} · {offer.level} · {offer.durationMin} min · Rating {rating.display}
          </p>
        </div>

        {/* Rule Error Box */}
        {errors.length > 0 && (
          <div
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 p-3.5 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/70 dark:text-red-100"
          >
            <div className="flex items-center gap-2 font-semibold">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-700 dark:text-red-300" aria-hidden="true" />
              <span>Booking could not be completed</span>
            </div>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              {errors.map((err, i) => (
                <li key={`${err.code}-${i}`}>{err.message}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Upcoming / Taken slots grouped by day */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Select an available time slot
          </h3>

          {dayGroups.size === 0 ? (
            <p className="rounded-lg border border-slate-200 p-4 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400">
              No upcoming slots are scheduled on this offer.
            </p>
          ) : (
            <div className="space-y-3">
              {[...dayGroups.entries()].map(([dayLabel, slots]) => (
                <div key={dayLabel} className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {dayLabel}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {slots.map((slot) => {
                      const avail = getSlotAvailability(state, offer.id, slot, now);
                      const endTs = slot.startsAt + offer.durationMin * 60_000;
                      const isSelected = selectedSlotId === slot.id && avail === 'Available';
                      const isBlocked = avail !== 'Available';

                      return (
                        <button
                          key={slot.id}
                          type="button"
                          aria-disabled={isBlocked ? 'true' : undefined}
                          aria-pressed={isSelected}
                          onClick={() => {
                            if (isBlocked) {
                              handleBlockedSlotClick(slot.id);
                            } else {
                              setSelectedSlotId(slot.id);
                              setErrors([]);
                            }
                          }}
                          className={`flex min-h-[44px] items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                            isBlocked
                              ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400'
                              : isSelected
                                ? 'border-blue-700 bg-blue-50 text-blue-900 ring-1 ring-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-100'
                                : 'border-slate-300 bg-white text-slate-900 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-blue-400'
                          }`}
                        >
                          <span className="flex flex-col text-left">
                            <span className="flex items-center gap-1.5 font-mono text-xs font-medium">
                              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                {formatTimeOnly(slot.startsAt)} – {formatTimeOnly(endTs)}
                              </span>
                            </span>
                            {avail === 'Available' && (
                              <span className="pl-5 text-[11px] font-normal opacity-80">
                                Starts {formatStartsInShort(slot.startsAt, now)}
                              </span>
                            )}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold">
                            {avail === 'Available' ? (
                              <span className="text-emerald-700 dark:text-emerald-400">Available</span>
                            ) : (
                              <>
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                <span>Taken</span>
                              </>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Earlier / Passed slots collapsed */}
          {pastSlots.length > 0 && (
            <details className="rounded-lg border border-slate-200 dark:border-slate-800">
              <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <span>Earlier slots ({pastSlots.length})</span>
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </summary>
              <div className="grid grid-cols-1 gap-2 border-t border-slate-200 p-3 sm:grid-cols-2 dark:border-slate-800">
                {pastSlots.map((slot) => {
                  const avail = getSlotAvailability(state, offer.id, slot, now);
                  const isTaken = avail === 'Taken';
                  const endTs = slot.startsAt + offer.durationMin * 60_000;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      aria-disabled="true"
                      onClick={() => handleBlockedSlotClick(slot.id)}
                      className="flex min-h-[44px] cursor-not-allowed items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-left text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400"
                    >
                      <span className="font-mono">
                        {getDayLabel(slot.startsAt)}, {formatTimeOnly(slot.startsAt)} – {formatTimeOnly(endTs)}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-semibold">
                        {isTaken && <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />}
                        <span>{isTaken ? 'Passed · Taken' : 'Passed'}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </details>
          )}
        </div>

        {/* Balance impact & Confirm */}
        <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          {selectedSlot && (
            <p
              className={`rounded-lg px-3 py-2 text-xs font-medium ${
                selectedIsNearTerm
                  ? 'border border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300'
              }`}
            >
              {selectedIsNearTerm
                ? 'Heads up: This slot starts in under 2 hours — if you cancel later, only 50% (rounded down) is refunded.'
                : 'Flexible cancellation: Cancel 2+ hours before start for a 100% credit refund.'}
            </p>
          )}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <CalendarClock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              {selectedSlotId ? (
                <span className="font-mono text-xs font-semibold sm:text-sm">
                  Cost {offer.cost}, balance after booking {balance - offer.cost}
                </span>
              ) : (
                <span>Select an available slot to continue</span>
              )}
            </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!selectedSlotId || submitting}
              onClick={handleConfirm}
              className="min-h-[44px] rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
            >
              {submitting ? 'Booking...' : 'Confirm booking'}
            </button>
          </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
