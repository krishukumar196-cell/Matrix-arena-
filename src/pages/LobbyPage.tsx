import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { ArrowRight, PlusCircle, ShieldCheck, Trophy } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  HERO_BANNER_IMAGE,
  MAP_VISUALS,
  formatInr,
  formatModeLabel,
  getSlotAvailability,
} from '../lib/scoring';
import { useAuth } from '../hooks/useAuth';
import { CountdownTimer } from '../components/CountdownTimer';
import { PWAInstallButton } from '../components/PWAInstallButton';
import type { Tournament, TournamentMode, TournamentStatus } from '../types/models';

type StatusFilter = 'all' | TournamentStatus;
type ModeFilter = 'all' | TournamentMode;

const STATUS_TABS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'live', label: 'Live' },
  { value: 'completed', label: 'Completed' },
];

const MODE_TABS: { value: ModeFilter; label: string }[] = [
  { value: 'all', label: 'All Modes' },
  { value: 'BR_SOLO', label: 'Solo' },
  { value: 'BR_DUO', label: 'Duo' },
  { value: 'BR_SQUAD', label: 'Squad' },
  { value: 'CS_SQUAD', label: 'Clash Squad' },
];

export function LobbyPage() {
  const { user, isAdmin } = useAuth();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');

  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, 'tournaments'),
      orderBy('startTime', 'desc'),
      limit(50),
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: Tournament[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: String(data.title ?? ''),
            mode: data.mode as TournamentMode,
            map: data.map,
            entryFee: Number(data.entryFee ?? 0),
            prizePool: Number(data.prizePool ?? 0),
            perKillPrize: Number(data.perKillPrize ?? 0),
            prizeBreakdown: (data.prizeBreakdown ?? {}) as Record<string, number>,
            scoringRules: data.scoringRules ?? { kill: 1, placement: {} },
            maxSlots: Number(data.maxSlots ?? 48),
            filledSlots: Number(data.filledSlots ?? 0),
            startTime: data.startTime,
            revealAt: data.revealAt,
            status: data.status as TournamentStatus,
            rules: String(data.rules ?? ''),
            upiId: String(data.upiId ?? ''),
            upiQrDataUrl: String(data.upiQrDataUrl ?? ''),
            createdAt: data.createdAt ?? null,
          };
        });
        setTournaments(items);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'tournaments');
      },
    );

    return unsubscribe;
  }, []);

  const filtered = useMemo(() => {
    return tournaments.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (modeFilter !== 'all' && t.mode !== modeFilter) return false;
      return true;
    });
  }, [tournaments, statusFilter, modeFilter]);

  const totalPrizePool = useMemo(
    () => tournaments.filter((t) => t.status !== 'cancelled').reduce((sum, t) => sum + t.prizePool, 0),
    [tournaments],
  );
  const openCount = useMemo(
    () => tournaments.filter((t) => t.status === 'upcoming' || t.status === 'live').length,
    [tournaments],
  );

  return (
    <div className="space-y-8">
      {/* Hero Banner — Single Dominant Visual Focal Anchor */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-800 bg-[#131A2A]">
        <img
          src={HERO_BANNER_IMAGE}
          alt="Competitive Free Fire tournament battleground island at twilight"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B0F19] via-[#0B0F19]/85 to-[#0B0F19]/40" />

        <div className="relative z-10 px-6 py-8 sm:px-8 sm:py-10 lg:py-12 max-w-2xl space-y-5">
          <div className="text-xs font-medium text-[#F59E0B] tracking-wide">
            Verified Custom Rooms · Instant UPI Payouts · Zero-Leak Room Reveals
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-wide text-white leading-[1.05]">
            Drop In. Dominate The Lobby. Claim Real INR Prizes.
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
            Book verified Battle Royale and Clash Squad slots with 12-digit UTR tracking, receive
            timed Room ID &amp; Password reveals 15 minutes before drop, and track official
            leaderboards.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {user ? (
              <Link
                to="/matches"
                className="inline-flex items-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold whitespace-nowrap transition-colors"
              >
                <span>My Matches &amp; Room IDs</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            ) : (
              <Link
                to="/auth"
                className="inline-flex items-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold whitespace-nowrap transition-colors"
              >
                <span>Join &amp; Register Squad</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            )}

            {isAdmin && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-2 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#131A2A]/90 hover:bg-[#1A2338] border border-slate-700 text-amber-400 text-sm font-semibold whitespace-nowrap transition-colors"
              >
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>Manage Tournaments</span>
              </Link>
            )}

            <PWAInstallButton variant="hero" />
          </div>
        </div>
      </section>

      {/* Filter Bar + Summary Row */}
      <section className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white whitespace-nowrap">
              Tournaments Lobby
            </h2>
            {!loading && (
              <span className="text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap">
                {openCount} Active · {formatInr(totalPrizePool)} Total Pool
              </span>
            )}
          </div>

          {/* Status Segmented Tabs */}
          <div
            role="tablist"
            aria-label="Filter tournaments by status"
            className="grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[#131A2A] border border-slate-800 w-full sm:w-auto"
          >
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.value)}
                  className={`min-h-[38px] px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#FF5E1A] text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Mode Filter Controls */}
        <div
          role="group"
          aria-label="Filter tournaments by mode"
          className="flex flex-wrap items-center gap-2"
        >
          {MODE_TABS.map((tab) => {
            const active = modeFilter === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                aria-pressed={active}
                onClick={() => setModeFilter(tab.value)}
                className={`min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                  active
                    ? 'bg-[#1A2338] border-[#F59E0B] text-amber-300'
                    : 'bg-[#131A2A] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Tournaments Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="rounded-2xl bg-[#131A2A] border border-slate-800 overflow-hidden animate-pulse"
            >
              <div className="h-40 bg-slate-800/70" />
              <div className="p-5 space-y-4">
                <div className="h-5 w-3/4 bg-slate-800 rounded" />
                <div className="h-4 w-1/2 bg-slate-800/70 rounded" />
                <div className="h-10 bg-slate-800/60 rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#131A2A] border border-slate-800 p-10 text-center space-y-4">
          <Trophy className="w-10 h-10 text-slate-500 mx-auto" aria-hidden="true" />
          <div className="space-y-1">
            <h3 className="font-display text-2xl font-bold text-white">
              {tournaments.length === 0
                ? 'No Tournaments Scheduled Yet'
                : 'No Tournaments Match Your Filter'}
            </h3>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              {tournaments.length === 0
                ? 'No tournaments have been published yet. Admins can create the first Free Fire lobby from the Admin Panel.'
                : 'Try switching back to All statuses or All Modes to view available lobbies.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {(statusFilter !== 'all' || modeFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setModeFilter('all');
                }}
                className="px-4 py-2.5 rounded-xl bg-[#1A2338] hover:bg-slate-700 text-sm font-medium text-white transition-colors"
              >
                Reset Filters
              </button>
            )}
            {isAdmin && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold transition-colors"
              >
                <PlusCircle className="w-4 h-4" aria-hidden="true" />
                Create Tournament
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((tournament) => {
            const visual = MAP_VISUALS[tournament.map] ?? MAP_VISUALS.Bermuda;
            const slots = getSlotAvailability(tournament.filledSlots, tournament.maxSlots);
            const startMs = tournament.startTime?.toMillis?.() ?? Date.now();
            const statusColor =
              tournament.status === 'live'
                ? 'text-emerald-400'
                : tournament.status === 'upcoming'
                  ? 'text-[#F59E0B]'
                  : tournament.status === 'completed'
                    ? 'text-slate-400'
                    : 'text-rose-400';

            return (
              <Link
                key={tournament.id}
                to={`/tournaments/${tournament.id}`}
                className="group flex flex-col rounded-2xl bg-[#131A2A] border border-slate-800 hover:border-slate-600 overflow-hidden transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5E1A]"
              >
                {/* Map Header Image with Contrast Scrim */}
                <div
                  className={`relative h-40 w-full overflow-hidden bg-gradient-to-br ${visual.accentGradient}`}
                >
                  {visual.imageUrl && (
                    <img
                      src={visual.imageUrl}
                      alt={`${tournament.map} Free Fire map`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#131A2A] via-[#131A2A]/35 to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                    <span className="text-xs font-medium text-slate-200">
                      {tournament.map} · {formatModeLabel(tournament.mode)}
                    </span>
                    <span className={`text-xs font-semibold capitalize ${statusColor}`}>
                      {tournament.status}
                    </span>
                  </div>
                </div>

                {/* Card Content */}
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <h3 className="font-display text-2xl font-bold tracking-wide text-white group-hover:text-[#FF5E1A] transition-colors line-clamp-1">
                      {tournament.title}
                    </h3>
                    <div className="text-xs text-slate-400 flex items-center gap-2">
                      <span>
                        {new Date(startMs).toLocaleString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <span aria-hidden="true">·</span>
                      {tournament.status === 'upcoming' ? (
                        <CountdownTimer
                          targetMs={startMs}
                          pastLabel="Starting Soon"
                          className="text-amber-300"
                        />
                      ) : (
                        <span className="capitalize">{tournament.status}</span>
                      )}
                    </div>
                  </div>

                  {/* Clean Financial Metrics Strip (No Nested Cards) */}
                  <div className="grid grid-cols-3 gap-3 py-3 border-y border-slate-800/80">
                    <div>
                      <div className="text-[11px] text-slate-400">Prize Pool</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-[#F59E0B] mt-0.5">
                        {formatInr(tournament.prizePool)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Per Kill</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-white mt-0.5">
                        {formatInr(tournament.perKillPrize)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-slate-400">Entry Fee</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-white mt-0.5">
                        {tournament.entryFee === 0 ? 'Free' : formatInr(tournament.entryFee)}
                      </div>
                    </div>
                  </div>

                  {/* Slot Progress */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono tabular-nums text-slate-300">
                        {tournament.filledSlots} / {tournament.maxSlots} Slots Filled
                      </span>
                      <span className="text-slate-400">
                        {slots.isFull ? 'Full' : `${slots.remaining} left`}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          slots.isFull ? 'bg-rose-500' : 'bg-[#FF5E1A]'
                        }`}
                        style={{ width: `${slots.percentage}%` }}
                      />
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
