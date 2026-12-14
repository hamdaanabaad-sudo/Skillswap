import type { SkillCategory, SkillLevel } from './types.ts';

export const ROLL_NUMBER = '2601040027';

export const STATE_VERSION = 1;
export const STORAGE_KEY = 'skillswap.v1';
export const BACKUP_KEY = 'skillswap.backup';
export const TAB_MEMBER_KEY = 'skillswap.tabMemberId';
export const LAST_MEMBER_KEY = 'skillswap.lastMemberId';
export const THEME_KEY = 'skillswap.theme';

export const START_CREDITS = 10;
export const MAX_ACTIVE_BOOKINGS = 3;
export const FULL_REFUND_WINDOW_MS = 7_200_000; // 2 hours in milliseconds
export const LATE_REFUND_RATE = 0.5;
export const MIN_COST = 1;
export const MAX_COST = 5;

export const DURATIONS = [30, 60] as const;
export const LEVELS: readonly SkillLevel[] = ['Beginner', 'Intermediate', 'Advanced'];
export const CATEGORIES: readonly SkillCategory[] = [
  'Programming',
  'Design',
  'Music',
  'Languages',
  'Academics',
  'Productivity',
];

export const MSG = {
  NOT_FOUND: 'This slot no longer exists.',
  OWN_OFFER: "You can't book your own offer.",
  SLOT_PAST: "This slot is in the past (or has already started), so it can't be booked.",
  SLOT_TAKEN_OTHER: 'This slot is already taken by another learner.',
  SLOT_TAKEN_SELF: (bookingId: string) =>
    `You have already booked this slot (${bookingId}).`,
  LIMIT: `Booking limit reached: you already have ${MAX_ACTIVE_BOOKINGS} active bookings (maximum ${MAX_ACTIVE_BOOKINGS}). Cancel one or wait until one is completed.`,
  TIME_CLASH_LEARNER: (title: string, start: string, end: string) =>
    `Time clash: you already have ${title} from ${start} to ${end}, which overlaps this slot.`,
  TIME_CLASH_MENTOR: (title: string, start: string, end: string) =>
    `Time clash: you are teaching ${title} from ${start} to ${end}, which overlaps this slot.`,
  NO_CREDITS: (cost: number, balance: number) =>
    `Not enough credits: this session costs ${cost} but you have ${balance}.`,
  FULLY_BOOKED: 'Fully booked: every slot is taken or has passed.',

  BOOKING_NOT_FOUND: 'This booking no longer exists.',
  CANCEL_COMPLETED: "Completed sessions can't be cancelled.",
  CANCEL_ALREADY: 'This session is already cancelled.',
  CANCEL_NOT_LEARNER: 'Only the learner who booked this session can cancel it.',

  COMPLETE_NOT_MENTOR: 'Only the mentor of this offer can complete it.',
  COMPLETE_CANCELLED: "A cancelled session can't be marked as completed.",
  COMPLETE_ALREADY: 'This session is already completed.',
  COMPLETE_TOO_EARLY: (time: string) =>
    `Too early: this session starts ${time}. You can mark it completed only after it starts.`,

  RATE_NOT_LEARNER: 'Only the learner who booked this session can rate it.',
  RATE_NOT_COMPLETED: 'You can rate a session only after it is completed.',
  RATE_ALREADY: "You've already rated this session.",
  RATE_INVALID: 'Please choose a rating from 1 to 5.',

  OFFER_MENTOR_MISSING: 'Selected mentor does not exist.',
  OFFER_TITLE: 'Title must be between 3 and 60 characters.',
  OFFER_CATEGORY: 'Please choose a valid category.',
  OFFER_LEVEL: 'Please choose a valid skill level.',
  OFFER_DURATION: 'Duration must be 30 or 60 minutes.',
  OFFER_COST: `Cost must be a whole number from ${MIN_COST} to ${MAX_COST} credits.`,
  OFFER_NO_SLOTS: 'Please add at least 1 upcoming time slot.',
  OFFER_TOO_MANY_SLOTS: 'You can add at most 10 time slots per offer.',
  OFFER_SLOT_INVALID: (idx: number) => `Slot ${idx + 1} is not a valid date and time.`,
  OFFER_SLOT_PAST: (idx: number) => `Slot ${idx + 1} must be in the future.`,
  OFFER_SLOT_DUPLICATE: (idx: number) => `Slot ${idx + 1} duplicates another slot in this offer.`,
  OFFER_SLOT_OVERLAP: (idx: number, otherTitle?: string) =>
    otherTitle
      ? `Slot ${idx + 1} overlaps with your existing slot on "${otherTitle}".`
      : `Slot ${idx + 1} overlaps another slot in this offer.`,

  MEMBER_NAME_LENGTH: 'Member name must be between 2 and 40 characters.',
  MEMBER_NAME_DUPLICATE: 'A member with that name already exists.',
} as const;
