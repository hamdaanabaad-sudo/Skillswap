import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock,
  Plus,
  Star,
  Trash2,
  XCircle,
} from 'lucide-react';
import { CATEGORIES, DURATIONS, LEVELS } from '../core/config.ts';
import {
  createOffer,
  formatTimeRange,
  getMentorLeaderboard,
  getOfferRating,
  getOpenSlots,
} from '../core/rules.ts';
import type {
  AppState,
  BookingStatus,
  RuleError,
} from '../core/types.ts';

interface MentorDeskViewProps {
  state: AppState;
  currentMemberId: string;
  now: number;
  onCreateOffer: (payload: {
    mentorId: string;
    title: string;
    category: string;
    level: string;
    durationMin: number;
    cost: number;
    slotStarts: string[];
  }) => Promise<{ ok: boolean; errors?: RuleError[] }>;
  onCompleteSession: (bookingId: string) => Promise<void>;
}

function toDatetimeLocalValue(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const mi = pad(d.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

export function MentorDeskView({
  state,
  currentMemberId,
  now,
  onCreateOffer,
  onCompleteSession,
}: MentorDeskViewProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [level, setLevel] = useState<string>(LEVELS[0]);
  const [durationMin, setDurationMin] = useState<number>(60);
  const [costInput, setCostInput] = useState<string>('2');
  const [slotInputs, setSlotInputs] = useState<string[]>(['']);
  const [formErrors, setFormErrors] = useState<RuleError[]>([]);
  const [submittingOffer, setSubmittingOffer] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);

  const memberById = new Map(state.members.map((m) => [m.id, m.name]));
  const myOffers = state.offers.filter((o) => o.mentorId === currentMemberId);
  const myOfferBookings = state.bookings
    .filter((b) => b.mentorId === currentMemberId)
    .slice()
    .sort((a, b) => a.startsAt - b.startsAt);

  const leaderboard = getMentorLeaderboard(state);

  const fieldError = (fieldName: string): string | undefined =>
    formErrors.find((e) => e.field === fieldName)?.message;

  const addQuickSlot = (ts: number) => {
    const val = toDatetimeLocalValue(ts);
    setSlotInputs((prev) => {
      if (prev.length === 1 && prev[0].trim() === '') {
        return [val];
      }
      if (prev.length >= 10) {
        return prev;
      }
      return [...prev, val];
    });
  };

  const handleSubmitOffer = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingOffer) return;

    const parsedCost = costInput.trim() === '' ? Number.NaN : Number(costInput.trim());
    const nonEmptyEntries = slotInputs
      .map((raw, origIdx) => ({ val: raw.trim(), origIdx }))
      .filter((item) => item.val !== '');
    const cleanedSlots = nonEmptyEntries.map((item) => item.val);

    const remapSlotErrors = (errs: RuleError[]): RuleError[] =>
      errs.map((err) => {
        if (!err.field || !err.field.startsWith('slot-')) return err;
        const compressedIdx = Number(err.field.slice(5));
        const entry = nonEmptyEntries[compressedIdx];
        if (!entry) return err;
        const origIdx = entry.origIdx;
        const updatedMsg = err.message.replace(
          new RegExp(`^Slot ${compressedIdx + 1}\\b`),
          `Slot ${origIdx + 1}`,
        );
        return {
          ...err,
          field: `slot-${origIdx}`,
          message: updatedMsg,
        };
      });

    // Run client-side pure check first so all field errors map cleanly if invalid
    const precheck = createOffer(
      state,
      {
        mentorId: currentMemberId,
        title,
        category,
        level,
        durationMin,
        cost: parsedCost,
        slotStarts: cleanedSlots,
      },
      Date.now(),
    );

    if (!precheck.ok) {
      setFormErrors(remapSlotErrors(precheck.errors));
      return;
    }

    setSubmittingOffer(true);
    setFormErrors([]);
    const res = await onCreateOffer({
      mentorId: currentMemberId,
      title,
      category,
      level,
      durationMin,
      cost: parsedCost,
      slotStarts: cleanedSlots,
    });
    setSubmittingOffer(false);

    if (!res.ok) {
      setFormErrors(remapSlotErrors(res.errors || []));
      return;
    }

    // Reset form on success
    setTitle('');
    setCategory(CATEGORIES[0]);
    setLevel(LEVELS[0]);
    setDurationMin(60);
    setCostInput('2');
    setSlotInputs(['']);
    setFormErrors([]);
  };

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

  return (
    <section aria-labelledby="mentor-heading" className="space-y-8">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1
          id="mentor-heading"
          className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white"
        >
          Mentor Desk
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Publish new skill offers, track bookings on your sessions, and earn credits upon completion.
        </p>
      </div>

      {/* Create an Offer Form */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Create an offer
        </h2>

        {formErrors.length > 0 && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/70 dark:text-red-100"
          >
            <div className="flex items-center gap-2 font-semibold">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Please fix the following before publishing:</span>
            </div>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              {formErrors.map((err, i) => (
                <li key={`${err.code}-${i}`}>{err.message}</li>
              ))}
            </ul>
          </div>
        )}

        <form onSubmit={handleSubmitOffer} noValidate className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="offer-title"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Skill title (3–60 characters)
              </label>
              <input
                id="offer-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                aria-invalid={Boolean(fieldError('title'))}
                aria-describedby={fieldError('title') ? 'err-offer-title' : undefined}
                placeholder="e.g. React Hooks Workshop"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              {fieldError('title') && (
                <p id="err-offer-title" className="mt-1 text-xs font-medium text-red-700 dark:text-red-400">
                  {fieldError('title')}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="offer-category"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Category
              </label>
              <select
                id="offer-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                aria-describedby={fieldError('category') ? 'err-offer-category' : undefined}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {fieldError('category') && (
                <p id="err-offer-category" className="mt-1 text-xs font-medium text-red-700 dark:text-red-400">
                  {fieldError('category')}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="offer-level"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Level
              </label>
              <select
                id="offer-level"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                aria-describedby={fieldError('level') ? 'err-offer-level' : undefined}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
              {fieldError('level') && (
                <p id="err-offer-level" className="mt-1 text-xs font-medium text-red-700 dark:text-red-400">
                  {fieldError('level')}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="offer-duration"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Duration (minutes)
              </label>
              <select
                id="offer-duration"
                value={durationMin}
                onChange={(e) => setDurationMin(Number(e.target.value))}
                aria-describedby={fieldError('durationMin') ? 'err-offer-duration' : undefined}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {DURATIONS.map((d) => (
                  <option key={d} value={d}>
                    {d} minutes
                  </option>
                ))}
              </select>
              {fieldError('durationMin') && (
                <p id="err-offer-duration" className="mt-1 text-xs font-medium text-red-700 dark:text-red-400">
                  {fieldError('durationMin')}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="offer-cost"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Cost (1–5 credits)
              </label>
              <input
                id="offer-cost"
                type="number"
                min={1}
                max={5}
                step={1}
                value={costInput}
                onChange={(e) => setCostInput(e.target.value)}
                aria-invalid={Boolean(fieldError('cost'))}
                aria-describedby={fieldError('cost') ? 'err-offer-cost' : undefined}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              {fieldError('cost') && (
                <p id="err-offer-cost" className="mt-1 text-xs font-medium text-red-700 dark:text-red-400">
                  {fieldError('cost')}
                </p>
              )}
            </div>
          </div>

          {/* Repeatable Slot Rows + Quick Chips */}
          <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Available time slots (1–10 future slots)
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => addQuickSlot(Date.now() + 60 * 60_000)}
                  className="min-h-[36px] rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  +1 h
                </button>
                <button
                  type="button"
                  onClick={() => addQuickSlot(Date.now() + 90 * 60_000)}
                  className="min-h-[36px] rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  +90 min
                </button>
                <button
                  type="button"
                  onClick={() => addQuickSlot(Date.now() + 3 * 60 * 60_000)}
                  className="min-h-[36px] rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  +3 h
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tmrw = new Date();
                    tmrw.setDate(tmrw.getDate() + 1);
                    tmrw.setHours(10, 0, 0, 0);
                    addQuickSlot(tmrw.getTime());
                  }}
                  className="min-h-[36px] rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Tomorrow 10:00
                </button>
              </div>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tip: Use <strong>+90 min</strong> to create a near-term slot for testing the 50% late-cancel rule, or <strong>+3 h</strong> for full refunds.
            </p>

            {fieldError('slots') && (
              <p id="err-offer-slots" className="text-xs font-medium text-red-700 dark:text-red-400">
                {fieldError('slots')}
              </p>
            )}

            <div className="space-y-2">
              {slotInputs.map((slotVal, idx) => {
                const slotErr = fieldError(`slot-${idx}`);
                return (
                  <div key={idx} className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <label htmlFor={`slot-input-${idx}`} className="sr-only">
                        Slot {idx + 1} date and time
                      </label>
                      <input
                        id={`slot-input-${idx}`}
                        type="datetime-local"
                        value={slotVal}
                        onChange={(e) => {
                          const next = [...slotInputs];
                          next[idx] = e.target.value;
                          setSlotInputs(next);
                        }}
                        aria-invalid={Boolean(slotErr)}
                        aria-describedby={slotErr ? `err-slot-${idx}` : undefined}
                        className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        aria-label={`Remove slot ${idx + 1}`}
                        onClick={() => {
                          if (slotInputs.length === 1) {
                            setSlotInputs(['']);
                          } else {
                            setSlotInputs(slotInputs.filter((_, i) => i !== idx));
                          }
                        }}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    {slotErr && (
                      <p id={`err-slot-${idx}`} className="text-xs font-medium text-red-700 dark:text-red-400">
                        {slotErr}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                disabled={slotInputs.length >= 10}
                onClick={() => setSlotInputs((prev) => [...prev, ''])}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add slot</span>
              </button>

              <button
                type="submit"
                disabled={submittingOffer}
                className="min-h-[44px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
              >
                {submittingOffer ? 'Publishing...' : 'Publish offer'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* My Offers */}
      <div className="space-y-3">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          My offers ({myOffers.length})
        </h2>
        {myOffers.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            You haven&apos;t created any offers yet. Use the form above to publish your first skill session.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {myOffers.map((offer) => {
              const openCount = getOpenSlots(state, offer, now).length;
              const rating = getOfferRating(state, offer);
              const offerBookings = state.bookings.filter((b) => b.offerId === offer.id);
              const earned = offerBookings
                .filter((b) => b.status === 'Completed')
                .reduce((acc, b) => acc + b.cost, 0);
              const pending = offerBookings
                .filter((b) => b.status === 'Booked')
                .reduce((acc, b) => acc + b.cost, 0);

              return (
                <div
                  key={offer.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {offer.category} · {offer.level} · {offer.durationMin} min
                  </p>
                  <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                    {offer.title}
                  </h3>
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Rating</span>
                      <p className="mt-0.5 flex items-center gap-1 font-mono font-semibold text-slate-900 dark:text-slate-100">
                        <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
                        <span>{rating.display}</span>
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Open / Total slots</span>
                      <p className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                        {openCount} / {offer.slots.length}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Earned credits</span>
                      <p className="mt-0.5 font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                        +{earned}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Pending (Booked)</span>
                      <p className="mt-0.5 font-mono font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                        {pending}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bookings on My Offers (sorted earliest start time first) */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Bookings on my offers ({myOfferBookings.length})
        </h2>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          Mentors earn credits only once a session starts and you press <strong>Mark completed</strong>.
        </p>

        {myOfferBookings.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
            No learners have booked your offers yet.
          </p>
        ) : (
          <>
            <div className="mt-4 hidden overflow-x-auto sm:block">
              <table className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">Bookings on your offers sorted by start time</caption>
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-400">
                    <th scope="col" className="py-2.5 pr-4">Booking ID</th>
                    <th scope="col" className="py-2.5 pr-4">Learner</th>
                    <th scope="col" className="py-2.5 pr-4">Offer</th>
                    <th scope="col" className="py-2.5 pr-4">Time</th>
                    <th scope="col" className="py-2.5 pr-4 text-right">Credits</th>
                    <th scope="col" className="py-2.5 pr-4">Status</th>
                    <th scope="col" className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {myOfferBookings.map((b) => {
                    const learnerName = memberById.get(b.learnerId) || 'Learner';
                    const canComplete = b.status === 'Booked' && now >= b.startsAt;
                    return (
                      <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 pr-4 font-mono text-xs font-bold text-slate-700 dark:text-slate-300">
                          {b.id}
                        </td>
                        <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">
                          {learnerName}
                        </td>
                        <td className="py-3 pr-4 text-slate-800 dark:text-slate-200">{b.offerTitle}</td>
                        <td className="py-3 pr-4 font-mono text-xs text-slate-600 whitespace-nowrap dark:text-slate-400">
                          {formatTimeRange(b.startsAt, b.endsAt)}
                        </td>
                        <td className="py-3 pr-4 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                          {b.cost}
                        </td>
                        <td className="py-3 pr-4 whitespace-nowrap">{renderStatusBadge(b.status)}</td>
                        <td className="py-3 text-right">
                          <div className="inline-flex flex-col items-end gap-0.5">
                            <button
                              type="button"
                              aria-disabled={!canComplete ? 'true' : undefined}
                              disabled={completingId === b.id}
                              onClick={async () => {
                                setCompletingId(b.id);
                                await onCompleteSession(b.id);
                                setCompletingId(null);
                              }}
                              className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                                canComplete
                                  ? 'bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-700'
                                  : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-400'
                              }`}
                            >
                              {completingId === b.id ? 'Completing...' : 'Mark completed'}
                            </button>
                            {b.status === 'Booked' && (
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {canComplete ? `Ready · +${b.cost} cr` : 'Unlocks at start'}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked cards */}
            <div className="mt-4 space-y-3 sm:hidden">
              {myOfferBookings.map((b) => {
                const learnerName = memberById.get(b.learnerId) || 'Learner';
                const canComplete = b.status === 'Booked' && now >= b.startsAt;
                return (
                  <div
                    key={b.id}
                    className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-400">
                        {b.id}
                      </span>
                      {renderStatusBadge(b.status)}
                    </div>
                    <p className="mt-1 font-semibold text-slate-900 dark:text-white">
                      {b.offerTitle}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Learner: {learnerName} · {b.cost} {b.cost === 1 ? 'credit' : 'credits'}
                    </p>
                    <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
                      {formatTimeRange(b.startsAt, b.endsAt)}
                    </p>
                    <p className="mt-1 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {canComplete
                        ? `Session started — ready to earn +${b.cost}`
                        : b.status === 'Booked'
                          ? 'Unlocks once start time arrives'
                          : b.status === 'Completed'
                            ? `Completed · earned +${b.cost}`
                            : 'Cancelled — no payout'}
                    </p>
                    <button
                      type="button"
                      aria-disabled={!canComplete ? 'true' : undefined}
                      disabled={completingId === b.id}
                      onClick={async () => {
                        setCompletingId(b.id);
                        await onCompleteSession(b.id);
                        setCompletingId(null);
                      }}
                      className={`mt-3 min-h-[44px] w-full rounded-lg px-3 py-2 text-xs font-semibold ${
                        canComplete
                          ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                          : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {completingId === b.id ? 'Completing...' : 'Mark completed'}
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Optional Enhancement: Top Mentors Leaderboard */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Award className="h-5 w-5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Mentor Leaderboard
          </h2>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <caption className="sr-only">Top mentors by completed sessions and average rating</caption>
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-400">
                <th scope="col" className="py-2 pr-3">Rank</th>
                <th scope="col" className="py-2 pr-3">Mentor</th>
                <th scope="col" className="py-2 pr-3 text-right">Completed</th>
                <th scope="col" className="py-2 pr-3 text-right">Rating</th>
                <th scope="col" className="py-2 text-right">Earned</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {leaderboard.map((row, idx) => {
                const isCurrent = row.member.id === currentMemberId;
                return (
                  <tr
                    key={row.member.id}
                    className={
                      isCurrent
                        ? 'bg-blue-50 font-semibold dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }
                  >
                    <td className="py-2.5 pr-3 font-mono text-xs tabular-nums">#{idx + 1}</td>
                    <td className="py-2.5 pr-3 text-slate-900 dark:text-slate-100">
                      {row.member.name} {isCurrent ? '(You)' : ''}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {row.completedSessions}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {row.ratingDisplay}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      +{row.earnedCredits}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
