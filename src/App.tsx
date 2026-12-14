import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, FlaskConical, ShieldCheck } from 'lucide-react';
import { BookingModal } from './components/BookingModal.tsx';
import { Header, type NavRoute } from './components/Header.tsx';
import { MarketplaceView } from './components/MarketplaceView.tsx';
import { MentorDeskView } from './components/MentorDeskView.tsx';
import { MobileNav } from './components/MobileNav.tsx';
import { Modal } from './components/Modal.tsx';
import { MySessionsView } from './components/MySessionsView.tsx';
import { SelfTestsModal } from './components/SelfTestsModal.tsx';
import { ToastList, type ToastItem } from './components/ToastList.tsx';
import { WalletView } from './components/WalletView.tsx';
import { ROLL_NUMBER, STORAGE_KEY } from './core/config.ts';
import {
  addMember,
  auditCredits,
  bookSlot,
  cancelBooking,
  completeSession,
  createOffer,
  isValidAppState,
  rateSession,
} from './core/rules.ts';
import type { AppState, Offer } from './core/types.ts';
import {
  executeMutation,
  fetchLatestServerState,
  getSavedTheme,
  loadInitialAppState,
  persistSelectedMemberId,
  resetDemoState,
  resolveSelectedMemberId,
  saveTheme,
} from './storage/clientStore.ts';

function parseHashRoute(): NavRoute {
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (hash === 'wallet') return 'wallet';
  if (hash === 'sessions') return 'sessions';
  if (hash === 'mentor') return 'mentor';
  return 'market';
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [activeRoute, setActiveRoute] = useState<NavRoute>(() => parseHashRoute());
  const [now, setNow] = useState<number>(() => Date.now());
  const [storageBlocked, setStorageBlocked] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => getSavedTheme());
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Modals
  const [bookingOffer, setBookingOffer] = useState<Offer | null>(null);
  const [newMemberOpen, setNewMemberOpen] = useState(false);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberError, setNewMemberError] = useState<string | null>(null);
  const [creatingMember, setCreatingMember] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [testsOpen, setTestsOpen] = useState(false);

  const pushToast = useCallback((type: ToastItem['type'], message: string, replaceKey?: string) => {
    const id = replaceKey || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => {
      const filtered = replaceKey ? prev.filter((t) => t.id !== replaceKey) : prev;
      const next = [...filtered, { id, type, message }];
      // Keep stack compact so controls underneath stay unobstructed
      return next.length > 3 ? next.slice(next.length - 3) : next;
    });
    if (type !== 'error') {
      const duration = type === 'info' ? 2800 : 4500;
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
    }
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Set document title & apply theme
  useEffect(() => {
    document.title = `SkillSwap | Roll No ${ROLL_NUMBER}`;
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    saveTheme(theme);
  }, [theme]);

  // Initial load from backend API (with localStorage fallback)
  useEffect(() => {
    let mounted = true;
    void loadInitialAppState().then((res) => {
      if (!mounted) return;
      setState(res.state);
      setStorageBlocked(res.storageBlocked);
      setNotice(res.notice);
      setSelectedMemberId(resolveSelectedMemberId(res.state));
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Hash routing listener
  useEffect(() => {
    if (!window.location.hash) {
      window.location.hash = '#/market';
    }
    const onHashChange = () => {
      setActiveRoute(parseHashRoute());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const syncFromServer = useCallback(() => {
    void fetchLatestServerState().then((latest) => {
      if (latest) {
        setState(latest);
      }
    });
  }, []);

  // 30-second ticker for real-time slot/status re-renders + silent server sync
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
      syncFromServer();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [syncFromServer]);

  // Multi-tab sync via localStorage 'storage' event + window focus refresh
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (isValidAppState(parsed)) {
            setState(parsed);
            setSelectedMemberId((curr) =>
              parsed.members.some((m) => m.id === curr)
                ? curr
                : resolveSelectedMemberId(parsed),
            );
          }
        } catch {
          // Ignore invalid external storage writes
        }
      }
    };

    const onFocus = () => {
      setNow(Date.now());
      syncFromServer();
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
    };
  }, [syncFromServer]);

  const navigate = (route: NavRoute) => {
    window.location.hash = `#/${route}`;
    setActiveRoute(route);
    syncFromServer();
  };

  const handleSelectMember = (memberId: string) => {
    if (!state) return;
    persistSelectedMemberId(memberId);
    setSelectedMemberId(memberId);
    syncFromServer();
    const member = state.members.find((m) => m.id === memberId);
    if (member) {
      pushToast('info', `Now acting as ${member.name}`, 'member-switch');
    }
  };

  const handleBookSlot = async (offerId: string, slotId: string) => {
    const outcome = await executeMutation(
      '/api/bookings',
      { learnerId: selectedMemberId, offerId, slotId },
      (latest, ts) => bookSlot(latest, { learnerId: selectedMemberId, offerId, slotId }, ts),
    );
    setNow(Date.now());
    if (!outcome.ok) {
      if (outcome.latestState) {
        setState(outcome.latestState);
      }
      outcome.errors.forEach((err) => pushToast('error', err.message));
      return { ok: false, errors: outcome.errors };
    }
    setState(outcome.state);
    const { booking, newBalance } = outcome.result;
    const costWord = booking.cost === 1 ? 'credit' : 'credits';
    pushToast(
      'success',
      `Booked "${booking.offerTitle}" (${booking.id}) for ${booking.cost} ${costWord}. New balance: ${newBalance}.`,
    );
    return {
      ok: true,
      booking: outcome.result.booking,
      mentor: outcome.result.mentor,
      newBalance: outcome.result.newBalance,
    };
  };

  const handleCancelBooking = async (bookingId: string): Promise<boolean> => {
    const outcome = await executeMutation(
      `/api/bookings/${encodeURIComponent(bookingId)}/cancel`,
      { actorId: selectedMemberId },
      (latest, ts) => cancelBooking(latest, { bookingId, actorId: selectedMemberId }, ts),
    );
    setNow(Date.now());
    if (!outcome.ok) {
      if (outcome.latestState) {
        setState(outcome.latestState);
      }
      outcome.errors.forEach((err) => pushToast('error', err.message));
      return false;
    }
    setState(outcome.state);
    const { refund, tier, newBalance } = outcome.result;
    const refundWord = refund === 1 ? 'credit' : 'credits';
    pushToast(
      'success',
      `Booking ${bookingId} cancelled (${tier === 'full' ? 'full refund' : '50% rounded down'}). Refunded ${refund} ${refundWord}. New balance: ${newBalance}.`,
    );
    return true;
  };

  const handleBlockedCancel = async (bookingId: string): Promise<void> => {
    if (!state) return;
    const outcome = cancelBooking(state, { bookingId, actorId: selectedMemberId }, Date.now());
    if (!outcome.ok) {
      outcome.errors.forEach((err) => pushToast('error', err.message));
    }
  };

  const handleRateSession = async (bookingId: string, rating: number): Promise<boolean> => {
    const outcome = await executeMutation(
      `/api/bookings/${encodeURIComponent(bookingId)}/rate`,
      { actorId: selectedMemberId, rating },
      (latest, ts) =>
        rateSession(latest, { bookingId, actorId: selectedMemberId, rating }, ts),
    );
    if (!outcome.ok) {
      if (outcome.latestState) {
        setState(outcome.latestState);
      }
      outcome.errors.forEach((err) => pushToast('error', err.message));
      return false;
    }
    setState(outcome.state);
    pushToast(
      'success',
      `Rated session ${bookingId} ${rating}/5. Updated offer rating: ${outcome.result.offerRating.display}.`,
    );
    return true;
  };

  const handleCreateOffer = async (payload: {
    mentorId: string;
    title: string;
    category: string;
    level: string;
    durationMin: number;
    cost: number;
    slotStarts: string[];
  }) => {
    const outcome = await executeMutation(
      '/api/offers',
      payload,
      (latest, ts) => createOffer(latest, payload, ts),
    );
    setNow(Date.now());
    if (!outcome.ok) {
      if (outcome.latestState) {
        setState(outcome.latestState);
      }
      outcome.errors.forEach((err) => pushToast('error', err.message));
      return { ok: false, errors: outcome.errors };
    }
    setState(outcome.state);
    pushToast(
      'success',
      `Published "${outcome.result.offer.title}" (${outcome.result.offer.cost} cr, ${outcome.result.offer.slots.length} slots) to the Marketplace.`,
    );
    return { ok: true };
  };

  const handleCompleteSession = async (bookingId: string) => {
    const outcome = await executeMutation(
      `/api/bookings/${encodeURIComponent(bookingId)}/complete`,
      { actorId: selectedMemberId },
      (latest, ts) => completeSession(latest, { bookingId, actorId: selectedMemberId }, ts),
    );
    setNow(Date.now());
    if (!outcome.ok) {
      if (outcome.latestState) {
        setState(outcome.latestState);
      }
      outcome.errors.forEach((err) => pushToast('error', err.message));
      return;
    }
    setState(outcome.state);
    const { earned, newBalance } = outcome.result;
    const earnedWord = earned === 1 ? 'credit' : 'credits';
    pushToast(
      'success',
      `Session ${bookingId} marked completed. Earned +${earned} ${earnedWord}. New balance: ${newBalance}.`,
    );
  };

  const handleAddMember = async () => {
    if (creatingMember) return;
    setCreatingMember(true);
    setNewMemberError(null);
    const outcome = await executeMutation(
      '/api/members',
      { name: newMemberName },
      (latest, ts) => addMember(latest, { name: newMemberName }, ts),
    );
    setCreatingMember(false);
    if (!outcome.ok) {
      if (outcome.latestState) {
        setState(outcome.latestState);
      }
      setNewMemberError(outcome.errors.map((e) => e.message).join(' '));
      return;
    }
    setState(outcome.state);
    const created = outcome.result.member;
    persistSelectedMemberId(created.id);
    setSelectedMemberId(created.id);
    setNewMemberName('');
    setNewMemberOpen(false);
    pushToast('success', `Created member "${created.name}" with 10 starting credits.`);
  };

  const handleResetDemo = async () => {
    if (resetting) return;
    setResetting(true);
    const res = await resetDemoState();
    setResetting(false);
    setNow(Date.now());
    setState(res.state);
    const aarav = res.state.members.find((m) => m.name === 'Aarav Mehta') || res.state.members[0];
    if (aarav) {
      persistSelectedMemberId(aarav.id);
      setSelectedMemberId(aarav.id);
    }
    setResetConfirmOpen(false);
    setNotice(null);
    pushToast('success', 'Demo reset complete. Restored fresh slots and selected Aarav Mehta (10 credits).');
  };

  if (!state) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-800 dark:bg-slate-950 dark:text-slate-200">
        <p className="text-sm font-semibold">Loading SkillSwap...</p>
      </div>
    );
  }

  const audit = auditCredits(state);
  const currentModalOffer = bookingOffer
    ? state.offers.find((o) => o.id === bookingOffer.id) || bookingOffer
    : null;

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Header
        state={state}
        selectedMemberId={selectedMemberId}
        activeRoute={activeRoute}
        theme={theme}
        onNavigate={navigate}
        onSelectMember={handleSelectMember}
        onOpenNewMember={() => {
          setNewMemberName('');
          setNewMemberError(null);
          setNewMemberOpen(true);
        }}
        onOpenResetConfirm={() => setResetConfirmOpen(true)}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      />

      {/* Persistent warnings */}
      {(storageBlocked || notice) && (
        <div className="mx-auto mt-4 w-full max-w-7xl space-y-2 px-3 sm:px-6">
          {storageBlocked && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-100"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Storage is blocked: your data will be lost on refresh.</span>
            </div>
          )}
          {notice && (
            <div
              role="status"
              className="flex items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-100"
            >
              <span>{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-xs font-semibold underline"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-6 pb-24 sm:px-6 md:pb-10">
        {activeRoute === 'market' && (
          <MarketplaceView
            state={state}
            currentMemberId={selectedMemberId}
            now={now}
            onSelectOfferToBook={(offer) => {
              setBookingOffer(offer);
              syncFromServer();
            }}
            onBlockedClick={(msg) => pushToast('error', msg)}
            onResetDemo={() => setResetConfirmOpen(true)}
          />
        )}

        {activeRoute === 'wallet' && (
          <WalletView
            state={state}
            currentMemberId={selectedMemberId}
            onGoToMarket={() => navigate('market')}
          />
        )}

        {activeRoute === 'sessions' && (
          <MySessionsView
            state={state}
            currentMemberId={selectedMemberId}
            now={now}
            onCancelBooking={handleCancelBooking}
            onBlockedCancel={handleBlockedCancel}
            onRateSession={handleRateSession}
            onGoToMarket={() => navigate('market')}
          />
        )}

        {activeRoute === 'mentor' && (
          <MentorDeskView
            state={state}
            currentMemberId={selectedMemberId}
            now={now}
            onCreateOffer={handleCreateOffer}
            onCompleteSession={handleCompleteSession}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 pb-20 md:pb-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-3 text-xs text-slate-600 sm:px-6 dark:text-slate-400">
          <div className="flex items-center gap-2 font-medium">
            <ShieldCheck
              className={`h-4 w-4 ${audit.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}
              aria-hidden="true"
            />
            <span>
              {audit.ok ? 'Credits reconcile' : 'Credit audit failed'} · {audit.totalExpected} total credits across {audit.memberCount} members
            </span>
          </div>

          <button
            type="button"
            onClick={() => setTestsOpen(true)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Run self-tests</span>
          </button>
        </div>
      </footer>

      <MobileNav activeRoute={activeRoute} onNavigate={navigate} />

      <ToastList toasts={toasts} onDismiss={dismissToast} />

      <BookingModal
        open={Boolean(bookingOffer)}
        state={state}
        offer={currentModalOffer}
        currentMemberId={selectedMemberId}
        now={now}
        onClose={() => setBookingOffer(null)}
        onBook={handleBookSlot}
        onGoToSessions={() => navigate('sessions')}
      />

      {/* New Member Modal */}
      <Modal
        open={newMemberOpen}
        title="Add Demo Member"
        onClose={() => setNewMemberOpen(false)}
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAddMember();
          }}
          className="space-y-4"
        >
          <p className="text-sm text-slate-600 dark:text-slate-300">
            New members start with exactly 10 credits and an empty transaction ledger.
          </p>
          <div>
            <label
              htmlFor="new-member-name"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Member name (2–40 characters)
            </label>
            <input
              id="new-member-name"
              type="text"
              value={newMemberName}
              onChange={(e) => setNewMemberName(e.target.value)}
              placeholder="e.g. Zara Verma"
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            {newMemberError && (
              <p role="alert" className="mt-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
                {newMemberError}
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setNewMemberOpen(false)}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingMember}
              className="min-h-[44px] rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {creatingMember ? 'Creating...' : 'Create member'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset Demo Confirm Modal */}
      <Modal
        open={resetConfirmOpen}
        title="Reset Demo Data?"
        onClose={() => {
          if (!resetting) setResetConfirmOpen(false);
        }}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700 dark:text-slate-300">
            This will erase all custom offers, bookings, and ratings, regenerate fresh demo slots from the current time, and switch back to Aarav Mehta (10 credits).
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetConfirmOpen(false)}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={resetting}
              onClick={() => void handleResetDemo()}
              className="min-h-[44px] rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
            >
              {resetting ? 'Resetting...' : 'Yes, reset demo'}
            </button>
          </div>
        </div>
      </Modal>

      <SelfTestsModal open={testsOpen} onClose={() => setTestsOpen(false)} />
    </div>
  );
}
