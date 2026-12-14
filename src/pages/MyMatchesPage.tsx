import React, { useEffect, useState } from 'react';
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
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  Swords,
  Upload,
  X,
} from 'lucide-react';
import { db, extractFriendlyError, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatModeLabel } from '../lib/scoring';
import { submitMatchResultTransaction } from '../lib/tournamentService';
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

function RoomCredentialsBox({
  tournament,
  registration,
}: {
  tournament: Tournament;
  registration: Registration;
}) {
  const revealMs = tournament.revealAt?.toMillis?.() ?? Date.now();
  const [revealUnlocked, setRevealUnlocked] = useState(() => Date.now() >= revealMs);
  const [room, setRoom] = useState<TournamentRoom | null>(null);
  const [roomPendingPublish, setRoomPendingPublish] = useState(false);
  const [copiedField, setCopiedField] = useState<'id' | 'pass' | null>(null);

  useEffect(() => {
    setRevealUnlocked(Date.now() >= revealMs);
  }, [revealMs]);

  useEffect(() => {
    if (!db || registration.paymentStatus !== 'approved' || !revealUnlocked) return;

    const roomRef = doc(db, 'tournament_rooms', tournament.id);
    const unsub = onSnapshot(
      roomRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setRoom({
            id: snap.id,
            roomId: String(data.roomId ?? ''),
            roomPassword: String(data.roomPassword ?? ''),
            isPublished: Boolean(data.isPublished),
            revealAt: data.revealAt,
            updatedAt: data.updatedAt ?? null,
          });
          setRoomPendingPublish(false);
        } else {
          setRoom(null);
          setRoomPendingPublish(true);
        }
      },
      () => {
        // Expected permission-denied if admin hasn't toggled isPublished yet or server clock slightly trails
        setRoom(null);
        setRoomPendingPublish(true);
      },
    );
    return unsub;
  }, [tournament.id, registration.paymentStatus, revealUnlocked]);

  const copyValue = async (val: string, field: 'id' | 'pass') => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard restriction
    }
  };

  if (registration.paymentStatus !== 'approved') return null;

  if (!revealUnlocked) {
    return (
      <div className="rounded-xl bg-[#0B0F19] border border-slate-800 p-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-slate-300 text-xs">
          <Lock className="w-4 h-4 text-[#F59E0B] shrink-0" aria-hidden="true" />
          <span>Room ID &amp; Password unlock in</span>
        </div>
        <CountdownTimer
          targetMs={revealMs}
          pastLabel="Unlocking..."
          className="text-sm font-semibold text-[#F59E0B]"
          onReachZero={() => setRevealUnlocked(true)}
        />
      </div>
    );
  }

  if (room && room.isPublished) {
    return (
      <div className="rounded-xl bg-emerald-950/30 border border-emerald-800/70 p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
          <KeyRound className="w-4 h-4" aria-hidden="true" />
          Live Custom Room Credentials
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0B0F19] border border-slate-800 px-3 py-2.5">
            <div>
              <div className="text-[11px] text-slate-400">Room ID</div>
              <div className="font-mono tabular-nums text-sm font-bold text-white">
                {room.roomId}
              </div>
            </div>
            <button
              type="button"
              onClick={() => copyValue(room.roomId, 'id')}
              aria-label="Copy Room ID"
              className="min-h-[36px] px-2.5 rounded-lg bg-[#1A2338] hover:bg-slate-700 text-xs text-slate-200 inline-flex items-center gap-1"
            >
              {copiedField === 'id' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {copiedField === 'id' ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0B0F19] border border-slate-800 px-3 py-2.5">
            <div>
              <div className="text-[11px] text-slate-400">Password</div>
              <div className="font-mono tabular-nums text-sm font-bold text-white">
                {room.roomPassword}
              </div>
            </div>
            <button
              type="button"
              onClick={() => copyValue(room.roomPassword, 'pass')}
              aria-label="Copy Room Password"
              className="min-h-[36px] px-2.5 rounded-lg bg-[#1A2338] hover:bg-slate-700 text-xs text-slate-200 inline-flex items-center gap-1"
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
    <div className="rounded-xl bg-[#0B0F19] border border-slate-800 p-4 text-xs text-slate-300 flex items-center gap-2.5">
      <Clock className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
      <span>
        {roomPendingPublish
          ? 'Waiting for organizer to publish Room ID & Password. This box updates automatically.'
          : 'Checking room credentials...'}
      </span>
    </div>
  );
}

export function MyMatchesPage() {
  const { user, profile, authReady } = useAuth();
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [resultsByTourney, setResultsByTourney] = useState<Record<string, MatchResult>>({});
  const [tournamentsById, setTournamentsById] = useState<Record<string, Tournament>>({});
  const [loading, setLoading] = useState(true);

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
      limit(50),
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
      limit(50),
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
      <div className="max-w-lg mx-auto py-12 text-center bg-[#131A2A] border border-slate-800 rounded-2xl p-8 space-y-4">
        <Swords className="w-10 h-10 text-[#FF5E1A] mx-auto" aria-hidden="true" />
        <h1 className="font-display text-3xl font-bold text-white">Your Booked Matches</h1>
        <p className="text-sm text-slate-400">
          Sign in to check your slot approvals, live custom Room IDs, and submit match screenshots.
        </p>
        <Link
          to="/auth"
          state={{ from: '/matches' }}
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold transition-colors"
        >
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl md:text-4xl font-bold tracking-wide text-white">
          My Matches &amp; Room Credentials
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Track payment approval, unlock live Room ID &amp; Password before start, and submit match
          results.
        </p>
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-7 h-7 text-[#FF5E1A] animate-spin" aria-label="Loading matches" />
        </div>
      ) : registrations.length === 0 ? (
        <div className="rounded-2xl bg-[#131A2A] border border-slate-800 p-10 text-center space-y-4">
          <Swords className="w-10 h-10 text-slate-500 mx-auto" aria-hidden="true" />
          <h2 className="font-display text-2xl font-bold text-white">No Registered Matches Yet</h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Browse the tournament lobby to reserve your Solo, Duo, or Squad slot.
          </p>
          <Link
            to="/"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold transition-colors"
          >
            Browse Lobby
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {registrations.map((reg) => {
            const tourney = tournamentsById[reg.tournamentId];
            const myResult = resultsByTourney[reg.tournamentId];
            const statusText =
              reg.paymentStatus === 'approved'
                ? `Approved · Slot #${reg.slotNumber ?? '—'}`
                : reg.paymentStatus === 'rejected'
                  ? 'Rejected'
                  : 'Pending Review';
            const statusColor =
              reg.paymentStatus === 'approved'
                ? 'text-emerald-400'
                : reg.paymentStatus === 'rejected'
                  ? 'text-rose-400'
                  : 'text-amber-400';

            return (
              <article
                key={reg.id}
                className="bg-[#131A2A] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs text-slate-400">
                      {tourney
                        ? `${tourney.map} · ${formatModeLabel(tourney.mode)}`
                        : reg.tournamentId}{' '}
                      · UTR <span className="font-mono">{reg.utrNumber}</span>
                    </div>
                    <h2 className="font-display text-2xl font-bold tracking-wide text-white">
                      {tourney ? (
                        <Link
                          to={`/tournaments/${tourney.id}`}
                          className="hover:text-[#FF5E1A] transition-colors"
                        >
                          {tourney.title}
                        </Link>
                      ) : (
                        'Tournament Match'
                      )}
                    </h2>
                    <div className="text-xs text-slate-300">
                      Team: <strong>{reg.teamName}</strong> ·{' '}
                      {reg.squadMembers.map((m) => m.ign).join(', ')}
                    </div>
                  </div>

                  <div className={`text-sm font-semibold font-mono ${statusColor} shrink-0`}>
                    {statusText}
                  </div>
                </div>

                {reg.paymentStatus === 'rejected' && reg.adminNote && (
                  <div className="rounded-xl bg-rose-950/40 border border-rose-800/70 px-4 py-3 text-xs text-rose-200">
                    Organizer Note: {reg.adminNote}
                  </div>
                )}

                {tourney && <RoomCredentialsBox tournament={tourney} registration={reg} />}

                {/* Post-Match Result Submission Area */}
                {reg.paymentStatus === 'approved' && tourney && (
                  <div className="pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {myResult ? (
                      <div className="text-xs text-slate-300 flex items-center gap-2">
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 ${
                            myResult.verificationStatus === 'verified'
                              ? 'text-emerald-400'
                              : myResult.verificationStatus === 'rejected'
                                ? 'text-rose-400'
                                : 'text-amber-400'
                          }`}
                          aria-hidden="true"
                        />
                        <span>
                          Result Claim: Rank #{myResult.rankPosition}, {myResult.kills} Kills ·{' '}
                          <strong className="capitalize">{myResult.verificationStatus}</strong>
                          {myResult.verificationStatus === 'verified' &&
                            ` (${myResult.totalPoints} pts)`}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">
                        Finished playing? Submit your scoreboard screenshot for verification.
                      </span>
                    )}

                    {(!myResult || myResult.verificationStatus === 'rejected') && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSubmission({ tournament: tourney, registration: reg });
                          setRankPosition(String(myResult?.rankPosition ?? 1));
                          setKills(String(myResult?.kills ?? 0));
                          setResultProof(null);
                          setSubmitError(null);
                        }}
                        className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-[#1A2338] hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#FF5E1A]" aria-hidden="true" />
                        {myResult ? 'Resubmit Result Screenshot' : 'Submit Match Result'}
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Result Submission Modal */}
      {activeSubmission && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-result-title"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg bg-[#131A2A] border border-slate-800 rounded-t-3xl sm:rounded-2xl p-6 max-h-[92vh] overflow-y-auto space-y-5">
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
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-[#1A2338]"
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
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm font-mono tabular-nums text-white"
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
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm font-mono tabular-nums text-white"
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
                  className="px-4 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold disabled:opacity-60"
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
