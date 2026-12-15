import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import {
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Swords,
  Trophy,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { db, extractFriendlyError, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  MAP_VISUALS,
  calculateTotalEntryFee,
  formatInr,
  formatModeLabel,
} from '../lib/scoring';
import { submitMatchResultTransaction } from '../lib/tournamentService';
import { formatPoints } from '../lib/wallet';
import type { CompressedImageResult } from '../lib/imageCompress';
import { useAuth } from '../hooks/useAuth';
import { CountdownTimer } from '../components/CountdownTimer';
import { ImageUploader } from '../components/ImageUploader';
import type {
  MatchResult,
  Registration,
  Tournament,
  TournamentRoom,
} from '../types/models';

type MatchFilterTab = 'all' | 'active' | 'completed';

function getTournamentTiming(tournament?: Tournament) {
  const now = Date.now();
  const startMs = tournament?.startTime?.toMillis?.() ?? now;
  const revealMs = tournament?.revealAt?.toMillis?.() ?? startMs - 15 * 60 * 1000;
  return { startMs, revealMs };
}

function RoomCredentialsBox({
  tournament,
  registration,
}: {
  tournament: Tournament;
  registration: Registration;
}) {
  const { startMs, revealMs } = getTournamentTiming(tournament);
  const [revealUnlocked, setRevealUnlocked] = useState(() => Date.now() >= revealMs);
  const [room, setRoom] = useState<TournamentRoom | null>(null);
  const [checkingRoom, setCheckingRoom] = useState(false);
  const [roomPendingPublish, setRoomPendingPublish] = useState(false);
  const [copiedField, setCopiedField] = useState<'id' | 'pass' | null>(null);

  useEffect(() => {
    setRevealUnlocked(Date.now() >= revealMs);
    setRoom(null);
    setRoomPendingPublish(false);
  }, [tournament.id, revealMs]);

  const fetchRoomCredentials = useCallback(async () => {
    if (!db || registration.paymentStatus !== 'approved' || !revealUnlocked) return;
    setCheckingRoom(true);
    try {
      const snap = await getDoc(doc(db, 'tournament_rooms', tournament.id));
      if (snap.exists()) {
        const data = snap.data();
        const isPublished = Boolean(data.isPublished);
        setRoom({
          id: snap.id,
          roomId: String(data.roomId ?? ''),
          roomPassword: String(data.roomPassword ?? ''),
          isPublished,
          revealAt: data.revealAt,
          updatedAt: data.updatedAt ?? null,
        });
        setRoomPendingPublish(!isPublished);
      } else {
        setRoom(null);
        setRoomPendingPublish(true);
      }
    } catch {
      // Expected if admin has not published credentials yet or server clock slightly trails revealAt
      setRoom(null);
      setRoomPendingPublish(true);
    } finally {
      setCheckingRoom(false);
    }
  }, [tournament.id, registration.paymentStatus, revealUnlocked]);

  useEffect(() => {
    if (revealUnlocked && registration.paymentStatus === 'approved') {
      void fetchRoomCredentials();
    }
  }, [revealUnlocked, registration.paymentStatus, fetchRoomCredentials]);

  const copyValue = async (val: string, field: 'id' | 'pass') => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard restriction
    }
  };

  if (registration.paymentStatus === 'rejected') {
    return (
      <div className="rounded-2xl bg-rose-950/35 border border-rose-800/70 p-4 text-xs text-rose-200 space-y-1">
        <div className="font-semibold text-rose-100">Registration Rejected</div>
        <p>{registration.adminNote || 'This booking was rejected by the organizer.'}</p>
      </div>
    );
  }

  if (registration.paymentStatus !== 'approved') {
    return (
      <div className="rounded-2xl bg-amber-950/30 border border-amber-800/60 p-4 text-xs text-amber-200 flex items-center gap-2.5">
        <Clock className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
        <span>Your slot is pending confirmation. Room ID &amp; Password will unlock once approved.</span>
      </div>
    );
  }

  if (!revealUnlocked) {
    return (
      <div className="rounded-2xl bg-[#100D1E] border border-[#2F285B] p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#FFB020]">
            <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Room ID &amp; Password Not Released Yet</span>
          </div>
          <CountdownTimer
            targetMs={revealMs}
            pastLabel="Unlocking..."
            className="text-base font-bold text-[#FFB020]"
            onReachZero={() => setRevealUnlocked(true)}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-2 border-t border-[#241E42]">
          <div>
            <div className="text-slate-400">Room Unlocks At</div>
            <div className="font-mono text-slate-200 mt-0.5">
              {new Date(revealMs).toLocaleString('en-IN', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Match Starts In</div>
            <div className="font-mono text-slate-200 mt-0.5">
              <CountdownTimer targetMs={startMs} pastLabel="Live / Started" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (room && room.isPublished) {
    return (
      <div className="rounded-2xl bg-emerald-950/35 border border-emerald-700/70 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
            <KeyRound className="w-4 h-4" aria-hidden="true" />
            Live Custom Room Credentials
          </div>
          <button
            type="button"
            onClick={() => void fetchRoomCredentials()}
            disabled={checkingRoom}
            className="inline-flex items-center gap-1 text-[11px] text-emerald-300/80 hover:text-emerald-200 disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${checkingRoom ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#100D1E] border border-[#2A234A] px-3.5 py-3">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-400">Room ID</div>
              <div className="font-mono tabular-nums text-base font-bold text-white truncate">
                {room.roomId}
              </div>
            </div>
            <button
              type="button"
              onClick={() => copyValue(room.roomId, 'id')}
              aria-label="Copy Room ID"
              className="min-h-[36px] px-3 rounded-lg bg-[#241D42] hover:bg-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 shrink-0"
            >
              {copiedField === 'id' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {copiedField === 'id' ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#100D1E] border border-[#2A234A] px-3.5 py-3">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-400">Password</div>
              <div className="font-mono tabular-nums text-base font-bold text-white truncate">
                {room.roomPassword}
              </div>
            </div>
            <button
              type="button"
              onClick={() => copyValue(room.roomPassword, 'pass')}
              aria-label="Copy Room Password"
              className="min-h-[36px] px-3 rounded-lg bg-[#241D42] hover:bg-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 shrink-0"
            >
              {copiedField === 'pass' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {copiedField === 'pass' ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-[#100D1E] border border-[#2F285B] p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs text-slate-300">
          <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <div className="font-semibold text-white">
              {checkingRoom
                ? 'Checking Room ID & Password...'
                : roomPendingPublish
                  ? 'Waiting for Organizer to Publish Room ID'
                  : 'Checking Room Status...'}
            </div>
            <p className="text-slate-400">
              Unlock time has arrived. Tap Check Again once the organizer posts the custom room.
            </p>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#241E42] text-xs">
        <span className="text-slate-400">
          Match Start:{' '}
          <CountdownTimer targetMs={startMs} pastLabel="Live / Started" className="text-amber-300 font-semibold" />
        </span>
        <button
          type="button"
          onClick={() => void fetchRoomCredentials()}
          disabled={checkingRoom}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#241D42] hover:bg-[#312859] text-xs font-semibold text-white disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#FFB020] ${checkingRoom ? 'animate-spin' : ''}`} aria-hidden="true" />
          Check Again
        </button>
      </div>
    </div>
  );
}

export function MyMatchesPage() {
  const { user, profile, authReady } = useAuth();
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [resultsByTourney, setResultsByTourney] = useState<Record<string, MatchResult>>({});
  const [tournamentsById, setTournamentsById] = useState<Record<string, Tournament>>({});
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState<MatchFilterTab>('all');
  const [selectedRegId, setSelectedRegId] = useState<string | null>(null);

  // Result modal state
  const [activeSubmission, setActiveSubmission] = useState<{
    tournament: Tournament;
    registration: Registration;
  } | null>(null);
  const [rankPosition, setRankPosition] = useState('1');
  const [kills, setKills] = useState('0');
  const [resultProof, setResultProof] = useState<CompressedImageResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady) return;
    if (!db || !user) {
      setLoading(false);
      return;
    }

    const regQuery = query(
      collection(db, 'registrations'),
      where('userId', '==', user.uid),
      limit(100),
    );
    const unsubRegs = onSnapshot(
      regQuery,
      async (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Registration, 'id'>) }))
          .sort(
            (a, b) =>
              (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
          );
        setRegistrations(list);

        // Fetch unique tournament documents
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
              // Ignore missing tournament
            }
          }),
        );
        setTournamentsById(map);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'registrations');
      },
    );

    const resQuery = query(
      collection(db, 'match_results'),
      where('userId', '==', user.uid),
      limit(100),
    );
    const unsubResults = onSnapshot(
      resQuery,
      (snap) => {
        const map: Record<string, MatchResult> = {};
        snap.docs.forEach((d) => {
          const data = { id: d.id, ...(d.data() as Omit<MatchResult, 'id'>) };
          map[data.tournamentId] = data;
        });
        setResultsByTourney(map);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'match_results');
      },
    );

    return () => {
      unsubRegs();
      unsubResults();
    };
  }, [authReady, user]);

  const counts = useMemo(() => {
    let active = 0;
    let completed = 0;
    registrations.forEach((reg) => {
      const tourney = tournamentsById[reg.tournamentId];
      if (tourney?.status === 'completed' || tourney?.status === 'cancelled') {
        completed += 1;
      } else {
        active += 1;
      }
    });
    return { all: registrations.length, active, completed };
  }, [registrations, tournamentsById]);

  const visibleRegistrations = useMemo(() => {
    if (filterTab === 'all') return registrations;
    return registrations.filter((reg) => {
      const tourney = tournamentsById[reg.tournamentId];
      const isDone = tourney?.status === 'completed' || tourney?.status === 'cancelled';
      return filterTab === 'completed' ? isDone : !isDone;
    });
  }, [registrations, tournamentsById, filterTab]);

  const selectedRegistration = useMemo(
    () => registrations.find((r) => r.id === selectedRegId) ?? null,
    [registrations, selectedRegId],
  );
  const selectedTournament = selectedRegistration
    ? tournamentsById[selectedRegistration.tournamentId]
    : undefined;
  const selectedResult = selectedRegistration
    ? resultsByTourney[selectedRegistration.tournamentId]
    : undefined;

  const handleSubmitResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubmission || !user) return;
    setSubmitError(null);

    const parsedRank = Number(rankPosition);
    const parsedKills = Number(kills);
    if (!Number.isInteger(parsedRank) || parsedRank < 1 || parsedRank > 100) {
      setSubmitError('Rank must be a whole number between 1 and 100.');
      return;
    }
    if (!Number.isInteger(parsedKills) || parsedKills < 0 || parsedKills > 99) {
      setSubmitError('Kills must be a whole number between 0 and 99.');
      return;
    }
    if (!resultProof) {
      setSubmitError('Upload your end-of-match scoreboard screenshot.');
      return;
    }

    setSubmitting(true);
    try {
      await submitMatchResultTransaction({
        tournamentId: activeSubmission.tournament.id,
        userId: user.uid,
        teamName: activeSubmission.registration.teamName,
        ffIgn:
          profile?.ffIgn ||
          activeSubmission.registration.squadMembers[0]?.ign ||
          activeSubmission.registration.teamName,
        rankPosition: parsedRank,
        kills: parsedKills,
        compressedResultDataUrl: resultProof.dataUrl,
      });
      setActiveSubmission(null);
      setResultProof(null);
    } catch (err) {
      setSubmitError(extractFriendlyError(err, 'Failed to submit result proof.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (!user && authReady) {
    return (
      <div className="max-w-lg mx-auto py-12 text-center bg-[#16122B] border border-[#2A234A] rounded-2xl p-8 space-y-4">
        <Swords className="w-10 h-10 text-[#FF8C1A] mx-auto" aria-hidden="true" />
        <h1 className="font-display text-3xl font-bold text-white">Your Booked Matches</h1>
        <p className="text-sm text-slate-400">
          Sign in to view all your booked matches, live Room ID &amp; Password, and submit match
          results.
        </p>
        <Link
          to="/auth"
          state={{ from: '/matches' }}
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#FF8C1A] hover:brightness-110 text-white text-sm font-semibold transition-colors"
        >
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-wide text-white">
            My Matches ({registrations.length})
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Tap any booked match to view Room ID &amp; Password, countdown timer, and squad details.
          </p>
        </div>

        {registrations.length > 0 && (
          <div
            role="tablist"
            aria-label="Filter booked matches"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#16122B] border border-[#2A234A] self-start sm:self-auto"
          >
            {(
              [
                { id: 'all', label: `All (${counts.all})` },
                { id: 'active', label: `Upcoming / Live (${counts.active})` },
                { id: 'completed', label: `Past (${counts.completed})` },
              ] as { id: MatchFilterTab; label: string }[]
            ).map((tab) => {
              const active = filterTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilterTab(tab.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-gradient-to-r from-[#FF8C1A] to-[#FF6B1A] text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-7 h-7 text-[#FF8C1A] animate-spin" aria-label="Loading matches" />
        </div>
      ) : registrations.length === 0 ? (
        <div className="rounded-2xl bg-[#16122B] border border-[#2A234A] p-10 text-center space-y-4">
          <Swords className="w-10 h-10 text-slate-500 mx-auto" aria-hidden="true" />
          <h2 className="font-display text-2xl font-bold text-white">No Registered Matches Yet</h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Browse the tournament lobby to reserve your Solo, Duo, or Squad slot.
          </p>
          <Link
            to="/"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#FF8C1A] hover:brightness-110 text-white text-sm font-semibold transition-colors"
          >
            Browse Lobby
          </Link>
        </div>
      ) : visibleRegistrations.length === 0 ? (
        <div className="rounded-2xl bg-[#16122B] border border-[#2A234A] p-8 text-center space-y-3">
          <p className="text-sm text-slate-300">No matches in this filter.</p>
          <button
            type="button"
            onClick={() => setFilterTab('all')}
            className="px-4 py-2 rounded-xl bg-[#241D42] text-xs font-semibold text-white hover:bg-[#312859]"
          >
            Show All Booked Matches ({counts.all})
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleRegistrations.map((reg) => {
            const tourney = tournamentsById[reg.tournamentId];
            const myResult = resultsByTourney[reg.tournamentId];
            const { startMs, revealMs } = getTournamentTiming(tourney);
            const now = Date.now();
            const isDone = tourney?.status === 'completed' || tourney?.status === 'cancelled';
            const roomReadyByTime = now >= revealMs;
            const visual = tourney ? MAP_VISUALS[tourney.map] ?? MAP_VISUALS.Bermuda : MAP_VISUALS.Bermuda;

            const statusLabel =
              reg.paymentStatus === 'approved'
                ? `Slot #${reg.slotNumber ?? '—'}`
                : reg.paymentStatus === 'rejected'
                  ? 'Rejected'
                  : 'Pending';
            const statusColor =
              reg.paymentStatus === 'approved'
                ? 'text-emerald-400'
                : reg.paymentStatus === 'rejected'
                  ? 'text-rose-400'
                  : 'text-amber-400';

            const entryLabel =
              reg.utrNumber === 'FREE'
                ? 'Free Entry'
                : reg.utrNumber === 'WALLET'
                  ? tourney && tourney.entryFee > 0
                    ? `${formatPoints(calculateTotalEntryFee(tourney.entryFee, tourney.mode))} Pts`
                    : 'Wallet Pts'
                  : `Ref ${reg.utrNumber}`;

            return (
              <button
                key={reg.id}
                type="button"
                onClick={() => setSelectedRegId(reg.id)}
                className="group w-full text-left bg-[#16122B] hover:bg-[#1C1736] border border-[#2A234A] hover:border-[#FFB020]/70 rounded-2xl overflow-hidden transition-all flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8C1A]"
              >
                {/* Compact Header Strip */}
                <div className={`relative h-20 w-full overflow-hidden bg-gradient-to-br ${visual.accentGradient}`}>
                  {visual.imageUrl && (
                    <img
                      src={visual.imageUrl}
                      alt={tourney ? `${tourney.map} map` : 'Tournament map'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-50 group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#16122B] via-[#16122B]/55 to-transparent" />
                  <div className="absolute inset-x-4 bottom-2.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-200 truncate">
                      {tourney
                        ? `${tourney.map} · ${formatModeLabel(tourney.mode)}`
                        : reg.tournamentId}{' '}
                      · <span className="font-mono text-slate-300">{entryLabel}</span>
                    </span>
                    <span className={`text-xs font-mono font-bold shrink-0 ${statusColor}`}>
                      {statusLabel}
                    </span>
                  </div>
                </div>

                {/* Card Summary */}
                <div className="p-4 flex-1 flex flex-col justify-between gap-3 w-full">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-xl font-bold tracking-wide text-white group-hover:text-[#FFB020] transition-colors truncate">
                        {tourney ? tourney.title : 'Tournament Match'}
                      </h2>
                      <ChevronRight
                        className="w-4 h-4 text-slate-400 group-hover:text-[#FFB020] shrink-0 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="text-xs text-slate-300 truncate">
                      Team: <strong>{reg.teamName}</strong> ·{' '}
                      {reg.squadMembers.map((m) => m.ign).join(', ')}
                    </div>
                  </div>

                  {/* Match Time & Room Status Row */}
                  <div className="rounded-xl bg-[#100D1E] border border-[#241E42] px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                    {tourney ? (
                      <>
                        <div className="flex items-center gap-1.5 text-slate-300 min-w-0">
                          {isDone ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                              <span className="capitalize truncate">{tourney.status}</span>
                            </>
                          ) : roomReadyByTime ? (
                            <>
                              <KeyRound className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                              <span className="text-emerald-300 font-semibold truncate">
                                Tap for Room ID &amp; Pass
                              </span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5 text-[#FFB020] shrink-0" aria-hidden="true" />
                              <span className="truncate">Room unlocks in</span>
                            </>
                          )}
                        </div>
                        <div className="font-mono tabular-nums font-semibold text-[#FFB020] shrink-0">
                          {isDone ? (
                            myResult ? (
                              <span className="text-emerald-400 capitalize">
                                {myResult.verificationStatus}
                              </span>
                            ) : (
                              <span className="text-slate-400">Tap for Result</span>
                            )
                          ) : roomReadyByTime ? (
                            <CountdownTimer targetMs={startMs} pastLabel="Live Now" className="text-amber-300" />
                          ) : (
                            <CountdownTimer targetMs={revealMs} pastLabel="Unlocking" />
                          )}
                        </div>
                      </>
                    ) : (
                      <span className="text-slate-400">Tap to view booking details</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Tapped Match Detail & Room Credentials Sheet */}
      {selectedRegistration && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="match-detail-title"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-2xl bg-[#16122B] border border-[#2A234A] rounded-t-3xl sm:rounded-2xl max-h-[92vh] overflow-y-auto">
            {/* Sticky Modal Header */}
            <div className="sticky top-0 z-10 bg-[#16122B]/95 backdrop-blur border-b border-[#241E42] px-5 py-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedRegId(null)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                Back to Matches
              </button>
              <button
                type="button"
                aria-label="Close match details"
                onClick={() => setSelectedRegId(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-[#241D42]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              {/* Match Title & Core Badges */}
              <div className="space-y-2">
                <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                  <span>
                    {selectedTournament
                      ? `${selectedTournament.map} · ${formatModeLabel(selectedTournament.mode)}`
                      : selectedRegistration.tournamentId}
                  </span>
                  {selectedTournament && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize font-semibold text-[#FFB020]">
                        {selectedTournament.status}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-emerald-400">
                    Slot #{selectedRegistration.slotNumber ?? '—'}
                  </span>
                </div>
                <h2
                  id="match-detail-title"
                  className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white"
                >
                  {selectedTournament ? selectedTournament.title : 'Tournament Match'}
                </h2>
              </div>

              {/* Room ID & Password OR Remaining Countdown Time */}
              {selectedTournament && (
                <RoomCredentialsBox
                  tournament={selectedTournament}
                  registration={selectedRegistration}
                />
              )}

              {/* Match Schedule, Prize & Entry Summary */}
              {selectedTournament && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl bg-[#100D1E] border border-[#241E42] p-3.5">
                    <div className="text-[11px] text-slate-400 flex items-center gap-1">
                      <CalendarClock className="w-3.5 h-3.5 text-[#FFB020]" aria-hidden="true" />
                      Match Time
                    </div>
                    <div className="text-xs font-mono font-semibold text-white mt-1">
                      {new Date(getTournamentTiming(selectedTournament).startMs).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                    <div className="text-[11px] text-amber-300 mt-0.5">
                      <CountdownTimer
                        targetMs={getTournamentTiming(selectedTournament).startMs}
                        pastLabel="Started / Live"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#100D1E] border border-[#241E42] p-3.5">
                    <div className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Trophy className="w-3.5 h-3.5 text-[#FFB020]" aria-hidden="true" />
                      {selectedTournament.mode === 'CS_SQUAD' ? 'Winner Prize' : 'Prize Pool'}
                    </div>
                    <div className="text-sm font-mono font-bold text-[#FFB020] mt-1">
                      {formatInr(selectedTournament.prizePool)}
                    </div>
                    {selectedTournament.mode !== 'CS_SQUAD' && (
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Per Kill: {formatInr(selectedTournament.perKillPrize)}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl bg-[#100D1E] border border-[#241E42] p-3.5 col-span-2 sm:col-span-1">
                    <div className="text-[11px] text-slate-400">Your Entry</div>
                    <div className="text-sm font-mono font-bold text-white mt-1">
                      {selectedTournament.entryFee === 0
                        ? 'Free'
                        : `${formatPoints(calculateTotalEntryFee(selectedTournament.entryFee, selectedTournament.mode))} Pts`}
                    </div>
                    {selectedTournament.entryFee > 0 && (
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {formatPoints(selectedTournament.entryFee)} Pts / player
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Registered Team & Squad Roster */}
              <section className="rounded-2xl bg-[#100D1E] border border-[#241E42] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <Users className="w-4 h-4 text-[#FF8C1A]" aria-hidden="true" />
                    <span>Team: {selectedRegistration.teamName}</span>
                  </div>
                  <span className="text-[11px] font-mono text-emerald-400 capitalize">
                    {selectedRegistration.paymentStatus}
                  </span>
                </div>
                <div className="divide-y divide-[#1D1738] text-xs">
                  {selectedRegistration.squadMembers.map((member, idx) => (
                    <div key={`${member.uid}-${idx}`} className="py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-200 font-medium">
                        {idx + 1}. {member.ign}
                      </span>
                      <span className="font-mono text-slate-400">UID: {member.uid}</span>
                    </div>
                  ))}
                </div>
                {selectedRegistration.adminNote && (
                  <p className="text-[11px] text-slate-400 pt-2 border-t border-[#1D1738]">
                    {selectedRegistration.adminNote}
                  </p>
                )}
              </section>

              {/* Rules Preview */}
              {selectedTournament?.rules && (
                <section className="rounded-2xl bg-[#100D1E] border border-[#241E42] p-4 space-y-1.5">
                  <div className="text-xs font-semibold text-white">Match Rules</div>
                  <p className="text-xs text-slate-300 whitespace-pre-line leading-relaxed">
                    {selectedTournament.rules}
                  </p>
                </section>
              )}

              {/* Post-Match Result Submission & Full Lobby Link */}
              {selectedTournament && (
                <div className="pt-2 border-t border-[#241E42] flex flex-col gap-3">
                  {selectedRegistration.paymentStatus === 'approved' && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      {selectedResult ? (
                        <div className="text-xs text-slate-300 flex items-center gap-2">
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${
                              selectedResult.verificationStatus === 'verified'
                                ? 'text-emerald-400'
                                : selectedResult.verificationStatus === 'rejected'
                                  ? 'text-rose-400'
                                  : 'text-amber-400'
                            }`}
                            aria-hidden="true"
                          />
                          <span>
                            Result: Rank #{selectedResult.rankPosition}, {selectedResult.kills} Kills ·{' '}
                            <strong className="capitalize">{selectedResult.verificationStatus}</strong>
                            {selectedResult.verificationStatus === 'verified' &&
                              ` (${selectedResult.totalPoints} pts)`}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          Match finished? Upload your scoreboard screenshot.
                        </span>
                      )}

                      {(!selectedResult || selectedResult.verificationStatus === 'rejected') && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSubmission({
                              tournament: selectedTournament,
                              registration: selectedRegistration,
                            });
                            setRankPosition(String(selectedResult?.rankPosition ?? 1));
                            setKills(String(selectedResult?.kills ?? 0));
                            setResultProof(null);
                            setSubmitError(null);
                          }}
                          className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-[#FF8C1A] hover:brightness-110 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-all"
                        >
                          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                          {selectedResult ? 'Resubmit Result' : 'Submit Match Result'}
                        </button>
                      )}
                    </div>
                  )}

                  <Link
                    to={`/tournaments/${selectedTournament.id}`}
                    className="w-full min-h-[42px] rounded-xl bg-[#241D42] hover:bg-[#312859] border border-[#2F285B] text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>Open Full Tournament Page</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Result Submission Modal */}
      {activeSubmission && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-result-title"
          className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg bg-[#16122B] border border-[#2A234A] rounded-t-3xl sm:rounded-2xl p-6 max-h-[92vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="submit-result-title"
                  className="font-display text-2xl font-bold tracking-wide text-white"
                >
                  Submit Match Result
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {activeSubmission.tournament.title} · {activeSubmission.registration.teamName}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close result modal"
                onClick={() => setActiveSubmission(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-[#241D42]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmitResult} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="result-rank" className="block text-sm font-medium text-slate-200">
                    Claimed Rank (#)
                  </label>
                  <input
                    id="result-rank"
                    type="number"
                    min={1}
                    max={100}
                    required
                    value={rankPosition}
                    onChange={(e) => setRankPosition(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#100D1E] border border-[#2F285B] focus:border-[#FF8C1A] focus:outline-none text-sm font-mono tabular-nums text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="result-kills"
                    className="block text-sm font-medium text-slate-200"
                  >
                    Claimed Kills
                  </label>
                  <input
                    id="result-kills"
                    type="number"
                    min={0}
                    max={99}
                    required
                    value={kills}
                    onChange={(e) => setKills(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#100D1E] border border-[#2F285B] focus:border-[#FF8C1A] focus:outline-none text-sm font-mono tabular-nums text-white"
                  />
                </div>
              </div>

              <ImageUploader
                label="Match Result Screenshot"
                helperText="Upload your Free Fire post-match screen (compressed < 200 KB)."
                value={resultProof}
                onChange={setResultProof}
              />

              {submitError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-950/50 border border-rose-800/70 px-4 py-3 text-xs text-rose-200"
                >
                  {submitError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveSubmission(null)}
                  className="px-4 py-2.5 rounded-xl bg-[#100D1E] border border-[#2F285B] text-sm text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF8C1A] hover:brightness-110 text-white text-sm font-semibold disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  Submit Proof
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
