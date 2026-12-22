import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, Loader2, RefreshCw, Wallet } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  fetchMissingTournaments,
  fetchUserMatchResultsCached,
} from '../lib/firestoreCache';
import { formatInr } from '../lib/scoring';
import { sanitizePayoutReference } from '../lib/validation';
import { useAuth } from '../hooks/useAuth';
import type { MatchResult, Tournament } from '../types/models';

export function PayoutsPage() {
  const { user, profile, authReady } = useAuth();
  const [results, setResults] = useState<MatchResult[]>([]);
  const [tournamentsById, setTournamentsById] = useState<Record<string, Tournament>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadPayouts = useCallback(
    async (forceRefresh = false) => {
      if (!db || !user) {
        setLoading(false);
        return;
      }
      if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const allUserResults = await fetchUserMatchResultsCached(user.uid, forceRefresh);
        const list = allUserResults.filter((r) => r.verificationStatus === 'verified');
        setResults(list);

        const uniqueIds = Array.from(new Set(list.map((r) => r.tournamentId).filter(Boolean)));
        const map = await fetchMissingTournaments(db, uniqueIds);
        setTournamentsById(map);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'match_results');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user],
  );

  useEffect(() => {
    if (!authReady) return;
    if (!db || !user) {
      setLoading(false);
      return;
    }
    void loadPayouts(false);
  }, [authReady, user, loadPayouts]);

  const totals = useMemo(() => {
    const earned = results.reduce((sum, r) => sum + r.prizeWon, 0);
    const paid = results
      .filter((r) => r.payoutStatus === 'paid')
      .reduce((sum, r) => sum + r.prizeWon, 0);
    return { earned, paid, unpaid: Math.max(0, earned - paid) };
  }, [results]);

  if (!user && authReady) {
    return (
      <div className="max-w-lg mx-auto py-12 text-center bg-[#11141B] border border-[#242A37] rounded-2xl p-8 space-y-4">
        <Wallet className="w-10 h-10 text-accent mx-auto" aria-hidden="true" />
        <h1 className="font-display text-3xl font-bold text-white">My Winnings &amp; Payouts</h1>
        <p className="text-sm text-slate-400">
          Sign in to track verified tournament prizes and UPI payout references.
        </p>
        <Link
          to="/auth"
          state={{ from: '/payouts' }}
          className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl bg-accent hover:brightness-110 text-on-accent text-sm font-bold transition-colors whitespace-nowrap"
        >
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-wide text-white">
            Payouts
          </h1>
          <p className="text-xs text-slate-400 mt-0.5 truncate">
            UPI: <span className="font-mono text-slate-200">{profile?.payoutUpi || 'Not set'}</span>{' '}
            ·{' '}
            <Link to="/profile" className="text-accent hover:underline">
              Edit
            </Link>
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadPayouts(true)}
            disabled={refreshing || loading}
            aria-label="Refresh payouts"
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-[#10131A] hover:bg-[#171C26] border border-[#222938] text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-accent ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <Link
            to="/wallet"
            className="inline-flex items-center justify-center min-h-[42px] px-4 rounded-xl bg-[#10131A] hover:bg-[#171C26] border border-[#222938] text-slate-200 text-xs font-semibold transition-colors shrink-0 whitespace-nowrap"
          >
            Wallet
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="bg-[#10131A] border border-[#222938] rounded-2xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#1D222F]">
        <div className="p-5">
          <div className="text-xs font-mono uppercase tracking-wider text-slate-400">
            Total Verified Winnings
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-accent mt-1">
            {formatInr(totals.earned)}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-mono uppercase tracking-wider text-slate-400">
            Paid to UPI
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-emerald-400 mt-1">
            {formatInr(totals.paid)}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-mono uppercase tracking-wider text-slate-400">
            Pending Payout
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-white mt-1">
            {formatInr(totals.unpaid)}
          </div>
        </div>
      </div>

      {/* Payout Ledger */}
      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-7 h-7 text-accent animate-spin" aria-label="Loading payouts" />
        </div>
      ) : results.length === 0 ? (
        <div className="rounded-2xl bg-[#10131A] border border-[#222938] p-8 text-center space-y-2">
          <Wallet className="w-9 h-9 text-slate-500 mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-400">No winnings yet</p>
        </div>
      ) : (
        <div className="bg-[#10131A] border border-[#222938] rounded-2xl divide-y divide-[#1D222F]">
          {results.map((item) => {
            const tourney = tournamentsById[item.tournamentId];
            const isPaid = item.payoutStatus === 'paid';
            const cleanRef = sanitizePayoutReference(item.payoutReference);
            return (
              <div
                key={item.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="text-xs font-mono text-slate-400">
                    Rank #{item.rankPosition} · {item.kills} Kills · {item.totalPoints} Total Pts
                  </div>
                  <h3 className="font-display text-xl font-bold text-white">
                    {tourney?.title || item.tournamentId}
                  </h3>
                  {isPaid && cleanRef && (
                    <div className="text-xs text-emerald-300 font-mono">
                      Payout UTR: {cleanRef}
                    </div>
                  )}
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                  <div className="font-mono tabular-nums text-lg font-bold text-accent">
                    {formatInr(item.prizeWon)}
                  </div>
                  <div
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      isPaid ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {isPaid ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Paid
                      </>
                    ) : (
                      <>
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        Unpaid
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
