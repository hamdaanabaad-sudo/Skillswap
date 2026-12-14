export type SkillCategory =
  | 'Programming'
  | 'Design'
  | 'Music'
  | 'Languages'
  | 'Academics'
  | 'Productivity';

export type SkillLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export type BookingStatus = 'Booked' | 'Completed' | 'Cancelled';

export type LedgerEntryType = 'booking' | 'refund' | 'earning';

export interface Member {
  id: string;
  name: string;
  createdAt?: number;
}

export interface OfferSlot {
  id: string;
  startsAt: number;
}

export interface Offer {
  id: string;
  mentorId: string;
  title: string;
  category: SkillCategory;
  level: SkillLevel;
  durationMin: 30 | 60;
  cost: number;
  slots: OfferSlot[];
  baseRatingSum: number;
  baseRatingCount: number;
  createdAt: number;
}

export interface Booking {
  id: string;
  offerId: string;
  slotId: string;
  learnerId: string;
  mentorId: string;
  offerTitle: string;
  startsAt: number;
  endsAt: number;
  cost: number;
  status: BookingStatus;
  createdAt: number;
  cancelledAt?: number;
  refundAmount?: number;
  completedAt?: number;
  rating?: number;
  ratedAt?: number;
}

export interface LedgerEntry {
  id: string;
  memberId: string;
  type: LedgerEntryType;
  amount: number;
  bookingId: string;
  offerId: string;
  offerTitle: string;
  at: number;
  note: string;
}

export interface AppState {
  version: number;
  members: Member[];
  offers: Offer[];
  bookings: Booking[];
  ledger: LedgerEntry[];
  seededAt: number;
}

export interface RuleError {
  code: string;
  message: string;
  field?: string;
}

export type RuleResult<T = Record<string, unknown>> =
  | { ok: true; state: AppState; result: T }
  | { ok: false; errors: RuleError[] };

export interface MemberAudit {
  memberId: string;
  name: string;
  balance: number;
  ledgerSum: number;
  matches: boolean;
}

export interface AuditResult {
  ok: boolean;
  memberCount: number;
  totalExpected: number;
  totalBalances: number;
  escrow: number;
  pool: number;
  totalActual: number;
  perMember: MemberAudit[];
  issues: string[];
}

export interface CancellationPreview {
  refund: number;
  tier: 'full' | 'partial';
  explanation: string;
  msBefore: number;
  cost: number;
}

export type SlotAvailability = 'Available' | 'Taken' | 'Passed';

export interface MarketFilterOptions {
  search?: string;
  category?: string;
  level?: string;
  sort?: 'default' | 'cost-asc' | 'cost-desc' | 'rating-desc' | 'rating-asc';
}
