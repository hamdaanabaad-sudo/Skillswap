import {
  CATEGORIES,
  DURATIONS,
  FULL_REFUND_WINDOW_MS,
  LATE_REFUND_RATE,
  LEVELS,
  MAX_ACTIVE_BOOKINGS,
  MAX_COST,
  MIN_COST,
  MSG,
  START_CREDITS,
  STATE_VERSION,
} from './config.ts';
import type {
  AppState,
  AuditResult,
  Booking,
  CancellationPreview,
  LedgerEntry,
  MarketFilterOptions,
  Member,
  Offer,
  OfferSlot,
  RuleError,
  RuleResult,
  SkillCategory,
  SkillLevel,
  SlotAvailability,
} from './types.ts';

const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/**
 * Formats an epoch timestamp in the local timezone cleanly using Intl.DateTimeFormat.
 */
export function formatDateTime(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function formatTimeOnly(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function formatTimeRange(startsAt: number, endsAt: number): string {
  return `${formatDateTime(startsAt)} - ${formatTimeOnly(endsAt)}`;
}

/**
 * Generates a unique booking ID like "BK-A9F3K2" using crypto.getRandomValues
 * with a Math.random fallback, regenerating on collision.
 */
export function generateBookingId(existingBookings: readonly Booking[]): string {
  const existing = new Set(existingBookings.map((b) => b.id));
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    const bytes = new Uint8Array(6);
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
      globalThis.crypto.getRandomValues(bytes);
      for (let i = 0; i < 6; i++) {
        code += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
      }
    } else {
      for (let i = 0; i < 6; i++) {
        code += ID_ALPHABET[Math.floor(Math.random() * ID_ALPHABET.length)];
      }
    }
    const candidate = `BK-${code}`;
    if (!existing.has(candidate)) {
      return candidate;
    }
  }
  return `BK-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

function generateId(prefix: string, existingIds: Set<string>): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    const bytes = new Uint8Array(6);
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
      globalThis.crypto.getRandomValues(bytes);
      for (let i = 0; i < 6; i++) {
        code += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
      }
    } else {
      for (let i = 0; i < 6; i++) {
        code += ID_ALPHABET[Math.floor(Math.random() * ID_ALPHABET.length)];
      }
    }
    const candidate = `${prefix}-${code}`;
    if (!existingIds.has(candidate)) {
      return candidate;
    }
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}`;
}

/**
 * Derives a member's credit balance directly from START_CREDITS + ledger entries.
 * Balances are never stored separately so wallet and ledger can never drift.
 */
export function getMemberBalance(state: AppState, memberId: string): number {
  let sum = 0;
  for (const entry of state.ledger) {
    if (entry.memberId === memberId) {
      sum += entry.amount;
    }
  }
  return START_CREDITS + sum;
}

/**
 * Returns the active (Booked or Completed) booking occupying a slot, if any.
 * Cancelled bookings do not occupy a slot (so the slot reopens).
 */
export function getActiveSlotBooking(state: AppState, offerId: string, slotId: string): Booking | undefined {
  return state.bookings.find(
    (b) => b.offerId === offerId && b.slotId === slotId && (b.status === 'Booked' || b.status === 'Completed'),
  );
}

/**
 * Derives whether a slot is Available, Taken, or Passed at `now`.
 */
export function getSlotAvailability(
  state: AppState,
  offerId: string,
  slot: OfferSlot,
  now: number = Date.now(),
): SlotAvailability {
  const occupying = getActiveSlotBooking(state, offerId, slot.id);
  if (occupying) {
    return 'Taken';
  }
  if (slot.startsAt <= now) {
    return 'Passed';
  }
  return 'Available';
}

/**
 * Returns upcoming open slots for an offer sorted chronologically.
 */
export function getOpenSlots(state: AppState, offer: Offer, now: number = Date.now()): OfferSlot[] {
  return [...offer.slots]
    .filter((s) => getSlotAvailability(state, offer.id, s, now) === 'Available')
    .sort((a, b) => a.startsAt - b.startsAt);
}

/**
 * Computes offer average rating from baseRatingSum/Count plus rated Completed bookings.
 * Unrated offers return avg: 0, count: 0, display: "New".
 */
export function getOfferRating(
  state: AppState,
  offer: Offer,
): { avg: number; count: number; display: string } {
  let sum = offer.baseRatingSum || 0;
  let count = offer.baseRatingCount || 0;
  for (const b of state.bookings) {
    if (b.offerId === offer.id && b.status === 'Completed' && typeof b.rating === 'number') {
      sum += b.rating;
      count += 1;
    }
  }
  if (count === 0) {
    return { avg: 0, count: 0, display: 'New' };
  }
  const avg = Math.round((sum / count) * 10) / 10;
  return { avg, count, display: `${avg.toFixed(1)} (${count})` };
}

/**
 * Overlap check: [aStart, aEnd) and [bStart, bEnd) overlap iff aStart < bEnd && bStart < aEnd.
 * Back-to-back sessions (aEnd === bStart) do NOT overlap.
 */
export function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Audits credit conservation and ledger invariants across the entire state.
 * Every member: balance === 10 + sum(ledger)
 * Global: sum(balances) + escrow + pool === 10 * members.length
 */
export function auditCredits(state: AppState): AuditResult {
  const issues: string[] = [];
  const memberIds = new Set(state.members.map((m) => m.id));

  for (const entry of state.ledger) {
    if (!memberIds.has(entry.memberId)) {
      issues.push(`Ledger entry ${entry.id} references unknown member ${entry.memberId}.`);
    }
    if (!Number.isInteger(entry.amount)) {
      issues.push(`Ledger entry ${entry.id} has non-integer amount ${entry.amount}.`);
    }
  }

  const perMember = state.members.map((m) => {
    let ledgerSum = 0;
    for (const entry of state.ledger) {
      if (entry.memberId === m.id) {
        ledgerSum += entry.amount;
      }
    }
    const balance = START_CREDITS + ledgerSum;
    const matches = balance === START_CREDITS + ledgerSum && balance >= 0;
    if (balance < 0) {
      issues.push(`Member ${m.name} (${m.id}) has negative balance ${balance}.`);
    }
    return {
      memberId: m.id,
      name: m.name,
      balance,
      ledgerSum,
      matches,
    };
  });

  const totalBalances = perMember.reduce((acc, item) => acc + item.balance, 0);
  let escrow = 0;
  let pool = 0;

  for (const b of state.bookings) {
    if (b.status === 'Booked') {
      escrow += b.cost;
    } else if (b.status === 'Cancelled') {
      const refund = typeof b.refundAmount === 'number' ? b.refundAmount : 0;
      pool += b.cost - refund;
    }
  }

  const totalExpected = START_CREDITS * state.members.length;
  const totalActual = totalBalances + escrow + pool;
  if (totalActual !== totalExpected) {
    issues.push(
      `Global credit conservation failed: balances(${totalBalances}) + escrow(${escrow}) + pool(${pool}) = ${totalActual}, expected ${totalExpected}.`,
    );
  }

  // Verify no duplicate earning entries for the same booking
  const earningBookingIds = new Set<string>();
  for (const entry of state.ledger) {
    if (entry.type === 'earning') {
      if (earningBookingIds.has(entry.bookingId)) {
        issues.push(`Duplicate earning ledger entry for booking ${entry.bookingId}.`);
      }
      earningBookingIds.add(entry.bookingId);
    }
  }

  return {
    ok: issues.length === 0,
    memberCount: state.members.length,
    totalExpected,
    totalBalances,
    escrow,
    pool,
    totalActual,
    perMember,
    issues,
  };
}

/**
 * Clones state safely before mutation so failed operations never alter input state.
 */
function cloneState(state: AppState): AppState {
  return {
    version: state.version ?? STATE_VERSION,
    seededAt: state.seededAt,
    members: state.members.map((m) => ({ ...m })),
    offers: state.offers.map((o) => ({
      ...o,
      slots: o.slots.map((s) => ({ ...s })),
    })),
    bookings: state.bookings.map((b) => ({ ...b })),
    ledger: state.ledger.map((l) => ({ ...l })),
  };
}

/**
 * 5.1 bookSlot(state, { learnerId, offerId, slotId }, now)
 * Validates all 7 checks in exact order. If check 1 or 2 fails, returns only that error.
 * Otherwise collects all failures from checks 3..7 and returns them without mutating state.
 */
export function bookSlot(
  state: AppState,
  args: { learnerId: string; offerId: string; slotId: string },
  now: number = Date.now(),
): RuleResult<{
  booking: Booking;
  offer: Offer;
  mentor: Member;
  newBalance: number;
}> {
  const { learnerId, offerId, slotId } = args;
  const learner = state.members.find((m) => m.id === learnerId);
  const offer = state.offers.find((o) => o.id === offerId);
  const slot = offer ? offer.slots.find((s) => s.id === slotId) : undefined;

  // 1. NOT_FOUND
  if (!learner || !offer || !slot) {
    return { ok: false, errors: [{ code: 'NOT_FOUND', message: MSG.NOT_FOUND }] };
  }

  // 2. OWN_OFFER
  if (offer.mentorId === learnerId) {
    return { ok: false, errors: [{ code: 'OWN_OFFER', message: MSG.OWN_OFFER }] };
  }

  const errors: RuleError[] = [];
  const startsAt = slot.startsAt;
  const endsAt = startsAt + offer.durationMin * 60_000;

  // 3. SLOT_PAST
  if (startsAt <= now) {
    errors.push({ code: 'SLOT_PAST', message: MSG.SLOT_PAST });
  }

  // 4. SLOT_TAKEN
  const existingOnSlot = getActiveSlotBooking(state, offerId, slotId);
  if (existingOnSlot) {
    if (existingOnSlot.learnerId === learnerId) {
      errors.push({ code: 'SLOT_TAKEN', message: MSG.SLOT_TAKEN_SELF(existingOnSlot.id) });
    } else {
      errors.push({ code: 'SLOT_TAKEN', message: MSG.SLOT_TAKEN_OTHER });
    }
  }

  // 5. LIMIT
  const activeLearnerBookings = state.bookings.filter(
    (b) => b.learnerId === learnerId && b.status === 'Booked',
  );
  if (activeLearnerBookings.length >= MAX_ACTIVE_BOOKINGS) {
    errors.push({ code: 'LIMIT', message: MSG.LIMIT });
  }

  // 6. TIME_CLASH (compare with Booked sessions as learner AND as mentor)
  const memberActiveBookings = state.bookings.filter(
    (b) => b.status === 'Booked' && (b.learnerId === learnerId || b.mentorId === learnerId),
  );
  for (const b of memberActiveBookings) {
    if (intervalsOverlap(startsAt, endsAt, b.startsAt, b.endsAt)) {
      const startStr = formatDateTime(b.startsAt);
      const endStr = formatTimeOnly(b.endsAt);
      const message =
        b.mentorId === learnerId
          ? MSG.TIME_CLASH_MENTOR(b.offerTitle, startStr, endStr)
          : MSG.TIME_CLASH_LEARNER(b.offerTitle, startStr, endStr);
      errors.push({ code: 'TIME_CLASH', message });
      break;
    }
  }

  // 7. NO_CREDITS
  const balance = getMemberBalance(state, learnerId);
  if (balance < offer.cost) {
    errors.push({ code: 'NO_CREDITS', message: MSG.NO_CREDITS(offer.cost, balance) });
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const mentor = state.members.find((m) => m.id === offer.mentorId);
  if (!mentor) {
    return { ok: false, errors: [{ code: 'NOT_FOUND', message: MSG.NOT_FOUND }] };
  }

  const nextState = cloneState(state);
  const bookingId = generateBookingId(nextState.bookings);
  const booking: Booking = {
    id: bookingId,
    offerId: offer.id,
    slotId: slot.id,
    learnerId,
    mentorId: offer.mentorId,
    offerTitle: offer.title,
    startsAt,
    endsAt,
    cost: offer.cost,
    status: 'Booked',
    createdAt: now,
  };

  const ledgerId = generateId('LD', new Set(nextState.ledger.map((l) => l.id)));
  const ledgerEntry: LedgerEntry = {
    id: ledgerId,
    memberId: learnerId,
    type: 'booking',
    amount: -offer.cost,
    bookingId,
    offerId: offer.id,
    offerTitle: offer.title,
    at: now,
    note: `Booked "${offer.title}" with ${mentor.name}`,
  };

  nextState.bookings.push(booking);
  nextState.ledger.push(ledgerEntry);

  const newBalance = getMemberBalance(nextState, learnerId);

  return {
    ok: true,
    state: nextState,
    result: {
      booking,
      offer,
      mentor,
      newBalance,
    },
  };
}

function formatDurationUntil(ms: number): string {
  if (ms <= 0) {
    return 'already started';
  }
  const totalMinutes = Math.round(ms / 60_000);
  if (totalMinutes < 60) {
    return `starts in ${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (mins === 0) {
    return `starts in ${hours} h`;
  }
  return `starts in ${hours} h ${mins} min`;
}

/**
 * 5.2 previewCancellation(state, { bookingId }, now)
 * Computes the refund amount, tier, and human explanation prior to confirming cancellation.
 */
export function previewCancellation(
  state: AppState,
  args: { bookingId: string },
  now: number = Date.now(),
): CancellationPreview | null {
  const booking = state.bookings.find((b) => b.id === args.bookingId);
  if (!booking) {
    return null;
  }
  const msBefore = booking.startsAt - now;
  const isFull = msBefore >= FULL_REFUND_WINDOW_MS;
  const refund = isFull ? booking.cost : Math.floor(booking.cost * LATE_REFUND_RATE);
  const tier: 'full' | 'partial' = isFull ? 'full' : 'partial';
  const creditWord = refund === 1 ? 'credit' : 'credits';
  const timingDesc = msBefore <= 0 ? 'the session has already started' : `the session ${formatDurationUntil(msBefore)}`;

  const explanation = isFull
    ? `You'll get ${refund} ${creditWord} back (full refund, because ${timingDesc}).`
    : `You'll get ${refund} ${creditWord} back (50% of ${booking.cost}, rounded down, because ${timingDesc}).`;

  return {
    refund,
    tier,
    explanation,
    msBefore,
    cost: booking.cost,
  };
}

/**
 * 5.2 cancelBooking(state, { bookingId, actorId }, now)
 */
export function cancelBooking(
  state: AppState,
  args: { bookingId: string; actorId: string },
  now: number = Date.now(),
): RuleResult<{
  booking: Booking;
  refund: number;
  tier: 'full' | 'partial';
  newBalance: number;
}> {
  const { bookingId, actorId } = args;
  const booking = state.bookings.find((b) => b.id === bookingId);
  if (!booking) {
    return { ok: false, errors: [{ code: 'NOT_FOUND', message: MSG.BOOKING_NOT_FOUND }] };
  }

  if (booking.status === 'Completed') {
    return { ok: false, errors: [{ code: 'CANCEL_COMPLETED', message: MSG.CANCEL_COMPLETED }] };
  }
  if (booking.status === 'Cancelled') {
    return { ok: false, errors: [{ code: 'CANCEL_ALREADY', message: MSG.CANCEL_ALREADY }] };
  }
  if (booking.learnerId !== actorId) {
    return { ok: false, errors: [{ code: 'CANCEL_NOT_LEARNER', message: MSG.CANCEL_NOT_LEARNER }] };
  }

  const msBefore = booking.startsAt - now;
  const isFull = msBefore >= FULL_REFUND_WINDOW_MS;
  const refund = isFull ? booking.cost : Math.floor(booking.cost * LATE_REFUND_RATE);
  const tier: 'full' | 'partial' = isFull ? 'full' : 'partial';

  const nextState = cloneState(state);
  const target = nextState.bookings.find((b) => b.id === bookingId)!;
  target.status = 'Cancelled';
  target.cancelledAt = now;
  target.refundAmount = refund;

  const ledgerId = generateId('LD', new Set(nextState.ledger.map((l) => l.id)));
  const ledgerEntry: LedgerEntry = {
    id: ledgerId,
    memberId: booking.learnerId,
    type: 'refund',
    amount: refund,
    bookingId: booking.id,
    offerId: booking.offerId,
    offerTitle: booking.offerTitle,
    at: now,
    note: isFull
      ? `Full refund (${refund}/${booking.cost}) for "${booking.offerTitle}"`
      : `50% late-cancel refund (${refund}/${booking.cost}, rounded down) for "${booking.offerTitle}"`,
  };
  nextState.ledger.push(ledgerEntry);

  const newBalance = getMemberBalance(nextState, booking.learnerId);

  return {
    ok: true,
    state: nextState,
    result: {
      booking: target,
      refund,
      tier,
      newBalance,
    },
  };
}

/**
 * 5.3 completeSession(state, { bookingId, actorId }, now)
 */
export function completeSession(
  state: AppState,
  args: { bookingId: string; actorId: string },
  now: number = Date.now(),
): RuleResult<{
  booking: Booking;
  earned: number;
  newBalance: number;
}> {
  const { bookingId, actorId } = args;
  const booking = state.bookings.find((b) => b.id === bookingId);
  if (!booking) {
    return { ok: false, errors: [{ code: 'NOT_FOUND', message: MSG.BOOKING_NOT_FOUND }] };
  }

  if (booking.mentorId !== actorId) {
    return { ok: false, errors: [{ code: 'COMPLETE_NOT_MENTOR', message: MSG.COMPLETE_NOT_MENTOR }] };
  }
  if (booking.status === 'Cancelled') {
    return { ok: false, errors: [{ code: 'COMPLETE_CANCELLED', message: MSG.COMPLETE_CANCELLED }] };
  }
  if (booking.status === 'Completed') {
    return { ok: false, errors: [{ code: 'COMPLETE_ALREADY', message: MSG.COMPLETE_ALREADY }] };
  }
  if (now < booking.startsAt) {
    return {
      ok: false,
      errors: [{ code: 'COMPLETE_TOO_EARLY', message: MSG.COMPLETE_TOO_EARLY(formatDateTime(booking.startsAt)) }],
    };
  }

  const nextState = cloneState(state);
  const target = nextState.bookings.find((b) => b.id === bookingId)!;
  target.status = 'Completed';
  target.completedAt = now;

  const learner = nextState.members.find((m) => m.id === booking.learnerId);
  const ledgerId = generateId('LD', new Set(nextState.ledger.map((l) => l.id)));
  const ledgerEntry: LedgerEntry = {
    id: ledgerId,
    memberId: booking.mentorId,
    type: 'earning',
    amount: booking.cost,
    bookingId: booking.id,
    offerId: booking.offerId,
    offerTitle: booking.offerTitle,
    at: now,
    note: `Earned teaching "${booking.offerTitle}" for ${learner ? learner.name : 'learner'}`,
  };
  nextState.ledger.push(ledgerEntry);

  const newBalance = getMemberBalance(nextState, booking.mentorId);

  return {
    ok: true,
    state: nextState,
    result: {
      booking: target,
      earned: booking.cost,
      newBalance,
    },
  };
}

/**
 * 5.4 rateSession(state, { bookingId, actorId, rating }, now)
 */
export function rateSession(
  state: AppState,
  args: { bookingId: string; actorId: string; rating: number },
  now: number = Date.now(),
): RuleResult<{
  booking: Booking;
  offerRating: { avg: number; count: number; display: string };
}> {
  const { bookingId, actorId, rating } = args;
  const booking = state.bookings.find((b) => b.id === bookingId);
  if (!booking) {
    return { ok: false, errors: [{ code: 'NOT_FOUND', message: MSG.BOOKING_NOT_FOUND }] };
  }

  if (booking.learnerId !== actorId) {
    return { ok: false, errors: [{ code: 'RATE_NOT_LEARNER', message: MSG.RATE_NOT_LEARNER }] };
  }
  if (booking.status !== 'Completed') {
    return { ok: false, errors: [{ code: 'RATE_NOT_COMPLETED', message: MSG.RATE_NOT_COMPLETED }] };
  }
  if (typeof booking.rating === 'number') {
    return { ok: false, errors: [{ code: 'RATE_ALREADY', message: MSG.RATE_ALREADY }] };
  }
  if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { ok: false, errors: [{ code: 'RATE_INVALID', message: MSG.RATE_INVALID }] };
  }

  const nextState = cloneState(state);
  const target = nextState.bookings.find((b) => b.id === bookingId)!;
  target.rating = rating;
  target.ratedAt = now;

  const offer = nextState.offers.find((o) => o.id === target.offerId);
  const offerRating = offer
    ? getOfferRating(nextState, offer)
    : { avg: rating, count: 1, display: `${rating.toFixed(1)} (1)` };

  return {
    ok: true,
    state: nextState,
    result: {
      booking: target,
      offerRating,
    },
  };
}

/**
 * 5.5 createOffer(state, { mentorId, title, category, level, durationMin, cost, slotStarts }, now)
 * Returns ALL field errors if invalid and creates nothing.
 */
export function createOffer(
  state: AppState,
  args: {
    mentorId: string;
    title: string;
    category: string;
    level: string;
    durationMin: number;
    cost: unknown;
    slotStarts: unknown[];
    baseRatingSum?: number;
    baseRatingCount?: number;
  },
  now: number = Date.now(),
): RuleResult<{ offer: Offer }> {
  const errors: RuleError[] = [];
  const mentor = state.members.find((m) => m.id === args.mentorId);
  if (!mentor) {
    errors.push({ code: 'OFFER_MENTOR_MISSING', field: 'mentorId', message: MSG.OFFER_MENTOR_MISSING });
  }

  const trimmedTitle = typeof args.title === 'string' ? args.title.trim() : '';
  if (trimmedTitle.length < 3 || trimmedTitle.length > 60) {
    errors.push({ code: 'OFFER_TITLE', field: 'title', message: MSG.OFFER_TITLE });
  }

  if (!CATEGORIES.includes(args.category as SkillCategory)) {
    errors.push({ code: 'OFFER_CATEGORY', field: 'category', message: MSG.OFFER_CATEGORY });
  }

  if (!LEVELS.includes(args.level as SkillLevel)) {
    errors.push({ code: 'OFFER_LEVEL', field: 'level', message: MSG.OFFER_LEVEL });
  }

  if (!DURATIONS.includes(args.durationMin as 30 | 60)) {
    errors.push({ code: 'OFFER_DURATION', field: 'durationMin', message: MSG.OFFER_DURATION });
  }

  const costNum = typeof args.cost === 'number' ? args.cost : Number.NaN;
  if (!Number.isInteger(costNum) || costNum < MIN_COST || costNum > MAX_COST) {
    errors.push({ code: 'OFFER_COST', field: 'cost', message: MSG.OFFER_COST });
  }

  const rawSlots = Array.isArray(args.slotStarts) ? args.slotStarts : [];
  if (rawSlots.length === 0) {
    errors.push({ code: 'OFFER_NO_SLOTS', field: 'slots', message: MSG.OFFER_NO_SLOTS });
  } else if (rawSlots.length > 10) {
    errors.push({ code: 'OFFER_TOO_MANY_SLOTS', field: 'slots', message: MSG.OFFER_TOO_MANY_SLOTS });
  }

  const validDurationMs = (args.durationMin === 30 || args.durationMin === 60 ? args.durationMin : 60) * 60_000;
  const parsedStarts: Array<{ idx: number; ts: number }> = [];

  // Existing mentor intervals across all their offers
  const mentorOffers = state.offers.filter((o) => o.mentorId === args.mentorId);

  rawSlots.forEach((raw, idx) => {
    let ts = Number.NaN;
    if (typeof raw === 'number') {
      ts = raw;
    } else if (typeof raw === 'string' && raw.trim() !== '') {
      ts = Date.parse(raw);
    }

    if (!Number.isFinite(ts)) {
      errors.push({
        code: 'OFFER_SLOT_INVALID',
        field: `slot-${idx}`,
        message: MSG.OFFER_SLOT_INVALID(idx),
      });
      return;
    }

    if (ts <= now) {
      errors.push({
        code: 'OFFER_SLOT_PAST',
        field: `slot-${idx}`,
        message: MSG.OFFER_SLOT_PAST(idx),
      });
    }

    const slotEnd = ts + validDurationMs;

    // Check duplicates or internal overlaps within this new offer
    let dupOrInternalOverlap = false;
    for (const prev of parsedStarts) {
      if (prev.ts === ts) {
        errors.push({
          code: 'OFFER_SLOT_DUPLICATE',
          field: `slot-${idx}`,
          message: MSG.OFFER_SLOT_DUPLICATE(idx),
        });
        dupOrInternalOverlap = true;
        break;
      }
      if (intervalsOverlap(ts, slotEnd, prev.ts, prev.ts + validDurationMs)) {
        errors.push({
          code: 'OFFER_SLOT_OVERLAP',
          field: `slot-${idx}`,
          message: MSG.OFFER_SLOT_OVERLAP(idx),
        });
        dupOrInternalOverlap = true;
        break;
      }
    }

    // Check overlap with existing offers by the same mentor
    if (!dupOrInternalOverlap) {
      outer: for (const existingOffer of mentorOffers) {
        const existingDurMs = existingOffer.durationMin * 60_000;
        for (const existingSlot of existingOffer.slots) {
          if (intervalsOverlap(ts, slotEnd, existingSlot.startsAt, existingSlot.startsAt + existingDurMs)) {
            errors.push({
              code: 'OFFER_SLOT_OVERLAP',
              field: `slot-${idx}`,
              message: MSG.OFFER_SLOT_OVERLAP(idx, existingOffer.title),
            });
            break outer;
          }
        }
      }
    }

    parsedStarts.push({ idx, ts });
  });

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const nextState = cloneState(state);
  const offerId = generateId('OF', new Set(nextState.offers.map((o) => o.id)));
  const existingSlotIds = new Set<string>();
  for (const o of nextState.offers) {
    for (const s of o.slots) {
      existingSlotIds.add(s.id);
    }
  }

  const slots: OfferSlot[] = [...parsedStarts]
    .sort((a, b) => a.ts - b.ts)
    .map((item) => {
      const slotId = generateId('SL', existingSlotIds);
      existingSlotIds.add(slotId);
      return { id: slotId, startsAt: item.ts };
    });

  const offer: Offer = {
    id: offerId,
    mentorId: args.mentorId,
    title: trimmedTitle,
    category: args.category as SkillCategory,
    level: args.level as SkillLevel,
    durationMin: args.durationMin as 30 | 60,
    cost: costNum,
    slots,
    baseRatingSum: typeof args.baseRatingSum === 'number' ? args.baseRatingSum : 0,
    baseRatingCount: typeof args.baseRatingCount === 'number' ? args.baseRatingCount : 0,
    createdAt: now,
  };

  nextState.offers.push(offer);

  return {
    ok: true,
    state: nextState,
    result: { offer },
  };
}

/**
 * 5.6 addMember(state, { name }, now)
 */
export function addMember(
  state: AppState,
  args: { name: string },
  now: number = Date.now(),
): RuleResult<{ member: Member }> {
  const trimmed = typeof args.name === 'string' ? args.name.trim() : '';
  const errors: RuleError[] = [];

  if (trimmed.length < 2 || trimmed.length > 40) {
    errors.push({ code: 'MEMBER_NAME_LENGTH', field: 'name', message: MSG.MEMBER_NAME_LENGTH });
  } else {
    const lower = trimmed.toLowerCase();
    if (state.members.some((m) => m.name.trim().toLowerCase() === lower)) {
      errors.push({ code: 'MEMBER_NAME_DUPLICATE', field: 'name', message: MSG.MEMBER_NAME_DUPLICATE });
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const nextState = cloneState(state);
  const id = generateId('MB', new Set(nextState.members.map((m) => m.id)));
  const member: Member = {
    id,
    name: trimmed,
    createdAt: now,
  };
  nextState.members.push(member);

  return {
    ok: true,
    state: nextState,
    result: { member },
  };
}

/**
 * Marketplace filter + sort pipeline (plain substring matching, never RegExp).
 * Default order: soonest open slot first, Fully Booked last.
 */
export function filterAndSortOffers(
  state: AppState,
  options: MarketFilterOptions,
  now: number = Date.now(),
): Offer[] {
  const search = (options.search || '').trim().toLowerCase();
  const category = options.category && options.category !== 'All' ? options.category : null;
  const level = options.level && options.level !== 'All' ? options.level : null;
  const sort = options.sort || 'default';

  const memberNameById = new Map<string, string>();
  for (const m of state.members) {
    memberNameById.set(m.id, m.name.toLowerCase());
  }

  const filtered = state.offers.filter((offer) => {
    if (category && offer.category !== category) {
      return false;
    }
    if (level && offer.level !== level) {
      return false;
    }
    if (search) {
      const mentorName = memberNameById.get(offer.mentorId) || '';
      const matchesTitle = offer.title.toLowerCase().includes(search);
      const matchesMentor = mentorName.includes(search);
      if (!matchesTitle && !matchesMentor) {
        return false;
      }
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    const openA = getOpenSlots(state, a, now);
    const openB = getOpenSlots(state, b, now);

    if (sort === 'cost-asc') {
      if (a.cost !== b.cost) return a.cost - b.cost;
      return a.title.localeCompare(b.title);
    }
    if (sort === 'cost-desc') {
      if (a.cost !== b.cost) return b.cost - a.cost;
      return a.title.localeCompare(b.title);
    }
    if (sort === 'rating-desc') {
      const rA = getOfferRating(state, a).avg;
      const rB = getOfferRating(state, b).avg;
      if (rA !== rB) return rB - rA;
      return a.title.localeCompare(b.title);
    }
    if (sort === 'rating-asc') {
      const rA = getOfferRating(state, a).avg;
      const rB = getOfferRating(state, b).avg;
      if (rA !== rB) return rA - rB;
      return a.title.localeCompare(b.title);
    }

    // Default: soonest open slot first, Fully Booked last
    const soonestA = openA.length > 0 ? openA[0].startsAt : Number.POSITIVE_INFINITY;
    const soonestB = openB.length > 0 ? openB[0].startsAt : Number.POSITIVE_INFINITY;
    if (soonestA !== soonestB) {
      return soonestA - soonestB;
    }
    return a.title.localeCompare(b.title);
  });
}

/**
 * Optional Enhancement: Recommended offers for a learner based on categories they booked (Booked + Completed).
 * Hidden when no history. Excludes offers they teach or already actively booked. Top 3 by rating.
 */
export function getRecommendedOffers(
  state: AppState,
  memberId: string,
  now: number = Date.now(),
): Array<{ offer: Offer; reasonCategory: SkillCategory }> {
  const offerById = new Map(state.offers.map((o) => [o.id, o]));
  const categoryCounts = new Map<SkillCategory, number>();
  const bookedOfferIds = new Set<string>();

  for (const b of state.bookings) {
    if (b.learnerId === memberId && (b.status === 'Booked' || b.status === 'Completed')) {
      bookedOfferIds.add(b.offerId);
      const offer = offerById.get(b.offerId);
      if (offer) {
        categoryCounts.set(offer.category, (categoryCounts.get(offer.category) || 0) + 1);
      }
    }
  }

  if (categoryCounts.size === 0) {
    return [];
  }

  const rankedCategories = [...categoryCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([cat]) => cat);

  const candidates = state.offers.filter((offer) => {
    if (offer.mentorId === memberId) return false;
    if (bookedOfferIds.has(offer.id)) return false;
    if (getOpenSlots(state, offer, now).length === 0) return false;
    return categoryCounts.has(offer.category);
  });

  const scored = candidates.map((offer) => {
    const catRank = rankedCategories.indexOf(offer.category);
    const rating = getOfferRating(state, offer).avg;
    return { offer, catRank, rating };
  });

  scored.sort((a, b) => {
    if (a.catRank !== b.catRank) return a.catRank - b.catRank;
    if (a.rating !== b.rating) return b.rating - a.rating;
    return a.offer.title.localeCompare(b.offer.title);
  });

  return scored.slice(0, 3).map((item) => ({
    offer: item.offer,
    reasonCategory: item.offer.category,
  }));
}

/**
 * Optional Enhancement: Mentor leaderboard by completed sessions, tie-break by average rating, then name.
 */
export function getMentorLeaderboard(state: AppState): Array<{
  member: Member;
  completedSessions: number;
  avgRating: number;
  ratingDisplay: string;
  earnedCredits: number;
}> {
  return state.members
    .map((member) => {
      const mentorOffers = state.offers.filter((o) => o.mentorId === member.id);
      const completed = state.bookings.filter(
        (b) => b.mentorId === member.id && b.status === 'Completed',
      );
      const earnedCredits = completed.reduce((sum, b) => sum + b.cost, 0);

      let sumRating = 0;
      let countRating = 0;
      for (const offer of mentorOffers) {
        sumRating += offer.baseRatingSum;
        countRating += offer.baseRatingCount;
      }
      for (const b of completed) {
        if (typeof b.rating === 'number') {
          sumRating += b.rating;
          countRating += 1;
        }
      }
      const avgRating = countRating > 0 ? Math.round((sumRating / countRating) * 10) / 10 : 0;
      const ratingDisplay = countRating > 0 ? `${avgRating.toFixed(1)} (${countRating})` : 'New';

      return {
        member,
        completedSessions: completed.length,
        avgRating,
        ratingDisplay,
        earnedCredits,
      };
    })
    .sort((a, b) => {
      if (b.completedSessions !== a.completedSessions) {
        return b.completedSessions - a.completedSessions;
      }
      if (b.avgRating !== a.avgRating) {
        return b.avgRating - a.avgRating;
      }
      return a.member.name.localeCompare(b.member.name);
    });
}

/**
 * Validates that a parsed object has the required SkillSwap AppState shape and passes auditCredits.
 */
export function isValidAppState(raw: unknown): raw is AppState {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Partial<AppState>;
  if (s.version !== STATE_VERSION) return false;
  if (!Array.isArray(s.members) || s.members.length === 0) return false;
  if (!Array.isArray(s.offers)) return false;
  if (!Array.isArray(s.bookings)) return false;
  if (!Array.isArray(s.ledger)) return false;
  if (typeof s.seededAt !== 'number') return false;

  for (const m of s.members) {
    if (!m || typeof m.id !== 'string' || typeof m.name !== 'string') return false;
  }
  for (const o of s.offers) {
    if (!o || typeof o.id !== 'string' || typeof o.mentorId !== 'string' || !Array.isArray(o.slots)) {
      return false;
    }
  }
  for (const b of s.bookings) {
    if (!b || typeof b.id !== 'string' || typeof b.offerId !== 'string' || typeof b.slotId !== 'string') {
      return false;
    }
  }
  const audit = auditCredits(s as AppState);
  return audit.ok;
}

/**
 * Neutralizes CSV formula injection for cells starting with = + - @ and quotes/escapes properly.
 */
export function csvEscapeCell(value: string | number): string {
  let str = String(value ?? '');
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return `"${str}"`;
}
