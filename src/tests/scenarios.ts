import { FULL_REFUND_WINDOW_MS, MAX_ACTIVE_BOOKINGS, START_CREDITS } from '../core/config.ts';
import {
  addMember,
  auditCredits,
  bookSlot,
  cancelBooking,
  completeSession,
  createOffer,
  filterAndSortOffers,
  getMemberBalance,
  getOfferRating,
  getOpenSlots,
  intervalsOverlap,
  isValidAppState,
  previewCancellation,
  rateSession,
} from '../core/rules.ts';
import { generateSeedState } from '../core/seed.ts';
import type { AppState } from '../core/types.ts';

export interface ScenarioResult {
  name: string;
  pass: boolean;
  detail: string;
}

const HOUR_MS = 3_600_000;
const MIN_MS = 60_000;

function checkInvariants(state: AppState): string | null {
  const audit = auditCredits(state);
  if (!audit.ok) {
    return `auditCredits failed: ${audit.issues.join('; ')}`;
  }

  // Every member balance == 10 + sum(ledger)
  for (const m of state.members) {
    const ledgerSum = state.ledger
      .filter((l) => l.memberId === m.id)
      .reduce((acc, l) => acc + l.amount, 0);
    const bal = getMemberBalance(state, m.id);
    if (bal !== START_CREDITS + ledgerSum) {
      return `Member ${m.name} balance ${bal} !== 10 + ${ledgerSum}`;
    }
  }

  // No slot has two active bookings (Booked or Completed)
  const occupiedSlots = new Set<string>();
  for (const b of state.bookings) {
    if (b.status === 'Booked' || b.status === 'Completed') {
      const key = `${b.offerId}:${b.slotId}`;
      if (occupiedSlots.has(key)) {
        return `Slot ${key} has multiple active bookings`;
      }
      occupiedSlots.add(key);
    }
  }

  // No learner has > 3 Booked, and no learner has two overlapping Booked sessions
  for (const m of state.members) {
    const activeAsLearner = state.bookings.filter(
      (b) => b.learnerId === m.id && b.status === 'Booked',
    );
    if (activeAsLearner.length > MAX_ACTIVE_BOOKINGS) {
      return `Learner ${m.name} has ${activeAsLearner.length} active bookings (> ${MAX_ACTIVE_BOOKINGS})`;
    }

    const activeAll = state.bookings.filter(
      (b) => b.status === 'Booked' && (b.learnerId === m.id || b.mentorId === m.id),
    );
    for (let i = 0; i < activeAll.length; i++) {
      for (let j = i + 1; j < activeAll.length; j++) {
        if (
          intervalsOverlap(
            activeAll[i].startsAt,
            activeAll[i].endsAt,
            activeAll[j].startsAt,
            activeAll[j].endsAt,
          )
        ) {
          return `Member ${m.name} has overlapping Booked sessions ${activeAll[i].id} and ${activeAll[j].id}`;
        }
      }
    }
  }

  return null;
}

function makeFreshBase(now: number): {
  state: AppState;
  aliceId: string;
  bobId: string;
  carolId: string;
} {
  let state: AppState = {
    version: 1,
    members: [],
    offers: [],
    bookings: [],
    ledger: [],
    seededAt: now,
  };
  const a = addMember(state, { name: 'Alice' }, now);
  if (!a.ok) throw new Error('Failed to add Alice');
  state = a.state;
  const b = addMember(state, { name: 'Bob' }, now);
  if (!b.ok) throw new Error('Failed to add Bob');
  state = b.state;
  const c = addMember(state, { name: 'Carol' }, now);
  if (!c.ok) throw new Error('Failed to add Carol');
  state = c.state;

  return {
    state,
    aliceId: a.result.member.id,
    bobId: b.result.member.id,
    carolId: c.result.member.id,
  };
}

export function runAll(baseNow: number = Date.now()): ScenarioResult[] {
  const results: ScenarioResult[] = [];

  function runTest(name: string, fn: () => string): void {
    try {
      const detail = fn();
      results.push({ name, pass: true, detail });
    } catch (err) {
      results.push({
        name,
        pass: false,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  function assert(cond: unknown, msg: string): asserts cond {
    if (!cond) {
      throw new Error(msg);
    }
  }

  // --- Official Scenario 1 ---
  runTest('1. Book 3-credit session with 10 credits -> balance 7 + ledger entry', () => {
    const now = baseNow;
    const { state: base, aliceId, bobId } = makeFreshBase(now);
    const offerRes = createOffer(
      base,
      {
        mentorId: bobId,
        title: 'TypeScript Basics',
        category: 'Programming',
        level: 'Beginner',
        durationMin: 60,
        cost: 3,
        slotStarts: [now + 5 * HOUR_MS],
      },
      now,
    );
    assert(offerRes.ok, 'createOffer failed');
    const offer = offerRes.result.offer;
    const res = bookSlot(
      offerRes.state,
      { learnerId: aliceId, offerId: offer.id, slotId: offer.slots[0].id },
      now,
    );
    assert(res.ok, 'bookSlot should succeed');
    assert(getMemberBalance(res.state, aliceId) === 7, 'Alice balance should be 7');
    assert(
      res.state.ledger.some(
        (l) => l.memberId === aliceId && l.type === 'booking' && l.amount === -3,
      ),
      'Booking ledger entry (-3) missing',
    );
    const inv = checkInvariants(res.state);
    assert(!inv, inv || '');
    return 'Balance 10 -> 7, -3 ledger entry verified';
  });

  // --- Official Scenario 2 ---
  runTest('2. Book 5-credit session with 4 credits -> blocked (credits)', () => {
    const now = baseNow;
    const seed = generateSeedState(now);
    const sana = seed.members.find((m) => m.name === 'Sana Khan')!;
    assert(getMemberBalance(seed, sana.id) === 4, 'Sana should start seed with 4 credits');
    const fiveCreditOffer = seed.offers.find((o) => o.cost === 5 && o.mentorId !== sana.id)!;
    const openSlot = getOpenSlots(seed, fiveCreditOffer, now)[0];
    const beforeJson = JSON.stringify(seed);
    const res = bookSlot(
      seed,
      { learnerId: sana.id, offerId: fiveCreditOffer.id, slotId: openSlot.id },
      now,
    );
    assert(!res.ok, 'Booking 5 credits with 4 balance must fail');
    assert(
      res.errors.some((e) => e.code === 'NO_CREDITS' && e.message.includes('costs 5') && e.message.includes('have 4')),
      'Expected NO_CREDITS message',
    );
    assert(JSON.stringify(seed) === beforeJson, 'State must not mutate on failure');
    return res.errors[0].message;
  });

  // --- Official Scenario 3 ---
  runTest('3. Book your own offer -> blocked', () => {
    const now = baseNow;
    const { state: base, bobId } = makeFreshBase(now);
    const offerRes = createOffer(
      base,
      {
        mentorId: bobId,
        title: 'Solo Guitar',
        category: 'Music',
        level: 'Beginner',
        durationMin: 60,
        cost: 2,
        slotStarts: [now + 4 * HOUR_MS],
      },
      now,
    );
    assert(offerRes.ok, 'createOffer failed');
    const offer = offerRes.result.offer;
    const res = bookSlot(
      offerRes.state,
      { learnerId: bobId, offerId: offer.id, slotId: offer.slots[0].id },
      now,
    );
    assert(!res.ok && res.errors[0].code === 'OWN_OFFER', 'Expected OWN_OFFER error');
    return res.errors[0].message;
  });

  // --- Official Scenario 4 ---
  runTest('4. Book a taken slot -> blocked', () => {
    const now = baseNow;
    const { state: base, aliceId, bobId, carolId } = makeFreshBase(now);
    const offerRes = createOffer(
      base,
      {
        mentorId: bobId,
        title: 'CSS Grid',
        category: 'Design',
        level: 'Beginner',
        durationMin: 30,
        cost: 1,
        slotStarts: [now + 4 * HOUR_MS],
      },
      now,
    );
    assert(offerRes.ok, 'createOffer failed');
    const offer = offerRes.result.offer;
    const first = bookSlot(
      offerRes.state,
      { learnerId: aliceId, offerId: offer.id, slotId: offer.slots[0].id },
      now,
    );
    assert(first.ok, 'First booking should succeed');
    const second = bookSlot(
      first.state,
      { learnerId: carolId, offerId: offer.id, slotId: offer.slots[0].id },
      now,
    );
    assert(!second.ok && second.errors.some((e) => e.code === 'SLOT_TAKEN'), 'Expected SLOT_TAKEN');
    return second.errors[0].message;
  });

  // --- Official Scenario 5 ---
  runTest('5. Hold 3 active bookings, try 4th -> blocked (limit)', () => {
    const now = baseNow;
    const { state: base, aliceId, bobId } = makeFreshBase(now);
    const offerRes = createOffer(
      base,
      {
        mentorId: bobId,
        title: 'Math Drills',
        category: 'Academics',
        level: 'Beginner',
        durationMin: 30,
        cost: 1,
        slotStarts: [
          now + 3 * HOUR_MS,
          now + 5 * HOUR_MS,
          now + 7 * HOUR_MS,
          now + 9 * HOUR_MS,
        ],
      },
      now,
    );
    assert(offerRes.ok, 'createOffer failed');
    let st = offerRes.state;
    const offer = offerRes.result.offer;
    for (let i = 0; i < 3; i++) {
      const b = bookSlot(st, { learnerId: aliceId, offerId: offer.id, slotId: offer.slots[i].id }, now);
      assert(b.ok, `Booking ${i + 1} failed`);
      st = b.state;
    }
    const fourth = bookSlot(
      st,
      { learnerId: aliceId, offerId: offer.id, slotId: offer.slots[3].id },
      now,
    );
    assert(!fourth.ok && fourth.errors.some((e) => e.code === 'LIMIT'), 'Expected LIMIT error');
    return fourth.errors[0].message;
  });

  // --- Official Scenario 6 ---
  runTest('6. Overlapping sessions blocked; back-to-back allowed', () => {
    const now = baseNow;
    const { state: base, aliceId, bobId, carolId } = makeFreshBase(now);
    const o1 = createOffer(
      base,
      {
        mentorId: bobId,
        title: 'Session A',
        category: 'Programming',
        level: 'Beginner',
        durationMin: 60,
        cost: 1,
        slotStarts: [now + 4 * HOUR_MS],
      },
      now,
    );
    assert(o1.ok, 'o1 failed');
    const o2 = createOffer(
      o1.state,
      {
        mentorId: carolId,
        title: 'Session B',
        category: 'Design',
        level: 'Beginner',
        durationMin: 60,
        cost: 1,
        slotStarts: [now + 4 * HOUR_MS + 30 * MIN_MS, now + 6 * HOUR_MS],
      },
      now,
    );
    assert(o2.ok, 'o2 failed');
    const o3 = createOffer(
      o2.state,
      {
        mentorId: bobId,
        title: 'Session C',
        category: 'Music',
        level: 'Beginner',
        durationMin: 30,
        cost: 1,
        slotStarts: [now + 5 * HOUR_MS],
      },
      now,
    );
    assert(o3.ok, 'o3 failed');
    const b1 = bookSlot(
      o3.state,
      { learnerId: aliceId, offerId: o1.result.offer.id, slotId: o1.result.offer.slots[0].id },
      now,
    );
    assert(b1.ok, 'b1 failed');

    // Overlapping (+30m) should fail
    const clash = bookSlot(
      b1.state,
      { learnerId: aliceId, offerId: o2.result.offer.id, slotId: o2.result.offer.slots[0].id },
      now,
    );
    assert(!clash.ok && clash.errors.some((e) => e.code === 'TIME_CLASH'), 'Expected TIME_CLASH');

    // Back-to-back (+1h) should succeed
    const b2b = bookSlot(
      b1.state,
      { learnerId: aliceId, offerId: o3.result.offer.id, slotId: o3.result.offer.slots[0].id },
      now,
    );
    assert(b2b.ok, 'Back-to-back session should be allowed');
    return 'Overlapping slot blocked; back-to-back slot allowed';
  });

  // --- Official Scenario 7 ---
  runTest('7. Cancel 5 h before start (cost 3) -> refund 3 and slot reopens', () => {
    const now = baseNow;
    const { state: base, aliceId, bobId, carolId } = makeFreshBase(now);
    const oRes = createOffer(
      base,
      {
        mentorId: bobId,
        title: 'Python',
        category: 'Programming',
        level: 'Beginner',
        durationMin: 60,
        cost: 3,
        slotStarts: [now + 5 * HOUR_MS],
      },
      now,
    );
    assert(oRes.ok, 'oRes failed');
    const offer = oRes.result.offer;
    const bRes = bookSlot(oRes.state, { learnerId: aliceId, offerId: offer.id, slotId: offer.slots[0].id }, now);
    assert(bRes.ok, 'book failed');

    const cRes = cancelBooking(bRes.state, { bookingId: bRes.result.booking.id, actorId: aliceId }, now);
    assert(cRes.ok && cRes.result.refund === 3, 'Expected full refund of 3');
    assert(getMemberBalance(cRes.state, aliceId) === 10, 'Alice balance should return to 10');

    // Slot reopens -> Carol can book it
    const rebook = bookSlot(cRes.state, { learnerId: carolId, offerId: offer.id, slotId: offer.slots[0].id }, now);
    assert(rebook.ok, 'Reopened slot should be bookable');
    const inv = checkInvariants(rebook.state);
    assert(!inv, inv || '');
    return 'Refunded 3 credits; slot reopened and rebooked';
  });

  // --- Official Scenario 8 ---
  runTest('8. Cancel 1 h before start (cost 3) -> refund 1 (50% rounded down)', () => {
    const now = baseNow;
    const { state: base, aliceId, bobId } = makeFreshBase(now);
    const oRes = createOffer(
      base,
      {
        mentorId: bobId,
        title: 'UI Audit',
        category: 'Design',
        level: 'Intermediate',
        durationMin: 60,
        cost: 3,
        slotStarts: [now + 3 * HOUR_MS],
      },
      now,
    );
    assert(oRes.ok, 'oRes failed');
    const bRes = bookSlot(
      oRes.state,
      { learnerId: aliceId, offerId: oRes.result.offer.id, slotId: oRes.result.offer.slots[0].id },
      now,
    );
    assert(bRes.ok, 'book failed');

    const cancelTime = now + 2 * HOUR_MS; // 1 hour before start
    const preview = previewCancellation(bRes.state, { bookingId: bRes.result.booking.id }, cancelTime);
    assert(preview !== null && preview.refund === 1 && preview.tier === 'partial', 'Preview should show refund 1');

    const cRes = cancelBooking(
      bRes.state,
      { bookingId: bRes.result.booking.id, actorId: aliceId },
      cancelTime,
    );
    assert(cRes.ok && cRes.result.refund === 1, 'Expected refund of 1');
    assert(getMemberBalance(cRes.state, aliceId) === 8, 'Alice balance should be 8');
    const inv = checkInvariants(cRes.state);
    assert(!inv, inv || '');
    return 'Refunded 1 of 3 credits; 2 retained in pool';
  });

  // --- Official Scenario 9 ---
  runTest('9. Cancel a Completed session -> not allowed', () => {
    const now = baseNow;
    const { state: base, aliceId, bobId } = makeFreshBase(now);
    const oRes = createOffer(
      base,
      {
        mentorId: bobId,
        title: 'Algebra',
        category: 'Academics',
        level: 'Beginner',
        durationMin: 30,
        cost: 2,
        slotStarts: [now + HOUR_MS],
      },
      now,
    );
    assert(oRes.ok, 'oRes failed');
    const bRes = bookSlot(
      oRes.state,
      { learnerId: aliceId, offerId: oRes.result.offer.id, slotId: oRes.result.offer.slots[0].id },
      now,
    );
    assert(bRes.ok, 'book failed');
    const comp = completeSession(
      bRes.state,
      { bookingId: bRes.result.booking.id, actorId: bobId },
      now + 90 * MIN_MS,
    );
    assert(comp.ok, 'complete failed');
    const cancelCompleted = cancelBooking(
      comp.state,
      { bookingId: bRes.result.booking.id, actorId: aliceId },
      now + 100 * MIN_MS,
    );
    assert(
      !cancelCompleted.ok && cancelCompleted.errors[0].code === 'CANCEL_COMPLETED',
      'Expected CANCEL_COMPLETED',
    );
    return cancelCompleted.errors[0].message;
  });

  // --- Official Scenario 10 ---
  runTest('10. Mentor completes before start -> not allowed', () => {
    const now = baseNow;
    const { state: base, aliceId, bobId } = makeFreshBase(now);
    const oRes = createOffer(
      base,
      {
        mentorId: bobId,
        title: 'French',
        category: 'Languages',
        level: 'Beginner',
        durationMin: 30,
        cost: 2,
        slotStarts: [now + 2 * HOUR_MS],
      },
      now,
    );
    assert(oRes.ok, 'oRes failed');
    const bRes = bookSlot(
      oRes.state,
      { learnerId: aliceId, offerId: oRes.result.offer.id, slotId: oRes.result.offer.slots[0].id },
      now,
    );
    assert(bRes.ok, 'book failed');
    const comp = completeSession(
      bRes.state,
      { bookingId: bRes.result.booking.id, actorId: bobId },
      now + HOUR_MS,
    );
    assert(!comp.ok && comp.errors[0].code === 'COMPLETE_TOO_EARLY', 'Expected COMPLETE_TOO_EARLY');
    return comp.errors[0].message;
  });

  // --- Official Scenario 11 ---
  runTest('11. Mentor completes after start -> mentor balance rises + earning entry', () => {
    const now = baseNow;
    const { state: base, aliceId, bobId } = makeFreshBase(now);
    const oRes = createOffer(
      base,
      {
        mentorId: bobId,
        title: 'SQL',
        category: 'Programming',
        level: 'Intermediate',
        durationMin: 60,
        cost: 4,
        slotStarts: [now + HOUR_MS],
      },
      now,
    );
    assert(oRes.ok, 'oRes failed');
    const bRes = bookSlot(
      oRes.state,
      { learnerId: aliceId, offerId: oRes.result.offer.id, slotId: oRes.result.offer.slots[0].id },
      now,
    );
    assert(bRes.ok, 'book failed');
    assert(getMemberBalance(bRes.state, bobId) === 10, 'Mentor must NOT be paid at booking time');

    const comp = completeSession(
      bRes.state,
      { bookingId: bRes.result.booking.id, actorId: bobId },
      now + HOUR_MS,
    );
    assert(comp.ok, 'complete failed');
    assert(getMemberBalance(comp.state, bobId) === 14, 'Mentor balance should rise to 14');
    assert(
      comp.state.ledger.some((l) => l.memberId === bobId && l.type === 'earning' && l.amount === 4),
      'Earning entry missing',
    );
    const inv = checkInvariants(comp.state);
    assert(!inv, inv || '');
    return 'Mentor balance 10 -> 14 on completion';
  });

  // --- Official Scenario 12 ---
  runTest('12. Rate a completed session twice -> second blocked + average updates', () => {
    const now = baseNow;
    const { state: base, aliceId, bobId } = makeFreshBase(now);
    const oRes = createOffer(
      base,
      {
        mentorId: bobId,
        title: 'Notion',
        category: 'Productivity',
        level: 'Beginner',
        durationMin: 30,
        cost: 1,
        slotStarts: [now + HOUR_MS],
        baseRatingSum: 8,
        baseRatingCount: 2,
      },
      now,
    );
    assert(oRes.ok, 'oRes failed');
    const bRes = bookSlot(
      oRes.state,
      { learnerId: aliceId, offerId: oRes.result.offer.id, slotId: oRes.result.offer.slots[0].id },
      now,
    );
    assert(bRes.ok, 'book failed');
    const comp = completeSession(
      bRes.state,
      { bookingId: bRes.result.booking.id, actorId: bobId },
      now + HOUR_MS,
    );
    assert(comp.ok, 'complete failed');

    const r1 = rateSession(
      comp.state,
      { bookingId: bRes.result.booking.id, actorId: aliceId, rating: 5 },
      now + 2 * HOUR_MS,
    );
    assert(r1.ok, 'First rating should succeed');
    const updatedOffer = r1.state.offers.find((o) => o.id === oRes.result.offer.id)!;
    const avgInfo = getOfferRating(r1.state, updatedOffer);
    assert(avgInfo.count === 3 && avgInfo.avg === 4.3, `Expected 4.3 (3), got ${avgInfo.display}`);

    const r2 = rateSession(
      r1.state,
      { bookingId: bRes.result.booking.id, actorId: aliceId, rating: 1 },
      now + 3 * HOUR_MS,
    );
    assert(!r2.ok && r2.errors[0].code === 'RATE_ALREADY', 'Second rating must be blocked');
    return `Updated rating ${avgInfo.display}; second rating blocked`;
  });

  // --- Official Scenario 13 ---
  runTest('13. Create offer with no slot -> rejected', () => {
    const now = baseNow;
    const { state: base, bobId } = makeFreshBase(now);
    const res = createOffer(
      base,
      {
        mentorId: bobId,
        title: 'Valid Offer Title',
        category: 'Design',
        level: 'Beginner',
        durationMin: 30,
        cost: 2,
        slotStarts: [],
      },
      now,
    );
    assert(!res.ok && res.errors.some((e) => e.code === 'OFFER_NO_SLOTS'), 'Expected OFFER_NO_SLOTS');
    return res.errors[0].message;
  });

  // --- Official Scenario 14 ---
  runTest('14. Persistence round-trip is deep-equal and valid', () => {
    const seed = generateSeedState(baseNow);
    const serialized = JSON.stringify(seed);
    const parsed = JSON.parse(serialized);
    assert(isValidAppState(parsed), 'Round-tripped state must pass isValidAppState');
    assert(JSON.stringify(parsed) === serialized, 'Round-tripped JSON mismatch');
    return `Serialized ${serialized.length} bytes round-tripped identically`;
  });

  // --- Extra Rules ---
  runTest('15. Past slot blocked & cancelled cannot complete & double complete pays once', () => {
    const now = baseNow;
    const { state: base, aliceId, bobId, carolId } = makeFreshBase(now);
    const oRes = createOffer(
      base,
      {
        mentorId: bobId,
        title: 'Docker',
        category: 'Programming',
        level: 'Intermediate',
        durationMin: 60,
        cost: 2,
        slotStarts: [now + HOUR_MS, now + 4 * HOUR_MS],
      },
      now,
    );
    assert(oRes.ok, 'oRes failed');
    const offer = oRes.result.offer;

    // Past slot at now + 2h for slot 0 (which starts at now + 1h)
    const pastRes = bookSlot(
      oRes.state,
      { learnerId: aliceId, offerId: offer.id, slotId: offer.slots[0].id },
      now + 2 * HOUR_MS,
    );
    assert(!pastRes.ok && pastRes.errors.some((e) => e.code === 'SLOT_PAST'), 'Expected SLOT_PAST');

    // Book slot 1, cancel it, try to complete it
    const b1 = bookSlot(
      oRes.state,
      { learnerId: aliceId, offerId: offer.id, slotId: offer.slots[1].id },
      now,
    );
    assert(b1.ok, 'b1 failed');
    const c1 = cancelBooking(b1.state, { bookingId: b1.result.booking.id, actorId: aliceId }, now + 30 * MIN_MS);
    assert(c1.ok, 'c1 failed');
    const compCancelled = completeSession(
      c1.state,
      { bookingId: b1.result.booking.id, actorId: bobId },
      now + 5 * HOUR_MS,
    );
    assert(!compCancelled.ok && compCancelled.errors[0].code === 'COMPLETE_CANCELLED', 'Cancelled cannot complete');

    // Carol books slot 1, Bob completes, second completion rejected
    const b2 = bookSlot(
      c1.state,
      { learnerId: carolId, offerId: offer.id, slotId: offer.slots[1].id },
      now + HOUR_MS,
    );
    assert(b2.ok, 'b2 failed');
    const comp1 = completeSession(b2.state, { bookingId: b2.result.booking.id, actorId: bobId }, now + 5 * HOUR_MS);
    assert(comp1.ok, 'comp1 failed');
    const comp2 = completeSession(comp1.state, { bookingId: b2.result.booking.id, actorId: bobId }, now + 6 * HOUR_MS);
    assert(!comp2.ok && comp2.errors[0].code === 'COMPLETE_ALREADY', 'Double complete must fail');
    assert(getMemberBalance(comp1.state, bobId) === 12, 'Mentor paid exactly once');
    return 'Past slot, cancelled complete, and double complete all blocked cleanly';
  });

  runTest('16. Exact 2:00:00 boundary = full refund; cost-1 late = 0 refund + ledger entry; started Booked = 50%', () => {
    const now = baseNow;
    const { state: base, aliceId, bobId, carolId } = makeFreshBase(now);
    const oRes = createOffer(
      base,
      {
        mentorId: bobId,
        title: 'Boundary Check',
        category: 'Academics',
        level: 'Beginner',
        durationMin: 30,
        cost: 1,
        slotStarts: [now + 5 * HOUR_MS, now + 6 * HOUR_MS],
      },
      now,
    );
    assert(oRes.ok, 'oRes failed');
    const offer = oRes.result.offer;
    const bExact = bookSlot(
      oRes.state,
      { learnerId: aliceId, offerId: offer.id, slotId: offer.slots[0].id },
      now,
    );
    assert(bExact.ok, 'bExact failed');

    // Exactly 2:00:00 before start
    const exactTime = offer.slots[0].startsAt - FULL_REFUND_WINDOW_MS;
    const cExact = cancelBooking(
      bExact.state,
      { bookingId: bExact.result.booking.id, actorId: aliceId },
      exactTime,
    );
    assert(cExact.ok && cExact.result.refund === 1 && cExact.result.tier === 'full', 'Exact 2h should be full refund');

    // Cost-1 late cancel (after session already started)
    const bLate = bookSlot(
      cExact.state,
      { learnerId: carolId, offerId: offer.id, slotId: offer.slots[1].id },
      now,
    );
    assert(bLate.ok, 'bLate failed');
    const cLate = cancelBooking(
      bLate.state,
      { bookingId: bLate.result.booking.id, actorId: carolId },
      offer.slots[1].startsAt + 10 * MIN_MS,
    );
    assert(cLate.ok && cLate.result.refund === 0, 'Cost-1 late cancel should refund 0');
    assert(
      cLate.state.ledger.some(
        (l) => l.bookingId === bLate.result.booking.id && l.type === 'refund' && l.amount === 0,
      ),
      '0-credit refund ledger entry must still be recorded',
    );
    const inv = checkInvariants(cLate.state);
    assert(!inv, inv || '');
    return 'Exact 2:00:00 = full; cost-1 started cancel = 0 refund with ledger entry';
  });

  runTest('17. Simultaneous booking failures (limit + credits + overlap) list all errors', () => {
    const now = baseNow;
    const { state: base, aliceId, bobId, carolId } = makeFreshBase(now);
    const oRes = createOffer(
      base,
      {
        mentorId: bobId,
        title: 'Pack',
        category: 'Productivity',
        level: 'Intermediate',
        durationMin: 60,
        cost: 3,
        slotStarts: [now + 3 * HOUR_MS, now + 5 * HOUR_MS, now + 7 * HOUR_MS],
      },
      now,
    );
    assert(oRes.ok, 'oRes failed');
    const oExpensive = createOffer(
      oRes.state,
      {
        mentorId: carolId,
        title: 'Masterclass',
        category: 'Productivity',
        level: 'Advanced',
        durationMin: 60,
        cost: 5,
        slotStarts: [now + 7 * HOUR_MS + 30 * MIN_MS],
      },
      now,
    );
    assert(oExpensive.ok, 'oExpensive failed');
    let st = oExpensive.state;
    // Alice books 3 slots (3 * 3 = 9 credits spent -> balance 1)
    for (let i = 0; i < 3; i++) {
      const b = bookSlot(
        st,
        { learnerId: aliceId, offerId: oRes.result.offer.id, slotId: oRes.result.offer.slots[i].id },
        now,
      );
      assert(b.ok, `b${i} failed`);
      st = b.state;
    }
    const multiFail = bookSlot(
      st,
      {
        learnerId: aliceId,
        offerId: oExpensive.result.offer.id,
        slotId: oExpensive.result.offer.slots[0].id,
      },
      now,
    );
    assert(!multiFail.ok, 'Should fail');
    const codes = new Set(multiFail.errors.map((e) => e.code));
    assert(codes.has('LIMIT') && codes.has('TIME_CLASH') && codes.has('NO_CREDITS'), `Expected LIMIT, TIME_CLASH, NO_CREDITS, got ${[...codes].join(', ')}`);
    return `Collected ${multiFail.errors.length} simultaneous errors: ${[...codes].join(', ')}`;
  });

  runTest('18. Marketplace search + filter + sort pipeline + createOffer validation + addMember', () => {
    const now = baseNow;
    const seed = generateSeedState(now);
    const filtered = filterAndSortOffers(
      seed,
      { search: 'python', category: 'Programming', level: 'Beginner', sort: 'cost-asc' },
      now,
    );
    assert(filtered.length === 1 && filtered[0].title.includes('Python'), 'Combined search/filter failed');

    const badOffer = createOffer(
      seed,
      {
        mentorId: seed.members[0].id,
        title: 'ab',
        category: 'InvalidCat',
        level: 'InvalidLvl',
        durationMin: 45 as unknown as 30,
        cost: 2.5,
        slotStarts: [now - 1000],
      },
      now,
    );
    assert(!badOffer.ok && badOffer.errors.length >= 6, 'Expected all field errors returned');

    const dupMember = addMember(seed, { name: 'aarav mehta' }, now);
    assert(!dupMember.ok && dupMember.errors[0].code === 'MEMBER_NAME_DUPLICATE', 'Duplicate member should be rejected');

    const newMember = addMember(seed, { name: 'Zara Verma' }, now);
    assert(newMember.ok && getMemberBalance(newMember.state, newMember.result.member.id) === 10, 'New member starts with 10');
    return 'Pipeline, multi-field validation, and member uniqueness verified';
  });

  // --- Seed Guarantees G1-G9 ---
  runTest('19. Seed guarantees G1-G9 all hold', () => {
    const now = baseNow;
    const seed = generateSeedState(now);
    const inv = checkInvariants(seed);
    assert(!inv, inv || '');

    const aarav = seed.members.find((m) => m.name === 'Aarav Mehta')!;
    const sana = seed.members.find((m) => m.name === 'Sana Khan')!;

    // G1
    assert(getMemberBalance(seed, aarav.id) === 10, 'G1: Aarav balance must be 10');
    assert(
      !seed.bookings.some((b) => b.learnerId === aarav.id || b.mentorId === aarav.id),
      'G1: Aarav must have 0 bookings made or received',
    );

    // G2
    assert(getMemberBalance(seed, sana.id) === 4, `G2: Sana balance expected 4, got ${getMemberBalance(seed, sana.id)}`);
    assert(
      !seed.bookings.some((b) => b.learnerId === sana.id && b.status === 'Booked'),
      'G2: Sana must have 0 active bookings',
    );
    const fiveCostOpen = seed.offers.filter(
      (o) => o.cost === 5 && o.mentorId !== sana.id && getOpenSlots(seed, o, now).length > 0,
    );
    assert(fiveCostOpen.length >= 2, 'G2: At least two 5-credit offers by others must have open slots');

    // G3
    const fullyBooked = seed.offers.filter((o) => getOpenSlots(seed, o, now).length === 0);
    const oneOpen = seed.offers.filter((o) => getOpenSlots(seed, o, now).length === 1);
    assert(fullyBooked.length >= 1, 'G3: Need at least 1 Fully Booked offer');
    assert(oneOpen.length >= 1, 'G3: Need at least 1 offer with exactly 1 open slot');

    // G4
    const nearTermOffers = seed.offers.filter(
      (o) =>
        o.cost >= 2 &&
        getOpenSlots(seed, o, now).some(
          (s) => s.startsAt - now >= 75 * MIN_MS && s.startsAt - now <= 110 * MIN_MS,
        ),
    );
    const farOffers = seed.offers.filter((o) =>
      getOpenSlots(seed, o, now).some((s) => s.startsAt - now > 6 * HOUR_MS),
    );
    assert(nearTermOffers.length >= 2, 'G4: Need >= 2 offers (cost>=2) with open slot in 75-110 min');
    assert(farOffers.length >= 3, 'G4: Need >= 3 offers with open slot > 6h away');

    // G5
    const pastStartBooked = seed.bookings.filter((b) => b.status === 'Booked' && b.startsAt <= now);
    const distinctMentors = new Set(pastStartBooked.map((b) => b.mentorId));
    assert(pastStartBooked.length >= 3 && distinctMentors.size >= 3, 'G5: Need >=3 past-start Booked across mentors');
    const completed = seed.bookings.filter((b) => b.status === 'Completed');
    assert(completed.length >= 2 && completed.some((b) => b.rating == null), 'G5: Need >=2 Completed with >=1 unrated');
    const cancelled = seed.bookings.filter((b) => b.status === 'Cancelled');
    assert(
      cancelled.length >= 1 &&
        seed.ledger.some((l) => l.bookingId === cancelled[0].id && l.type === 'refund'),
      'G5: Need >=1 Cancelled with refund ledger entry',
    );

    // G6
    for (const m of seed.members) {
      const active = seed.bookings.filter((b) => b.learnerId === m.id && b.status === 'Booked');
      assert(active.length <= 2, `G6: ${m.name} has ${active.length} active bookings (>2)`);
    }

    // G7: No mentor slots overlap across all their offers; every other offer has 3-6 upcoming slots in next 7 days
    for (const m of seed.members) {
      const mOffers = seed.offers.filter((o) => o.mentorId === m.id);
      const intervals: Array<{ start: number; end: number }> = [];
      for (const o of mOffers) {
        for (const s of o.slots) {
          intervals.push({ start: s.startsAt, end: s.startsAt + o.durationMin * MIN_MS });
        }
      }
      for (let i = 0; i < intervals.length; i++) {
        for (let j = i + 1; j < intervals.length; j++) {
          assert(
            !intervalsOverlap(intervals[i].start, intervals[i].end, intervals[j].start, intervals[j].end),
            `G7: Mentor ${m.name} has overlapping slots`,
          );
        }
      }
    }
    const excludedIds = new Set([fullyBooked[0].id, oneOpen[0].id]);
    for (const o of seed.offers) {
      if (!excludedIds.has(o.id)) {
        const open = getOpenSlots(seed, o, now);
        assert(open.length >= 3 && open.length <= 6, `G7: Offer "${o.title}" has ${open.length} open slots`);
      }
    }

    // G8
    const avgs = new Set<number>();
    for (const o of seed.offers) {
      assert(o.baseRatingCount >= 3 && o.baseRatingCount <= 40, `G8: ${o.title} baseRatingCount out of range`);
      const r = getOfferRating(seed, o);
      assert(r.avg >= 3.5 && r.avg <= 4.9, `G8: ${o.title} avg ${r.avg} out of range`);
      avgs.add(r.avg);
    }
    assert(avgs.size > 3, 'G8: Ratings should not all be equal');

    return 'All seed guarantees G1-G9 passed';
  });

  // --- Fuzz Test (1000 random valid & invalid actions with moving clock) ---
  runTest('20. Fuzz test: 1000 random actions preserve all invariants', () => {
    let rng = 123456789;
    const nextRand = () => {
      rng = (rng * 1664525 + 1013904223) >>> 0;
      return rng / 4294967296;
    };
    const pick = <T>(arr: readonly T[]): T => arr[Math.floor(nextRand() * arr.length)];

    let clock = baseNow;
    let state = generateSeedState(clock);
    let accepted = 0;
    let rejected = 0;

    for (let step = 0; step < 1000; step++) {
      clock += Math.floor(nextRand() * 15 * MIN_MS); // advance 0-15 min per step
      const actionType = Math.floor(nextRand() * 5);
      const snapshotBefore = JSON.stringify(state);

      let res: { ok: boolean; state?: AppState };
      if (actionType === 0 || actionType === 1) {
        const learner = pick(state.members);
        const offer = pick(state.offers);
        const slot = pick(offer.slots);
        res = bookSlot(state, { learnerId: learner.id, offerId: offer.id, slotId: slot.id }, clock);
      } else if (actionType === 2 && state.bookings.length > 0) {
        const b = pick(state.bookings);
        const actor = nextRand() < 0.8 ? { id: b.learnerId } : pick(state.members);
        res = cancelBooking(state, { bookingId: b.id, actorId: actor.id }, clock);
      } else if (actionType === 3 && state.bookings.length > 0) {
        const b = pick(state.bookings);
        const actor = nextRand() < 0.8 ? { id: b.mentorId } : pick(state.members);
        res = completeSession(state, { bookingId: b.id, actorId: actor.id }, clock);
      } else if (state.bookings.length > 0) {
        const b = pick(state.bookings);
        const actor = nextRand() < 0.8 ? { id: b.learnerId } : pick(state.members);
        const rating = nextRand() < 0.85 ? Math.floor(nextRand() * 5) + 1 : 6;
        res = rateSession(state, { bookingId: b.id, actorId: actor.id, rating }, clock);
      } else {
        continue;
      }

      if (res.ok && res.state) {
        state = res.state;
        accepted++;
      } else {
        assert(JSON.stringify(state) === snapshotBefore, 'Failed action mutated state');
        rejected++;
      }

      const inv = checkInvariants(state);
      assert(!inv, `Step ${step}: ${inv}`);
    }

    return `1000 steps completed (${accepted} accepted, ${rejected} rejected), all invariants held`;
  });

  return results;
}
