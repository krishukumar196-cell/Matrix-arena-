import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { CheckCircle2, Clock, Loader2, Wallet } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatInr } from '../lib/scoring';
import { useAuth } from '../hooks/useAuth';
import type { MatchResult, Tournament } from '../types/models';

export function PayoutsPage() {
  const { user, profile, authReady } = useAuth();
  const [results, setResults] = useState<MatchResult[]>([]);
  const [tournamentsById, setTournamentsById] = useState<Record<string, Tournament>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!authReady) return;
    if (!db || !user) {
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, 'match_results'),
      where('userId', '==', user.uid),
      limit(50),
    );
    const unsub = onSnapshot(
      q,
      async (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<MatchResult, 'id'>) }))
          .filter((r) => r.verificationStatus === 'verified')
          .sort(
            (a, b) =>
              (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
          );
        setResults(list);

        const uniqueIds = Array.from(new Set(list.map((r) => r.tournamentId)));
        const map: Record<string, Tournament> = {};
        await Promise.all(
          uniqueIds.map(async (tid) => {
            try {
              const tSnap = await getDoc(doc(db!, 'tournaments', tid));
              if (tSnap.exists()) {
                map[tid] = { id: tSnap.id, ...(tSnap.data() as Omit<Tournament, 'id'>) };
              }
            } catch {
              // Ignore
            }
          }),
        );
        setTournamentsById(map);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'match_results');
      },
    );

    return unsub;
  }, [authReady, user]);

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
        <Wallet className="w-10 h-10 text-[#C6FF2E] mx-auto" aria-hidden="true" />
        <h1 className="font-display text-3xl font-bold text-white">My Winnings &amp; Payouts</h1>
        <p className="text-sm text-slate-400">
          Sign in to track verified tournament prizes and UPI payout references.
        </p>
        <Link
          to="/auth"
          state={{ from: '/payouts' }}
          className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl bg-[#C6FF2E] hover:brightness-110 text-[#07080A] text-sm font-bold transition-colors whitespace-nowrap"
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
            <Link to="/profile" className="text-[#C6FF2E] hover:underline">
              Edit
            </Link>
          </p>
        </div>
        <Link
          to="/wallet"
          className="inline-flex items-center justify-center min-h-[42px] px-4 rounded-xl bg-[#10131A] hover:bg-[#171C26] border border-[#222938] text-slate-200 text-xs font-semibold transition-colors shrink-0 whitespace-nowrap"
        >
          Wallet
        </Link>
      </div>

      {/* KPI Strip */}
      <div className="bg-[#10131A] border border-[#222938] rounded-2xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#1D222F]">
        <div className="p-5">
          <div className="text-xs font-mono uppercase tracking-wider text-slate-400">
            Total Verified Winnings
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#C6FF2E] mt-1">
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
          <Loader2 className="w-7 h-7 text-[#C6FF2E] animate-spin" aria-label="Loading payouts" />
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
                  {isPaid && item.payoutReference && (
                    <div className="text-xs text-emerald-300 font-mono">
                      Payout UTR: {item.payoutReference}
                    </div>
                  )}
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                  <div className="font-mono tabular-nums text-lg font-bold text-[#C6FF2E]">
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
