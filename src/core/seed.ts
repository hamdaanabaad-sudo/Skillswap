import { STATE_VERSION } from './config.ts';
import {
  addMember,
  auditCredits,
  bookSlot,
  cancelBooking,
  completeSession,
  createOffer,
  rateSession,
} from './rules.ts';
import type { AppState } from './types.ts';

const HOUR_MS = 3_600_000;
const MIN_MS = 60_000;

/**
 * Helper to compute a local timestamp `dayOffset` days from `now` at `hour:minute`.
 */
function localDayTime(now: number, dayOffset: number, hour: number, minute = 0): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d.getTime();
}

function assertOk<T>(res: { ok: true; state: AppState; result: T } | { ok: false; errors: Array<{ message: string }> }, label: string): { state: AppState; result: T } {
  if (!res.ok) {
    throw new Error(`Seed step "${label}" failed: ${res.errors.map((e) => e.message).join('; ')}`);
  }
  return res;
}

/**
 * Generates fresh demo state relative to `now` by replaying real pure core actions.
 * Guarantees ledger, escrow, pool, ratings, and constraints are consistent by construction.
 */
export function generateSeedState(now: number = Date.now()): AppState {
  const createdAtBase = now - 72 * HOUR_MS;

  let state: AppState = {
    version: STATE_VERSION,
    members: [],
    offers: [],
    bookings: [],
    ledger: [],
    seededAt: now,
  };

  // 1. Add the 6 demo members (Aarav Mehta first -> default)
  const memberNames = [
    'Aarav Mehta',
    'Diya Nair',
    'Kabir Singh',
    'Meera Iyer',
    'Rohan Das',
    'Sana Khan',
  ];
  const memberByName: Record<string, string> = {};

  for (const name of memberNames) {
    const res = assertOk(addMember(state, { name }, createdAtBase), `addMember ${name}`);
    state = res.state;
    memberByName[name] = res.result.member.id;
  }

  const aarav = memberByName['Aarav Mehta'];
  const diya = memberByName['Diya Nair'];
  const kabir = memberByName['Kabir Singh'];
  const meera = memberByName['Meera Iyer'];
  const rohan = memberByName['Rohan Das'];
  const sana = memberByName['Sana Khan'];

  // Helper to ensure slots at day+1..day+6 never collide with near-term slots
  const futureSlot = (dayOffset: number, hour: number, minute = 0) =>
    localDayTime(now, dayOffset, hour, minute);

  // 2. Create all 15 offers at `createdAtBase` (72h ago)
  // Note: slot indices are deterministic because createOffer sorts slots chronologically.
  const offerSpecs: Array<{
    key: string;
    mentorId: string;
    title: string;
    category: string;
    level: string;
    durationMin: 30 | 60;
    cost: number;
    baseRatingSum: number;
    baseRatingCount: number;
    slotStarts: number[];
  }> = [
    // Aarav's 3 offers (zero bookings on Aarav's offers per G1)
    {
      key: 'aarav_python',
      mentorId: aarav,
      title: 'Python Basics for Absolute Beginners',
      category: 'Programming',
      level: 'Beginner',
      durationMin: 60,
      cost: 2,
      baseRatingSum: 138, // 4.6 (30)
      baseRatingCount: 30,
      slotStarts: [
        futureSlot(1, 9, 0),
        futureSlot(2, 11, 0),
        futureSlot(4, 15, 0),
        futureSlot(6, 17, 0),
      ],
    },
    {
      key: 'aarav_git',
      mentorId: aarav,
      title: 'Git & GitHub in 30 Minutes',
      category: 'Programming',
      level: 'Beginner',
      durationMin: 30,
      cost: 1,
      baseRatingSum: 76, // 4.2 (18)
      baseRatingCount: 18,
      slotStarts: [
        futureSlot(1, 14, 0),
        futureSlot(3, 10, 0),
        futureSlot(5, 16, 0),
      ],
    },
    {
      key: 'aarav_flask',
      mentorId: aarav,
      title: 'Build a REST API with Flask',
      category: 'Programming',
      level: 'Advanced',
      durationMin: 60,
      cost: 5,
      baseRatingSum: 67, // 4.8 (14)
      baseRatingCount: 14,
      slotStarts: [
        futureSlot(2, 16, 0),
        futureSlot(4, 10, 0),
        futureSlot(5, 19, 0),
      ],
    },

    // Diya's 3 offers
    {
      key: 'diya_figma',
      mentorId: diya,
      title: 'Figma: Design Your First App Screen',
      category: 'Design',
      level: 'Beginner',
      durationMin: 60,
      cost: 3,
      baseRatingSum: 108, // 4.5 (24)
      baseRatingCount: 24,
      // Includes a near-term 85-min open slot for 50% refund demo (G4) + 3 multi-day slots
      slotStarts: [
        now + 85 * MIN_MS,
        futureSlot(1, 10, 0),
        futureSlot(3, 14, 0),
        futureSlot(5, 18, 0),
      ],
    },
    {
      key: 'diya_canva',
      mentorId: diya,
      title: 'Poster Design with Canva',
      category: 'Design',
      level: 'Beginner',
      durationMin: 30,
      cost: 1,
      baseRatingSum: 39, // 3.9 (10)
      baseRatingCount: 10,
      // Both slots will be booked -> Fully Booked (G3) + 1 past-start Booked (G5)
      slotStarts: [
        now - 2 * HOUR_MS,
        futureSlot(2, 14, 0),
      ],
    },
    {
      key: 'diya_systems',
      mentorId: diya,
      title: 'Design Systems & Auto Layout',
      category: 'Design',
      level: 'Advanced',
      durationMin: 60,
      cost: 5,
      baseRatingSum: 44, // 4.9 (9)
      baseRatingCount: 9,
      slotStarts: [
        futureSlot(1, 16, 0),
        futureSlot(3, 18, 0),
        futureSlot(6, 11, 0),
      ],
    },

    // Kabir's 2 offers
    {
      key: 'kabir_chords',
      mentorId: kabir,
      title: 'Guitar Chords in One Hour',
      category: 'Music',
      level: 'Beginner',
      durationMin: 60,
      cost: 3,
      baseRatingSum: 117, // 4.3 (27)
      baseRatingCount: 27,
      // Includes near-term 95-min open slot for 50% refund demo (G4)
      slotStarts: [
        now + 95 * MIN_MS,
        futureSlot(1, 17, 0),
        futureSlot(3, 11, 0),
        futureSlot(5, 15, 0),
      ],
    },
    {
      key: 'kabir_fingerstyle',
      mentorId: kabir,
      title: 'Intermediate Fingerstyle Guitar',
      category: 'Music',
      level: 'Intermediate',
      durationMin: 60,
      cost: 4,
      baseRatingSum: 26, // 3.7 (7)
      baseRatingCount: 7,
      // Past-start slot (booked by Rohan for G5) + 3 upcoming open slots
      slotStarts: [
        now - 50 * MIN_MS,
        futureSlot(2, 18, 0),
        futureSlot(4, 14, 0),
        futureSlot(6, 10, 0),
      ],
    },

    // Meera's 2 offers
    {
      key: 'meera_spanish',
      mentorId: meera,
      title: 'Conversational Spanish: First Steps',
      category: 'Languages',
      level: 'Beginner',
      durationMin: 30,
      cost: 2,
      baseRatingSum: 141, // 4.4 (32)
      baseRatingCount: 32,
      // Past-start slot (booked by Diya for G5) + near-term 105-min open slot + 3 upcoming open slots
      slotStarts: [
        now - 20 * MIN_MS,
        now + 105 * MIN_MS,
        futureSlot(1, 9, 30),
        futureSlot(3, 16, 30),
        futureSlot(5, 11, 30),
      ],
    },
    {
      key: 'meera_ielts',
      mentorId: meera,
      title: 'IELTS Speaking Practice',
      category: 'Languages',
      level: 'Intermediate',
      durationMin: 60,
      cost: 4,
      baseRatingSum: 53, // 4.4 (12) -> becomes 58/13 = 4.5 after Sana's rating
      baseRatingCount: 12,
      // Historical completed slot (booked & rated by Sana at index 0), one unbooked past slot, + 3 upcoming open slots
      slotStarts: [
        now - 26 * HOUR_MS,
        now - 4 * HOUR_MS,
        futureSlot(2, 10, 0),
        futureSlot(4, 16, 0),
        futureSlot(6, 18, 0),
      ],
    },

    // Rohan's 3 offers
    {
      key: 'rohan_calculus',
      mentorId: rohan,
      title: 'Calculus: Limits & Derivatives',
      category: 'Academics',
      level: 'Intermediate',
      durationMin: 60,
      cost: 3,
      baseRatingSum: 74, // 4.1 (18)
      baseRatingCount: 18,
      // First upcoming slot will be booked & cancelled by Diya (reopens cleanly!)
      slotStarts: [
        futureSlot(1, 12, 0),
        futureSlot(3, 15, 0),
        futureSlot(5, 9, 0),
      ],
    },
    {
      key: 'rohan_stats',
      mentorId: rohan,
      title: 'Statistics for Exams',
      category: 'Academics',
      level: 'Advanced',
      durationMin: 60,
      cost: 5,
      baseRatingSum: 96, // 4.6 (21)
      baseRatingCount: 21,
      slotStarts: [
        futureSlot(2, 13, 0),
        futureSlot(4, 17, 0),
        futureSlot(6, 15, 0),
      ],
    },
    {
      key: 'rohan_linalg',
      mentorId: rohan,
      title: 'Linear Algebra Crash Course',
      category: 'Academics',
      level: 'Beginner',
      durationMin: 30,
      cost: 2,
      baseRatingSum: 22, // 3.7 (6)
      baseRatingCount: 6,
      // Historical completed slot (booked by Sana, unrated per G5) + 3 upcoming open slots
      slotStarts: [
        now - 25 * HOUR_MS,
        futureSlot(1, 18, 0),
        futureSlot(3, 9, 0),
        futureSlot(5, 14, 0),
      ],
    },

    // Sana's 2 offers (0 completed bookings on Sana's offers so Sana's balance stays 4 per G2)
    {
      key: 'sana_resume',
      mentorId: sana,
      title: 'Resume & LinkedIn Review',
      category: 'Productivity',
      level: 'Beginner',
      durationMin: 30,
      cost: 2,
      baseRatingSum: 162, // 4.5 (36)
      baseRatingCount: 36,
      slotStarts: [
        futureSlot(1, 11, 0),
        futureSlot(2, 15, 0),
        futureSlot(4, 12, 0),
        futureSlot(6, 16, 0),
      ],
    },
    {
      key: 'sana_notion',
      mentorId: sana,
      title: 'Notion Study Planner Setup',
      category: 'Productivity',
      level: 'Intermediate',
      durationMin: 30,
      cost: 1,
      baseRatingSum: 15, // 3.8 (4)
      baseRatingCount: 4,
      // 2 slots: 1 booked by Kabir, 1 open -> exactly 1 open slot (G3)
      slotStarts: [
        futureSlot(2, 9, 0),
        futureSlot(4, 19, 0),
      ],
    },
  ];

  const offersByKey: Record<string, { id: string; slotIds: string[] }> = {};

  for (const spec of offerSpecs) {
    const res = assertOk(
      createOffer(
        state,
        {
          mentorId: spec.mentorId,
          title: spec.title,
          category: spec.category,
          level: spec.level,
          durationMin: spec.durationMin,
          cost: spec.cost,
          slotStarts: spec.slotStarts,
          baseRatingSum: spec.baseRatingSum,
          baseRatingCount: spec.baseRatingCount,
        },
        createdAtBase,
      ),
      `createOffer ${spec.key}`,
    );
    state = res.state;
    offersByKey[spec.key] = {
      id: res.result.offer.id,
      slotIds: res.result.offer.slots.map((s) => s.id),
    };
  }

  // 3. Replay historical bookings, completions, ratings, and cancellations

  // A) Sana books Meera's IELTS (cost 4) 48h ago -> Meera completes 24h ago -> Sana rates 5 at 23h ago
  const bSanaIelts = assertOk(
    bookSlot(
      state,
      { learnerId: sana, offerId: offersByKey.meera_ielts.id, slotId: offersByKey.meera_ielts.slotIds[0] },
      now - 48 * HOUR_MS,
    ),
    'book Sana IELTS',
  );
  state = bSanaIelts.state;

  const cSanaIelts = assertOk(
    completeSession(state, { bookingId: bSanaIelts.result.booking.id, actorId: meera }, now - 24 * HOUR_MS),
    'complete Sana IELTS',
  );
  state = cSanaIelts.state;

  const rSanaIelts = assertOk(
    rateSession(state, { bookingId: bSanaIelts.result.booking.id, actorId: sana, rating: 5 }, now - 23 * HOUR_MS),
    'rate Sana IELTS',
  );
  state = rSanaIelts.state;

  // B) Sana books Rohan's Linear Algebra (cost 2) 47h ago -> Rohan completes 23h ago -> UNRATED (G5)
  const bSanaLinalg = assertOk(
    bookSlot(
      state,
      { learnerId: sana, offerId: offersByKey.rohan_linalg.id, slotId: offersByKey.rohan_linalg.slotIds[0] },
      now - 47 * HOUR_MS,
    ),
    'book Sana Linear Algebra',
  );
  state = bSanaLinalg.state;

  const cSanaLinalg = assertOk(
    completeSession(state, { bookingId: bSanaLinalg.result.booking.id, actorId: rohan }, now - 23 * HOUR_MS),
    'complete Sana Linear Algebra',
  );
  state = cSanaLinalg.state;

  // C) Diya books Rohan's Calculus (cost 3) 24h ago -> cancels 12h ago (full refund +3, slot reopens) (G5)
  const bDiyaCalc = assertOk(
    bookSlot(
      state,
      { learnerId: diya, offerId: offersByKey.rohan_calculus.id, slotId: offersByKey.rohan_calculus.slotIds[0] },
      now - 24 * HOUR_MS,
    ),
    'book Diya Calculus',
  );
  state = bDiyaCalc.state;

  const xDiyaCalc = assertOk(
    cancelBooking(state, { bookingId: bDiyaCalc.result.booking.id, actorId: diya }, now - 12 * HOUR_MS),
    'cancel Diya Calculus',
  );
  state = xDiyaCalc.state;

  // D) 3 Booked sessions whose start already passed (different mentors: Diya, Kabir, Meera) for G5
  // Diya's Canva slot 0 (now - 45m), booked by Kabir 4h ago
  state = assertOk(
    bookSlot(
      state,
      { learnerId: kabir, offerId: offersByKey.diya_canva.id, slotId: offersByKey.diya_canva.slotIds[0] },
      now - 4 * HOUR_MS,
    ),
    'book Kabir Canva past-start',
  ).state;

  // Kabir's Fingerstyle slot 0 (now - 40m), booked by Rohan 5h ago
  state = assertOk(
    bookSlot(
      state,
      { learnerId: rohan, offerId: offersByKey.kabir_fingerstyle.id, slotId: offersByKey.kabir_fingerstyle.slotIds[0] },
      now - 5 * HOUR_MS,
    ),
    'book Rohan Fingerstyle past-start',
  ).state;

  // Meera's Spanish slot 0 (now - 35m), booked by Diya 6h ago
  state = assertOk(
    bookSlot(
      state,
      { learnerId: diya, offerId: offersByKey.meera_spanish.id, slotId: offersByKey.meera_spanish.slotIds[0] },
      now - 6 * HOUR_MS,
    ),
    'book Diya Spanish past-start',
  ).state;

  // E) Make Diya's Canva Fully Booked (slot 1 booked by Meera 3h ago) (G3)
  state = assertOk(
    bookSlot(
      state,
      { learnerId: meera, offerId: offersByKey.diya_canva.id, slotId: offersByKey.diya_canva.slotIds[1] },
      now - 3 * HOUR_MS,
    ),
    'book Meera Canva future',
  ).state;

  // F) Make Sana's Notion have exactly 1 open slot (slot 0 booked by Kabir 2h ago) (G3)
  state = assertOk(
    bookSlot(
      state,
      { learnerId: kabir, offerId: offersByKey.sana_notion.id, slotId: offersByKey.sana_notion.slotIds[0] },
      now - 2 * HOUR_MS,
    ),
    'book Kabir Notion future',
  ).state;

  state.seededAt = now;

  const audit = auditCredits(state);
  if (!audit.ok) {
    throw new Error(`Seed auditCredits failed: ${audit.issues.join(' | ')}`);
  }

  return state;
}
