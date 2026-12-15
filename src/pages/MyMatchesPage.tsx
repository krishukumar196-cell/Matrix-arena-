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
  BookmarkCheck,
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
  formatMapLabel,
  formatModeLabel,
  getTournamentPosterUrl,
  isCsOrLoneWolfMode,
  parseTournamentRuleMeta,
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

type MatchFolderKey = 'booked' | 'upcoming' | 'complete';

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
        const docRevealMs = data.revealAt?.toMillis?.() ?? revealMs;
        const canShow = isPublished && Date.now() >= docRevealMs;
        setRoom({
          id: snap.id,
          roomId: String(data.roomId ?? ''),
          roomPassword: String(data.roomPassword ?? ''),
          isPublished: canShow,
          revealAt: data.revealAt,
          updatedAt: data.updatedAt ?? null,
        });
        setRoomPendingPublish(!canShow);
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
  }, [tournament.id, registration.paymentStatus, revealUnlocked, revealMs]);

  useEffect(() => {
    if (!db || !revealUnlocked || registration.paymentStatus !== 'approved') return;
    setCheckingRoom(true);
    const roomRef = doc(db, 'tournament_rooms', tournament.id);
    const unsub = onSnapshot(
      roomRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          const isPublished = Boolean(data.isPublished);
          const docRevealMs = data.revealAt?.toMillis?.() ?? revealMs;
          const canShow = isPublished && Date.now() >= docRevealMs;
          setRoom({
            id: snap.id,
            roomId: String(data.roomId ?? ''),
            roomPassword: String(data.roomPassword ?? ''),
            isPublished: canShow,
            revealAt: data.revealAt,
            updatedAt: data.updatedAt ?? null,
          });
          setRoomPendingPublish(!canShow);
        } else {
          setRoom(null);
          setRoomPendingPublish(true);
        }
        setCheckingRoom(false);
      },
      () => {
        setRoom(null);
        setRoomPendingPublish(true);
        setCheckingRoom(false);
      },
    );
    return unsub;
  }, [tournament.id, revealUnlocked, registration.paymentStatus, revealMs]);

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
      <div className="rounded-2xl bg-[#0C0E13] border border-[#2E3646] p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#C6FF2E]">
            <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Room ID &amp; Password Not Released Yet</span>
          </div>
          <CountdownTimer
            targetMs={revealMs}
            pastLabel="Unlocking..."
            className="text-base font-bold text-[#C6FF2E]"
            onReachZero={() => setRevealUnlocked(true)}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-2 border-t border-[#1E232E]">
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
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0C0E13] border border-[#242A37] px-3.5 py-3">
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
              className="min-h-[36px] px-3 rounded-lg bg-[#1F2532] hover:bg-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 shrink-0"
            >
              {copiedField === 'id' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {copiedField === 'id' ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0C0E13] border border-[#242A37] px-3.5 py-3">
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
              className="min-h-[36px] px-3 rounded-lg bg-[#1F2532] hover:bg-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 shrink-0"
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
    <div className="rounded-2xl bg-[#0C0E13] border border-[#2E3646] p-4 space-y-3">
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
      <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#1E232E] text-xs">
        <span className="text-slate-400">
          Match Start:{' '}
          <CountdownTimer targetMs={startMs} pastLabel="Live / Started" className="text-[#D9FF6E] font-semibold" />
        </span>
        <button
          type="button"
          onClick={() => void fetchRoomCredentials()}
          disabled={checkingRoom}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1F2532] hover:bg-[#2E384B] text-xs font-semibold text-white disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#C6FF2E] ${checkingRoom ? 'animate-spin' : ''}`} aria-hidden="true" />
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
  const [activeFolder, setActiveFolder] = useState<MatchFolderKey | null>(null);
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
    let upcoming = 0;
    let complete = 0;
    registrations.forEach((reg) => {
      const tourney = tournamentsById[reg.tournamentId];
      if (tourney?.status === 'completed' || tourney?.status === 'cancelled') {
        complete += 1;
      } else {
        upcoming += 1;
      }
    });
    return { booked: registrations.length, upcoming, complete };
  }, [registrations, tournamentsById]);

  const visibleRegistrations = useMemo(() => {
    if (!activeFolder) return [];
    if (activeFolder === 'booked') return registrations;
    return registrations.filter((reg) => {
      const tourney = tournamentsById[reg.tournamentId];
      const isDone = tourney?.status === 'completed' || tourney?.status === 'cancelled';
      return activeFolder === 'complete' ? isDone : !isDone;
    });
  }, [registrations, tournamentsById, activeFolder]);

  const folderMeta: Record<
    MatchFolderKey,
    {
      title: string;
      count: number;
      accentClass: string;
      badgeClass: string;
      icon: React.ComponentType<{ className?: string }>;
    }
  > = {
    booked: {
      title: 'Booked',
      count: counts.booked,
      accentClass: 'bg-[#C6FF2E]/12 border-[#C6FF2E]/40 text-[#C6FF2E]',
      badgeClass: 'bg-[#C6FF2E] text-[#07080A]',
      icon: BookmarkCheck,
    },
    upcoming: {
      title: 'Upcoming',
      count: counts.upcoming,
      accentClass: 'bg-emerald-500/12 border-emerald-500/35 text-emerald-400',
      badgeClass: 'bg-emerald-400 text-[#07080A]',
      icon: CalendarClock,
    },
    complete: {
      title: 'Complete',
      count: counts.complete,
      accentClass: 'bg-amber-500/12 border-amber-500/35 text-amber-300',
      badgeClass: 'bg-[#2B3344] text-slate-100',
      icon: CheckCircle2,
    },
  };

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
      <div className="max-w-lg mx-auto py-12 text-center bg-[#11141B] border border-[#242A37] rounded-2xl p-8 space-y-4">
        <Swords className="w-10 h-10 text-[#C6FF2E] mx-auto" aria-hidden="true" />
        <h1 className="font-display text-3xl font-bold text-white">Your Booked Matches</h1>
        <p className="text-sm text-slate-400">
          Sign in to view all your booked matches, live Room ID &amp; Password, and submit match
          results.
        </p>
        <Link
          to="/auth"
          state={{ from: '/matches' }}
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#C6FF2E] hover:brightness-110 text-[#07080A] text-sm font-bold transition-colors"
        >
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header: Folder Root OR Opened Folder */}
      {activeFolder ? (
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setActiveFolder(null)}
            aria-label="Back to My Matches folders"
            className="w-10 h-10 rounded-xl bg-[#11141B] hover:bg-[#181C25] border border-[#242A37] flex items-center justify-center text-slate-200 shrink-0 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="font-display text-2xl md:text-3xl font-bold tracking-wide text-white truncate">
              {folderMeta[activeFolder].title}
            </h1>
            <span
              className={`px-2 py-0.5 rounded-md font-mono text-xs font-bold ${folderMeta[activeFolder].badgeClass}`}
            >
              {folderMeta[activeFolder].count}
            </span>
          </div>
        </div>
      ) : (
        <h1 className="font-display text-2xl md:text-3xl font-bold tracking-wide text-white">
          My Matches
        </h1>
      )}

      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-7 h-7 text-[#C6FF2E] animate-spin" aria-label="Loading matches" />
        </div>
      ) : !activeFolder ? (
        /* 3 Organized Folders: Booked, Upcoming, Complete */
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(['booked', 'upcoming', 'complete'] as MatchFolderKey[]).map((folderKey) => {
            const meta = folderMeta[folderKey];
            const FolderIcon = meta.icon;
            return (
              <button
                key={folderKey}
                type="button"
                onClick={() => setActiveFolder(folderKey)}
                className="group relative text-left bg-[#11141B] hover:bg-[#181C25] border border-[#242A37] hover:border-[#C6FF2E]/70 rounded-2xl p-4 sm:p-5 transition-all flex sm:flex-col items-center sm:items-start justify-between gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6FF2E]"
              >
                <div className="flex sm:w-full items-center sm:justify-between gap-3.5 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${meta.accentClass}`}
                  >
                    <FolderIcon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="sm:hidden font-display text-xl font-bold tracking-wide text-white group-hover:text-[#C6FF2E] transition-colors truncate">
                    {meta.title}
                  </div>
                  <span
                    className={`hidden sm:inline-flex min-w-[28px] h-7 px-2.5 rounded-lg font-mono text-xs font-bold items-center justify-center ${meta.badgeClass}`}
                  >
                    {meta.count}
                  </span>
                </div>

                <div className="hidden sm:flex w-full items-center justify-between gap-2 pt-2">
                  <span className="font-display text-2xl font-bold tracking-wide text-white group-hover:text-[#C6FF2E] transition-colors truncate">
                    {meta.title}
                  </span>
                  <ChevronRight
                    className="w-5 h-5 text-slate-400 group-hover:text-[#C6FF2E] shrink-0 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>

                <div className="flex sm:hidden items-center gap-2 shrink-0">
                  <span
                    className={`min-w-[28px] h-7 px-2 rounded-lg font-mono text-xs font-bold inline-flex items-center justify-center ${meta.badgeClass}`}
                  >
                    {meta.count}
                  </span>
                  <ChevronRight
                    className="w-4 h-4 text-slate-400 group-hover:text-[#C6FF2E] transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>
              </button>
            );
          })}
        </div>
      ) : visibleRegistrations.length === 0 ? (
        <div className="rounded-2xl bg-[#11141B] border border-[#242A37] p-8 text-center space-y-3">
          <Swords className="w-9 h-9 text-slate-500 mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-400">
            No {folderMeta[activeFolder].title.toLowerCase()} matches
          </p>
          <Link
            to="/"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#C6FF2E] hover:brightness-110 text-[#07080A] text-xs font-bold transition-colors"
          >
            Browse Matches
          </Link>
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
            const mapLabel = tourney ? formatMapLabel(tourney.map, tourney.rules) : '';
            const modeLabel = tourney ? formatModeLabel(tourney.mode, tourney.rules) : '';
            const posterUrl = tourney ? getTournamentPosterUrl(tourney) : null;
            const visual = tourney
              ? MAP_VISUALS[mapLabel] ?? MAP_VISUALS[tourney.map] ?? MAP_VISUALS.Bermuda
              : MAP_VISUALS.Bermuda;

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
                className="group w-full text-left bg-[#11141B] hover:bg-[#181C25] border border-[#242A37] hover:border-[#C6FF2E]/70 rounded-2xl overflow-hidden transition-all flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6FF2E]"
              >
                {/* Compact Header Strip */}
                <div
                  className={`relative w-full overflow-hidden ${
                    posterUrl
                      ? 'aspect-video bg-[#0C0E13]'
                      : `h-28 bg-gradient-to-br ${visual.accentGradient}`
                  }`}
                >
                  {(posterUrl || visual.imageUrl) && (
                    <img
                      src={posterUrl || visual.imageUrl || ''}
                      alt={tourney ? `${tourney.title} banner` : 'Tournament banner'}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover object-top ${
                        posterUrl ? 'opacity-95' : 'opacity-75'
                      } group-hover:scale-[1.03] transition-transform duration-300`}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#11141B] via-[#11141B]/45 to-transparent" />
                  <div className="absolute inset-x-4 bottom-2.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-100 truncate drop-shadow">
                      {tourney ? `${mapLabel} · ${modeLabel}` : reg.tournamentId} ·{' '}
                      <span className="font-mono text-slate-200">{entryLabel}</span>
                    </span>
                    <span className={`text-xs font-mono font-bold shrink-0 drop-shadow ${statusColor}`}>
                      {statusLabel}
                    </span>
                  </div>
                </div>

                {/* Card Summary */}
                <div className="p-4 flex-1 flex flex-col justify-between gap-3 w-full">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-xl font-bold tracking-wide text-white group-hover:text-[#C6FF2E] transition-colors truncate">
                        {tourney ? tourney.title : 'Tournament Match'}
                      </h2>
                      <ChevronRight
                        className="w-4 h-4 text-slate-400 group-hover:text-[#C6FF2E] shrink-0 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="text-xs text-slate-300 truncate">
                      Team: <strong>{reg.teamName}</strong> ·{' '}
                      {reg.squadMembers.map((m) => m.ign).join(', ')}
                    </div>
                  </div>

                  {/* Match Time & Room Status Row */}
                  <div className="rounded-xl bg-[#0C0E13] border border-[#1E232E] px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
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
                              <Lock className="w-3.5 h-3.5 text-[#C6FF2E] shrink-0" aria-hidden="true" />
                              <span className="truncate">Room unlocks in</span>
                            </>
                          )}
                        </div>
                        <div className="font-mono tabular-nums font-semibold text-[#C6FF2E] shrink-0">
                          {isDone ? (
                            myResult ? (
                              <span className="text-emerald-400 capitalize">
                                {myResult.verificationStatus}
                              </span>
                            ) : (
                              <span className="text-slate-400">Tap for Result</span>
                            )
                          ) : roomReadyByTime ? (
                            <CountdownTimer targetMs={startMs} pastLabel="Live Now" className="text-[#D9FF6E]" />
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
          <div className="w-full sm:max-w-2xl bg-[#11141B] border border-[#242A37] rounded-t-3xl sm:rounded-2xl max-h-[92vh] overflow-y-auto">
            {/* Sticky Modal Header */}
            <div className="sticky top-0 z-10 bg-[#11141B]/95 backdrop-blur border-b border-[#1E232E] px-5 py-4 flex items-center justify-between gap-3">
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
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-[#1F2532]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              {/* Optional 16:9 Tournament Poster */}
              {selectedTournament && getTournamentPosterUrl(selectedTournament) && (
                <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-[#242A37] bg-[#0C0E13]">
                  <img
                    src={getTournamentPosterUrl(selectedTournament) || ''}
                    alt={`${selectedTournament.title} poster`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              {/* Match Title & Core Badges */}
              <div className="space-y-2">
                <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                  <span>
                    {selectedTournament
                      ? `${formatMapLabel(selectedTournament.map, selectedTournament.rules)} · ${formatModeLabel(selectedTournament.mode, selectedTournament.rules)}`
                      : selectedRegistration.tournamentId}
                  </span>
                  {selectedTournament && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize font-semibold text-[#C6FF2E]">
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
                  <div className="rounded-xl bg-[#0C0E13] border border-[#1E232E] p-3.5">
                    <div className="text-[11px] text-slate-400 flex items-center gap-1">
                      <CalendarClock className="w-3.5 h-3.5 text-[#C6FF2E]" aria-hidden="true" />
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
                    <div className="text-[11px] text-[#D9FF6E] mt-0.5">
                      <CountdownTimer
                        targetMs={getTournamentTiming(selectedTournament).startMs}
                        pastLabel="Started / Live"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0C0E13] border border-[#1E232E] p-3.5">
                    <div className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Trophy className="w-3.5 h-3.5 text-[#C6FF2E]" aria-hidden="true" />
                      {isCsOrLoneWolfMode(selectedTournament.mode, selectedTournament.rules)
                        ? 'Winning Team Prize'
                        : 'Prize Pool'}
                    </div>
                    <div className="text-sm font-mono font-bold text-[#C6FF2E] mt-1">
                      {isCsOrLoneWolfMode(selectedTournament.mode, selectedTournament.rules)
                        ? `${formatPoints(selectedTournament.prizePool)} Pts`
                        : formatInr(selectedTournament.prizePool)}
                    </div>
                    {!isCsOrLoneWolfMode(selectedTournament.mode, selectedTournament.rules) && (
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Per Kill: {formatInr(selectedTournament.perKillPrize)}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl bg-[#0C0E13] border border-[#1E232E] p-3.5 col-span-2 sm:col-span-1">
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
              <section className="rounded-2xl bg-[#0C0E13] border border-[#1E232E] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <Users className="w-4 h-4 text-[#C6FF2E]" aria-hidden="true" />
                    <span>Team: {selectedRegistration.teamName}</span>
                  </div>
                  <span className="text-[11px] font-mono text-emerald-400 capitalize">
                    {selectedRegistration.paymentStatus}
                  </span>
                </div>
                <div className="divide-y divide-[#1F2532] text-xs">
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
                  <p className="text-[11px] text-slate-400 pt-2 border-t border-[#1F2532]">
                    {selectedRegistration.adminNote}
                  </p>
                )}
              </section>

              {/* Rules Preview */}
              {selectedTournament && parseTournamentRuleMeta(selectedTournament.rules).cleanRules && (
                <section className="rounded-2xl bg-[#0C0E13] border border-[#1E232E] p-4 space-y-1.5">
                  <div className="text-xs font-semibold text-white">Match Rules</div>
                  <p className="text-xs text-slate-300 whitespace-pre-line leading-relaxed">
                    {parseTournamentRuleMeta(selectedTournament.rules).cleanRules}
                  </p>
                </section>
              )}

              {/* Post-Match Result Submission & Full Lobby Link */}
              {selectedTournament && (
                <div className="pt-2 border-t border-[#1E232E] flex flex-col gap-3">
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
                          className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-[#C6FF2E] hover:brightness-110 text-xs font-semibold text-[#07080A] font-bold whitespace-nowrap shrink-0 transition-all"
                        >
                          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                          {selectedResult ? 'Resubmit Result' : 'Submit Match Result'}
                        </button>
                      )}
                    </div>
                  )}

                  <Link
                    to={`/tournaments/${selectedTournament.id}`}
                    className="w-full min-h-[42px] rounded-xl bg-[#1F2532] hover:bg-[#2E384B] border border-[#2E3646] text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 transition-colors"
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
          <div className="w-full sm:max-w-lg bg-[#11141B] border border-[#242A37] rounded-t-3xl sm:rounded-2xl p-6 max-h-[92vh] overflow-y-auto space-y-5">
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
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-[#1F2532]"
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
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0C0E13] border border-[#2E3646] focus:border-[#C6FF2E] focus:outline-none text-sm font-mono tabular-nums text-white"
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
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0C0E13] border border-[#2E3646] focus:border-[#C6FF2E] focus:outline-none text-sm font-mono tabular-nums text-white"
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
                  className="px-4 py-2.5 rounded-xl bg-[#0C0E13] border border-[#2E3646] text-sm text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#C6FF2E] hover:brightness-110 text-[#07080A] text-sm font-bold disabled:opacity-60"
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
