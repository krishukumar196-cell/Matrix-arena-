import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Users,
  Wallet,
} from 'lucide-react';
import { db, extractFriendlyError, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  MAP_VISUALS,
  calculateTotalEntryFee,
  formatInr,
  formatMapLabel,
  formatModeLabel,
  getRequiredSquadSize,
  getSlotAvailability,
  getTournamentPosterUrl,
  isCsOrLoneWolfMode,
  parseTournamentRuleMeta,
} from '../lib/scoring';
import {
  buildDeterministicId,
  sanitizeAdminNote,
  validateSquadMembers,
} from '../lib/validation';
import { submitRegistrationTransaction } from '../lib/tournamentService';
import { formatPoints } from '../lib/wallet';
import { useAuth } from '../hooks/useAuth';
import { usePlayerConfig } from '../hooks/usePlayerConfig';
import { useWalletBalance } from '../hooks/useWallet';
import { CountdownTimer } from '../components/CountdownTimer';
import type { Registration, SquadMember, Tournament } from '../types/models';

export function TournamentDetailPage() {
  const { tournamentId } = useParams<{ tournamentId: string }>();
  const { user, profile, profileComplete } = useAuth();
  const { getMapPosterUrl, loading: configLoading } = usePlayerConfig();
  const { balance: walletBalance, loading: walletLoading } = useWalletBalance();

  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);
  const [approvedRegs, setApprovedRegs] = useState<Registration[]>([]);
  const [refreshingSlots, setRefreshingSlots] = useState(false);
  const [myRegistration, setMyRegistration] = useState<Registration | null>(null);

  // Booking form state
  const [teamName, setTeamName] = useState('');
  const [members, setMembers] = useState<SquadMember[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  // Subscribe to tournament doc
  useEffect(() => {
    if (!db || !tournamentId) {
      setLoading(false);
      return;
    }

    const ref = doc(db, 'tournaments', tournamentId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setTournament(null);
        } else {
          const data = snap.data();
          setTournament({
            id: snap.id,
            title: String(data.title ?? ''),
            mode: data.mode,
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
            status: data.status,
            rules: String(data.rules ?? ''),
            upiId: String(data.upiId ?? ''),
            upiQrDataUrl: String(data.upiQrDataUrl ?? ''),
            posterDataUrl: typeof data.posterDataUrl === 'string' ? data.posterDataUrl : '',
            createdAt: data.createdAt ?? null,
          });
        }
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.GET, `tournaments/${tournamentId}`);
      },
    );
    return unsub;
  }, [tournamentId]);

  // Load approved slots once (bounded limit 50) & refresh when user joins or taps Refresh
  const loadApprovedRegs = useCallback(
    async (manual = false) => {
      if (!db || !tournamentId) return;
      if (manual) setRefreshingSlots(true);
      try {
        const snap = await getDocs(
          query(
            collection(db, 'registrations'),
            where('tournamentId', '==', tournamentId),
            where('paymentStatus', '==', 'approved'),
            limit(50),
          ),
        );
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Registration, 'id'>) }))
          .sort((a, b) => (a.slotNumber ?? 999) - (b.slotNumber ?? 999));
        setApprovedRegs(list);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'registrations');
      } finally {
        if (manual) setRefreshingSlots(false);
      }
    },
    [tournamentId],
  );

  useEffect(() => {
    void loadApprovedRegs(false);
  }, [loadApprovedRegs, myRegistration?.id, submitSuccess]);

  // Subscribe to current user's registration if signed in
  useEffect(() => {
    if (!db || !tournamentId || !user) {
      setMyRegistration(null);
      return;
    }
    const regId = buildDeterministicId(tournamentId, user.uid);
    const ref = doc(db, 'registrations', regId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const raw = snap.data() as Omit<Registration, 'id'>;
          setMyRegistration({
            id: snap.id,
            ...raw,
            adminNote: sanitizeAdminNote(raw.adminNote),
          });
        } else {
          setMyRegistration(null);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `registrations/${regId}`);
      },
    );
    return unsub;
  }, [tournamentId, user]);

  // Initialize dynamic teammate inputs based on tournament mode
  useEffect(() => {
    if (!tournament) return;
    const count = getRequiredSquadSize(tournament.mode);
    setMembers((prev) => {
      const next: SquadMember[] = [];
      for (let i = 0; i < count; i += 1) {
        if (i === 0 && profile && (!prev[0] || (!prev[0].ign && !prev[0].uid))) {
          next.push({ ign: profile.ffIgn || '', uid: profile.ffUid || '' });
        } else if (prev[i]) {
          next.push(prev[i]);
        } else {
          next.push({ ign: '', uid: '' });
        }
      }
      return next;
    });
    if (count === 1 && profile?.ffIgn && !teamName) {
      setTeamName(profile.ffIgn);
    }
  }, [tournament?.mode, profile?.ffIgn, profile?.ffUid]);

  const sortedPlacements = useMemo(() => {
    if (!tournament) return [];
    return Object.entries(tournament.scoringRules.placement || {}).sort(
      (a, b) => Number(a[0]) - Number(b[0]),
    );
  }, [tournament]);

  const sortedPrizes = useMemo(() => {
    if (!tournament) return [];
    return Object.entries(tournament.prizeBreakdown || {}).sort(
      (a, b) => parseInt(a[0], 10) - parseInt(b[0], 10),
    );
  }, [tournament]);

  const handleMemberChange = (index: number, field: keyof SquadMember, value: string) => {
    setMembers((prev) =>
      prev.map((m, idx) =>
        idx === index
          ? { ...m, [field]: field === 'uid' ? value.replace(/\D/g, '').slice(0, 12) : value }
          : m,
      ),
    );
  };

  const handleBookSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tournament || !user) return;
    setSubmitError(null);

    if (teamName.trim().length < 2) {
      setSubmitError('Team / Player name must be at least 2 characters.');
      return;
    }

    const squadErr = validateSquadMembers(tournament.mode, members);
    if (squadErr) {
      setSubmitError(squadErr);
      return;
    }

    const totalEntryPoints = calculateTotalEntryFee(tournament.entryFee, tournament.mode);
    if (totalEntryPoints > 0 && !walletLoading && walletBalance < totalEntryPoints) {
      setSubmitError(
        `Insufficient wallet balance (${formatPoints(walletBalance)} Pts). You need ${formatPoints(totalEntryPoints)} Pts to join.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      await submitRegistrationTransaction({
        tournamentId: tournament.id,
        userId: user.uid,
        teamName,
        squadMembers: members,
      });
      setSubmitSuccess(true);
    } catch (err) {
      setSubmitError(extractFriendlyError(err, 'Failed to book slot.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || configLoading) {
    return (
      <div className="py-20 flex justify-center">
        <Loader2 className="w-7 h-7 text-accent animate-spin" aria-label="Loading tournament" />
      </div>
    );
  }

  if (!tournament) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <h1 className="font-display text-3xl font-bold text-white">Tournament Not Found</h1>
        <p className="text-sm text-slate-400">
          This tournament may have been removed or the link is incorrect.
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent text-on-accent text-sm font-bold"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Lobby
        </Link>
      </div>
    );
  }

  const mapLabel = formatMapLabel(tournament.map, tournament.rules);
  const modeLabel = formatModeLabel(tournament.mode, tournament.rules);
  const ruleMeta = parseTournamentRuleMeta(tournament.rules);
  const posterUrl = getTournamentPosterUrl(tournament);
  const visual = MAP_VISUALS[mapLabel] ?? MAP_VISUALS[tournament.map] ?? MAP_VISUALS.Bermuda;
  const fallbackMapPoster =
    getMapPosterUrl(mapLabel) ?? getMapPosterUrl(tournament.map) ?? visual.imageUrl;
  const slots = getSlotAvailability(tournament.filledSlots, tournament.maxSlots);
  const startMs = tournament.startTime?.toMillis?.() ?? Date.now();
  const revealMs = tournament.revealAt?.toMillis?.() ?? startMs - 15 * 60 * 1000;
  const squadSize = getRequiredSquadSize(tournament.mode);
  const canBook = tournament.status === 'upcoming' && !slots.isFull;
  const isArenaDuel = isCsOrLoneWolfMode(tournament.mode, tournament.rules);
  const entryPoints = Math.max(0, Math.floor(tournament.entryFee));
  const totalEntryPoints = calculateTotalEntryFee(entryPoints, tournament.mode);
  const hasInsufficientBalance =
    totalEntryPoints > 0 && !walletLoading && walletBalance < totalEntryPoints;

  return (
    <div className="space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-2 min-h-[44px] px-3 -ml-3 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-[#10131A] transition-colors"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Back to Lobby
      </Link>

      {/* Banner Header */}
      <section className="relative overflow-hidden rounded-2xl border border-[#222938] bg-[#10131A]">
        {posterUrl ? (
          <div className="relative aspect-video w-full max-h-[420px] overflow-hidden bg-[#0C0E13] border-b border-[#242A37]">
            <img
              src={posterUrl}
              alt={`${tournament.title} poster`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#11141B]/80 via-transparent to-transparent" />
          </div>
        ) : (
          <>
            {fallbackMapPoster && (
              <img
                src={fallbackMapPoster}
                alt={`${mapLabel} map`}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-top opacity-60"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#11141B] via-[#11141B]/85 to-[#07080A]/40" />
          </>
        )}

        <div className="relative z-10 p-5 sm:p-8 space-y-5">
          <div className="text-xs font-mono font-semibold text-slate-300 flex flex-wrap items-center gap-2">
            <span>{mapLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{modeLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="uppercase text-accent">{tournament.status}</span>
          </div>

          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-wide text-white leading-none">
            {tournament.title}
          </h1>

          <div
            className={`grid grid-cols-2 ${isArenaDuel ? 'sm:grid-cols-3' : 'sm:grid-cols-4'} gap-4 pt-4 border-t border-[#222938]`}
          >
            {isArenaDuel ? (
              <>
                <div>
                  <div className="text-xs text-slate-400">Entry Fee / Player</div>
                  <div className="font-mono tabular-nums text-xl font-bold text-white">
                    {entryPoints === 0 ? 'Free' : `${formatPoints(entryPoints)} Pts`}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Winning Team Prize</div>
                  <div className="font-mono tabular-nums text-xl font-bold text-accent">
                    {formatPoints(tournament.prizePool)} Pts
                  </div>
                </div>
              </>
            ) : (
              <>
                <div>
                  <div className="text-xs text-slate-400">Prize Pool</div>
                  <div className="font-mono tabular-nums text-xl font-bold text-accent">
                    {formatInr(tournament.prizePool)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Per Kill Reward</div>
                  <div className="font-mono tabular-nums text-xl font-bold text-white">
                    {formatInr(tournament.perKillPrize)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Entry / Player</div>
                  <div className="font-mono tabular-nums text-xl font-bold text-white">
                    {entryPoints === 0 ? 'Free' : `${formatPoints(entryPoints)} Pts`}
                  </div>
                </div>
              </>
            )}
            <div className={isArenaDuel ? 'col-span-2 sm:col-span-1' : ''}>
              <div className="text-xs text-slate-400">Match Countdown</div>
              <div className="text-xl font-bold text-white">
                <CountdownTimer targetMs={startMs} pastLabel="Live / Started" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main 2-Column Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Rules, Prize Breakdown, Scoring, Approved Slots */}
        <div className="lg:col-span-7 space-y-6">
          {/* Prize Breakdown & Scoring (BR shows full breakdown + kill/placement points; CS & Lone Wolf show Winning Team Prize only) */}
          {isArenaDuel ? (
            <section className="bg-[#10131A] border border-[#222938] rounded-2xl p-5 space-y-3">
              <h2 className="font-display text-xl font-bold tracking-wide text-white">
                Match Prize
              </h2>
              <div className="divide-y divide-[#1D222F] text-sm">
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-300">Winning Team Prize</span>
                  <span className="font-mono tabular-nums font-semibold text-accent">
                    {formatPoints(tournament.prizePool)} Pts
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-300">Entry Fee / Player</span>
                  <span className="font-mono tabular-nums font-semibold text-white">
                    {entryPoints === 0 ? 'Free' : `${formatPoints(entryPoints)} Pts`}
                  </span>
                </div>
              </div>
              <p className="text-xs text-slate-400">
                The winning side takes the full Winning Team Prize in Wallet Points. Runner-up
                placements and per-kill bonuses do not apply in {modeLabel}.
              </p>
            </section>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <section className="bg-[#10131A] border border-[#222938] rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-xl font-bold tracking-wide text-white">
                  Prize Breakdown
                </h2>
                <div className="divide-y divide-[#1D222F] text-sm">
                  {sortedPrizes.map(([rank, amount]) => (
                    <div key={rank} className="py-2.5 flex items-center justify-between">
                      <span className="text-slate-300">{rank} Place</span>
                      <span className="font-mono tabular-nums font-semibold text-accent">
                        {formatInr(amount)}
                      </span>
                    </div>
                  ))}
                  <div className="py-2.5 flex items-center justify-between">
                    <span className="text-slate-300">Per Kill Bonus</span>
                    <span className="font-mono tabular-nums font-semibold text-white">
                      {formatInr(tournament.perKillPrize)}
                    </span>
                  </div>
                </div>
              </section>

              <section className="bg-[#10131A] border border-[#222938] rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-xl font-bold tracking-wide text-white">
                  Scoring Table
                </h2>
                <div className="divide-y divide-[#1D222F] text-sm">
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-slate-300">Each Elimination</span>
                    <span className="font-mono tabular-nums font-semibold text-white">
                      +{tournament.scoringRules.kill} pt
                    </span>
                  </div>
                  {sortedPlacements.map(([rank, pts]) => (
                    <div key={rank} className="py-2 flex items-center justify-between">
                      <span className="text-slate-300">Rank #{rank}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-100">
                        +{pts} pts
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* Match Schedule & Rules */}
          <section className="bg-[#10131A] border border-[#222938] rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-xl font-bold tracking-wide text-white">
              Schedule &amp; Rules
            </h2>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-300 pb-3 border-b border-[#1D222F]">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                Start:{' '}
                <strong className="font-mono">
                  {new Date(startMs).toLocaleString('en-IN')}
                </strong>
              </span>
              <span>
                Room Reveal:{' '}
                <strong className="font-mono text-accent-bright">
                  {new Date(revealMs).toLocaleString('en-IN')}
                </strong>
              </span>
            </div>
            <div className="text-sm text-slate-300 whitespace-pre-line leading-relaxed">
              {ruleMeta.cleanRules ||
                'Standard Free Fire competitive rules apply. No emulators, teaming, or third-party scripts.'}
            </div>
          </section>

          {/* Approved Slots Roster */}
          <section className="bg-[#10131A] border border-[#222938] rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-xl font-bold tracking-wide text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-accent" aria-hidden="true" />
                Approved Slots ({tournament.filledSlots}/{tournament.maxSlots})
              </h2>
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {slots.remaining} open
                </span>
                <button
                  type="button"
                  onClick={() => void loadApprovedRegs(true)}
                  disabled={refreshingSlots}
                  aria-label="Refresh approved slots"
                  className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[#0C0E13] hover:bg-[#171C26] border border-[#222938] text-[11px] font-semibold text-slate-300 transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 text-accent ${refreshingSlots ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {approvedRegs.length === 0 ? (
              <p className="text-sm text-slate-400 py-4 text-center">
                No approved squads yet. Be the first to claim Slot #1.
              </p>
            ) : (
              <div className="divide-y divide-[#1D222F]">
                {approvedRegs.map((reg) => (
                  <div
                    key={reg.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono tabular-nums text-xs font-semibold text-accent w-14 shrink-0">
                        Slot #{reg.slotNumber ?? '—'}
                      </span>
                      <span className="text-sm font-semibold text-white">{reg.teamName}</span>
                    </div>
                    <div className="text-xs text-slate-400 sm:text-right">
                      {reg.squadMembers.map((m) => m.ign).join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Wallet Points Slot Booking */}
        <aside className="lg:col-span-5 bg-[#10131A] border border-[#222938] rounded-2xl p-6 space-y-5 lg:sticky lg:top-20">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold tracking-wide text-white">
              Book Your Slot
            </h2>
            <p className="text-xs text-slate-400">
              {modeLabel} requires {squadSize} player
              {squadSize > 1 ? 's' : ''}.{' '}
              {totalEntryPoints > 0
                ? squadSize > 1
                  ? `Entry is ${formatPoints(entryPoints)} Pts per player (${formatPoints(totalEntryPoints)} Pts total from your Wallet).`
                  : 'Entry fee is deducted directly from your Wallet Points.'
                : 'Free tournament entry — reserve your slot directly.'}
            </p>
          </div>

          {!user ? (
            <div className="space-y-4 pt-2">
              <p className="text-sm text-slate-300">
                Sign in with your Free Fire profile to reserve a slot using Wallet Points.
              </p>
              <Link
                to="/auth"
                state={{ from: `/tournaments/${tournament.id}` }}
                className="w-full min-h-[48px] rounded-xl bg-accent hover:brightness-110 text-on-accent text-sm font-bold flex items-center justify-center transition-colors"
              >
                Sign In to Register
              </Link>
            </div>
          ) : myRegistration || submitSuccess ? (
            <div className="space-y-4 pt-1">
              <div
                className={`rounded-xl border p-4 space-y-2 ${
                  myRegistration?.paymentStatus === 'rejected'
                    ? 'bg-rose-950/40 border-rose-800/70'
                    : 'bg-emerald-950/40 border-emerald-800/70'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  {myRegistration?.paymentStatus === 'rejected' ? (
                    <>
                      <ShieldAlert className="w-4 h-4 text-rose-400" aria-hidden="true" />
                      Registration Rejected
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                      Confirmed · Slot #{myRegistration?.slotNumber ?? '—'}
                    </>
                  )}
                </div>
                <p className="text-xs text-slate-300">
                  Team: <strong>{myRegistration?.teamName || teamName}</strong> · Entry:{' '}
                  <span className="font-mono">
                    {totalEntryPoints === 0
                      ? 'Free'
                      : squadSize > 1
                        ? `${formatPoints(totalEntryPoints)} Pts (${formatPoints(entryPoints)} × ${squadSize})`
                        : `${formatPoints(totalEntryPoints)} Pts`}
                  </span>
                </p>
                {sanitizeAdminNote(myRegistration?.adminNote) && (
                  <p className="text-xs text-slate-300 pt-1 border-t border-[#242A37]/60">
                    {sanitizeAdminNote(myRegistration?.adminNote)}
                  </p>
                )}
              </div>
              <Link
                to="/matches"
                className="w-full min-h-[46px] rounded-xl bg-accent hover:brightness-110 text-on-accent text-sm font-bold flex items-center justify-center transition-colors"
              >
                Go to My Matches &amp; Room Credentials
              </Link>
            </div>
          ) : !profileComplete ? (
            <div className="space-y-4 pt-2">
              <p className="text-sm text-amber-200">
                Complete your Free Fire IGN, 8–12 digit UID, phone, and payout UPI ID in your
                profile before registering.
              </p>
              <Link
                to="/profile"
                className="w-full min-h-[46px] rounded-xl bg-accent hover:brightness-110 text-on-accent text-sm font-bold flex items-center justify-center transition-colors"
              >
                Complete Profile
              </Link>
            </div>
          ) : !canBook ? (
            <div className="rounded-xl bg-[#0C0E13] border border-[#242A37] p-4 text-sm text-slate-300">
              {slots.isFull
                ? 'All slots for this tournament are filled.'
                : `Registration is closed (status: ${tournament.status}).`}
            </div>
          ) : (
            <form onSubmit={handleBookSlot} noValidate className="space-y-5">
              {/* Wallet Entry Summary */}
              <div className="rounded-xl bg-[#0C0E13] border border-[#242A37] p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Entry Fee (Per Player)</span>
                  <span className="font-mono tabular-nums text-sm font-semibold text-white">
                    {entryPoints === 0 ? 'Free' : `${formatPoints(entryPoints)} Pts`}
                  </span>
                </div>

                {squadSize > 1 && totalEntryPoints > 0 && (
                  <>
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>Squad Size</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-200">
                        {squadSize} Players
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs pt-2 border-t border-[#242A37]">
                      <span className="text-slate-300 font-medium">
                        Total Entry ({formatPoints(entryPoints)} × {squadSize})
                      </span>
                      <span className="font-mono tabular-nums text-base font-bold text-accent">
                        {formatPoints(totalEntryPoints)} Pts
                      </span>
                    </div>
                  </>
                )}

                {totalEntryPoints > 0 && (
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-[#242A37]">
                    <span className="text-slate-400 flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                      Your Wallet Balance
                    </span>
                    <span
                      className={`font-mono tabular-nums font-bold ${
                        hasInsufficientBalance ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {walletLoading ? '...' : `${formatPoints(walletBalance)} Pts`}
                    </span>
                  </div>
                )}

                {hasInsufficientBalance && (
                  <div className="rounded-lg bg-rose-950/40 border border-rose-800/70 p-3 space-y-2.5">
                    <p className="text-xs text-rose-200 leading-relaxed">
                      Insufficient wallet points. Add at least{' '}
                      <strong>{formatPoints(totalEntryPoints - walletBalance)} Pts</strong> in your
                      Wallet to join this {squadSize > 1 ? 'squad match' : 'match'}.
                    </p>
                    <Link
                      to="/wallet"
                      className="w-full min-h-[38px] rounded-lg bg-accent hover:brightness-110 text-on-accent text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
                    >
                      <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                      Add Points in Wallet
                    </Link>
                  </div>
                )}
              </div>

              {/* Team & Squad Roster */}
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label htmlFor="reg-team" className="block text-sm font-medium text-slate-200">
                    {squadSize === 1 ? 'Player Display Name' : 'Team / Squad Name'}
                  </label>
                  <input
                    id="reg-team"
                    type="text"
                    required
                    maxLength={48}
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    placeholder={squadSize === 1 ? 'Your IGN' : 'e.g. Inferno Esports'}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0C0E13] border border-[#2E3646] focus:border-accent focus:outline-none text-sm text-white"
                  />
                </div>

                {members.map((member, idx) => (
                  <div key={idx} className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label
                        htmlFor={`member-ign-${idx}`}
                        className="block text-xs text-slate-400"
                      >
                        {squadSize === 1 ? 'Player IGN' : `Player ${idx + 1} IGN`}
                      </label>
                      <input
                        id={`member-ign-${idx}`}
                        type="text"
                        required
                        maxLength={32}
                        value={member.ign}
                        onChange={(e) => handleMemberChange(idx, 'ign', e.target.value)}
                        placeholder="IGN"
                        className="w-full h-10 px-3 rounded-lg bg-[#0C0E13] border border-[#2E3646] focus:border-accent focus:outline-none text-xs text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor={`member-uid-${idx}`}
                        className="block text-xs text-slate-400"
                      >
                        {squadSize === 1 ? 'FF UID (8–12)' : `Player ${idx + 1} UID`}
                      </label>
                      <input
                        id={`member-uid-${idx}`}
                        type="text"
                        inputMode="numeric"
                        required
                        maxLength={12}
                        value={member.uid}
                        onChange={(e) => handleMemberChange(idx, 'uid', e.target.value)}
                        placeholder="1948273645"
                        className="w-full h-10 px-3 rounded-lg bg-[#0C0E13] border border-[#2E3646] focus:border-accent focus:outline-none text-xs font-mono tabular-nums text-white"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-950/50 border border-rose-800/70 px-4 py-3 text-xs text-rose-200"
                >
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || hasInsufficientBalance}
                className="w-full min-h-[48px] rounded-xl bg-accent hover:brightness-110 text-on-accent text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {totalEntryPoints === 0
                  ? 'Join Free Match'
                  : `Join Match (${formatPoints(totalEntryPoints)} Pts)`}
              </button>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}
