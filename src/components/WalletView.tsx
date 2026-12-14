import { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Download,
  RotateCcw,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { START_CREDITS } from '../core/config.ts';
import {
  auditCredits,
  csvEscapeCell,
  formatDateTime,
  getMemberBalance,
} from '../core/rules.ts';
import type { AppState, LedgerEntryType } from '../core/types.ts';

interface WalletViewProps {
  state: AppState;
  currentMemberId: string;
  onGoToMarket: () => void;
}

export function WalletView({
  state,
  currentMemberId,
  onGoToMarket,
}: WalletViewProps) {
  const [typeFilter, setTypeFilter] = useState<'all' | LedgerEntryType>('all');

  const member = state.members.find((m) => m.id === currentMemberId);
  const balance = getMemberBalance(state, currentMemberId);
  const audit = auditCredits(state);

  // Chronological entries for this member to compute accurate running balance
  const memberChrono = state.ledger
    .filter((l) => l.memberId === currentMemberId)
    .slice()
    .sort((a, b) => a.at - b.at);

  let running = START_CREDITS;
  const enrichedAsc = memberChrono.map((entry) => {
    running += entry.amount;
    return { ...entry, runningBalance: running };
  });

  // Proof string: "10 + (-3) + 1 = 8, matches"
  const terms = enrichedAsc.map((e) => (e.amount < 0 ? `(${e.amount})` : `${e.amount}`));
  const proofEquation =
    terms.length > 0
      ? `${START_CREDITS} + ${terms.join(' + ')} = ${balance}`
      : `${START_CREDITS} = ${balance}`;
  const proofMatches = running === balance;

  const spent = memberChrono
    .filter((e) => e.type === 'booking')
    .reduce((acc, e) => acc + Math.abs(e.amount), 0);
  const earned = memberChrono
    .filter((e) => e.type === 'earning')
    .reduce((acc, e) => acc + e.amount, 0);
  const refunded = memberChrono
    .filter((e) => e.type === 'refund')
    .reduce((acc, e) => acc + e.amount, 0);
  const heldEscrow = state.bookings
    .filter((b) => b.learnerId === currentMemberId && b.status === 'Booked')
    .reduce((acc, b) => acc + b.cost, 0);

  // Display newest first
  const newestFirst = enrichedAsc
    .slice()
    .reverse()
    .filter((e) => (typeFilter === 'all' ? true : e.type === typeFilter));

  const handleExportCsv = () => {
    const headers = ['Date (ISO)', 'Type', 'Amount', 'Running Balance', 'Booking ID', 'Session'];
    const rows = newestFirst.map((entry) => [
      csvEscapeCell(new Date(entry.at).toISOString()),
      csvEscapeCell(entry.type),
      csvEscapeCell(entry.amount > 0 ? `+${entry.amount}` : String(entry.amount)),
      csvEscapeCell(entry.runningBalance),
      csvEscapeCell(entry.bookingId),
      csvEscapeCell(entry.offerTitle),
    ]);
    const csv = [headers.map(csvEscapeCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `skillswap-ledger-${(member?.name || 'member').toLowerCase().replace(/\s+/g, '-')}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderTypeBadge = (type: LedgerEntryType) => {
    if (type === 'booking') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-400">
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Booking</span>
        </span>
      );
    }
    if (type === 'refund') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Refund</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
        <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Earning</span>
      </span>
    );
  };

  return (
    <section aria-labelledby="wallet-heading" className="space-y-6">
      <div className="flex flex-col gap-2 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <h1
            id="wallet-heading"
            className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white"
          >
            Credit Wallet
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Derived ledger balance for <strong className="font-semibold text-slate-900 dark:text-white">{member?.name}</strong>
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={newestFirst.length === 0}
          className="inline-flex min-h-[44px] items-center gap-2 self-start rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Balance + Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5 sm:col-span-2 lg:col-span-1 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Wallet className="h-4 w-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
            <span>Current balance</span>
          </div>
          <p
            data-testid="wallet-balance"
            className="mt-2 font-mono text-4xl font-extrabold tracking-tight text-slate-900 tabular-nums dark:text-white"
          >
            {balance}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Starting credits: {START_CREDITS}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total spent</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
            {spent}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Across bookings</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total earned</p>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
            +{earned}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">On completed teaching</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total refunded</p>
          <p className="mt-2 font-mono text-2xl font-bold text-amber-700 tabular-nums dark:text-amber-400">
            +{refunded}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">From cancellations</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Held for sessions</p>
          <p className="mt-2 font-mono text-2xl font-bold text-blue-700 tabular-nums dark:text-blue-400">
            {heldEscrow}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">In escrow until finished</p>
        </div>
      </div>

      {/* Global Credit Reconciliation Audit Panel */}
      <div
        data-testid="credit-audit-panel"
        className={`rounded-xl border p-4 text-sm ${
          audit.ok
            ? 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100'
            : 'border-red-300 bg-red-50 text-red-950 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold">
            <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{audit.ok ? 'Credits reconcile' : 'Credit audit mismatch'}</span>
          </div>
          <span className="font-mono text-xs font-semibold tabular-nums">
            Sum(balances) {audit.totalBalances} + Escrow {audit.escrow} + Pool {audit.pool} ={' '}
            {audit.totalActual} / {audit.totalExpected} ({audit.memberCount} members × {START_CREDITS})
          </span>
        </div>
        <p className="mt-1 text-xs opacity-85">
          No credits are ever lost or created: member balances + held bookings + retained late-cancel fees always equal total starting credits.
        </p>
      </div>

      {/* Ledger Controls & Proof */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Transaction Ledger
            </h2>
            <p
              data-testid="ledger-proof"
              className="mt-1 flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              <span>
                {proofEquation}, {proofMatches ? 'matches' : 'mismatch'}
              </span>
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Balance is computed live from your 10 starting credits plus every transaction below.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter ledger by type">
            {(
              [
                ['all', 'All'],
                ['booking', 'Bookings'],
                ['refund', 'Refunds'],
                ['earning', 'Earnings'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={typeFilter === val}
                onClick={() => setTypeFilter(val)}
                className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  typeFilter === val
                    ? 'bg-blue-700 text-white dark:bg-blue-600'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {memberChrono.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-8 text-center dark:border-slate-800 dark:bg-slate-800/40">
            <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
              No credit transactions yet.
            </p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Your starting 10 credits are ready. Book a session in the Marketplace or complete a teaching session.
            </p>
            <button
              type="button"
              onClick={onGoToMarket}
              className="mt-4 min-h-[44px] rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Browse Marketplace
            </button>
          </div>
        ) : newestFirst.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-600 dark:text-slate-400">
            No transactions match the selected filter.
          </p>
        ) : (
          <>
            {/* Desktop / Tablet Table */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">Credit ledger entries newest first</caption>
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-400">
                    <th scope="col" className="py-2.5 pr-4">Date &amp; time</th>
                    <th scope="col" className="py-2.5 pr-4">Type</th>
                    <th scope="col" className="py-2.5 pr-4">Session</th>
                    <th scope="col" className="py-2.5 pr-4 text-right">Amount</th>
                    <th scope="col" className="py-2.5 text-right">Running balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {newestFirst.map((entry) => {
                    const amountText = entry.amount > 0 ? `+${entry.amount}` : `${entry.amount}`;
                    const amountColor =
                      entry.amount > 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : entry.amount < 0
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-slate-600 dark:text-slate-400';

                    return (
                      <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 pr-4 font-mono text-xs text-slate-600 whitespace-nowrap dark:text-slate-400">
                          {formatDateTime(entry.at)}
                        </td>
                        <td className="py-3 pr-4 whitespace-nowrap">{renderTypeBadge(entry.type)}</td>
                        <td className="py-3 pr-4">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {entry.offerTitle}
                          </div>
                          <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                            {entry.bookingId}
                          </div>
                        </td>
                        <td className={`py-3 pr-4 text-right font-mono font-bold tabular-nums ${amountColor}`}>
                          {amountText}
                        </td>
                        <td className="py-3 text-right font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                          {entry.runningBalance}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards */}
            <div className="space-y-3 sm:hidden">
              {newestFirst.map((entry) => {
                const amountText = entry.amount > 0 ? `+${entry.amount}` : `${entry.amount}`;
                const amountColor =
                  entry.amount > 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : entry.amount < 0
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-slate-600 dark:text-slate-400';
                return (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between gap-2">
                      {renderTypeBadge(entry.type)}
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {formatDateTime(entry.at)}
                      </span>
                    </div>
                    <p className="mt-1.5 font-semibold text-slate-900 dark:text-slate-100">
                      {entry.offerTitle}
                    </p>
                    <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                      {entry.bookingId}
                    </p>
                    <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
                      <span className={`font-mono text-sm font-bold tabular-nums ${amountColor}`}>
                        Amount: {amountText}
                      </span>
                      <span className="font-mono font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                        Balance: {entry.runningBalance}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
