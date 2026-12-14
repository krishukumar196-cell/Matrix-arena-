import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { db, extractFriendlyError, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  MAP_VISUALS,
  formatInr,
  formatModeLabel,
  getRequiredSquadSize,
  getSlotAvailability,
} from '../lib/scoring';
import {
  buildDeterministicId,
  validateSquadMembers,
  validateUtr,
} from '../lib/validation';
import { submitRegistrationTransaction } from '../lib/tournamentService';
import type { CompressedImageResult } from '../lib/imageCompress';
import { useAuth } from '../hooks/useAuth';
import { CountdownTimer } from '../components/CountdownTimer';
import { ImageUploader } from '../components/ImageUploader';
import type { Registration, SquadMember, Tournament } from '../types/models';

export function TournamentDetailPage() {
  const { tournamentId } = useParams<{ tournamentId: string }>();
  const { user, profile, profileComplete } = useAuth();

  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);
  const [approvedRegs, setApprovedRegs] = useState<Registration[]>([]);
  const [myRegistration, setMyRegistration] = useState<Registration | null>(null);

  // Booking form state
  const [teamName, setTeamName] = useState('');
  const [members, setMembers] = useState<SquadMember[]>([]);
  const [utrNumber, setUtrNumber] = useState('');
  const [paymentProof, setPaymentProof] = useState<CompressedImageResult | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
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

  // Subscribe to approved slots list
  useEffect(() => {
    if (!db || !tournamentId) return;
    const q = query(
      collection(db, 'registrations'),
      where('tournamentId', '==', tournamentId),
      where('paymentStatus', '==', 'approved'),
      limit(100),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Registration, 'id'>) }))
          .sort((a, b) => (a.slotNumber ?? 999) - (b.slotNumber ?? 999));
        setApprovedRegs(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'registrations');
      },
    );
    return unsub;
  }, [tournamentId]);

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
          setMyRegistration({ id: snap.id, ...(snap.data() as Omit<Registration, 'id'>) });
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

  const handleCopyUpi = async () => {
    if (!tournament?.upiId) return;
    try {
      await navigator.clipboard.writeText(tournament.upiId);
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Ignore clipboard restriction
    }
  };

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

    const utrErr = validateUtr(utrNumber);
    if (utrErr) {
      setSubmitError(utrErr);
      return;
    }

    if (!paymentProof) {
      setSubmitError('Please upload your UPI payment screenshot.');
      return;
    }

    setSubmitting(true);
    try {
      await submitRegistrationTransaction({
        tournamentId: tournament.id,
        userId: user.uid,
        teamName,
        squadMembers: members,
        utrNumber,
        compressedPaymentDataUrl: paymentProof.dataUrl,
      });
      setSubmitSuccess(true);
    } catch (err) {
      setSubmitError(extractFriendlyError(err, 'Failed to submit registration.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="py-20 flex justify-center">
        <Loader2 className="w-7 h-7 text-[#FF5E1A] animate-spin" aria-label="Loading tournament" />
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
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF5E1A] text-white text-sm font-semibold"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Lobby
        </Link>
      </div>
    );
  }

  const visual = MAP_VISUALS[tournament.map] ?? MAP_VISUALS.Bermuda;
  const slots = getSlotAvailability(tournament.filledSlots, tournament.maxSlots);
  const startMs = tournament.startTime?.toMillis?.() ?? Date.now();
  const revealMs = tournament.revealAt?.toMillis?.() ?? startMs - 15 * 60 * 1000;
  const squadSize = getRequiredSquadSize(tournament.mode);
  const canBook = tournament.status === 'upcoming' && !slots.isFull;

  return (
    <div className="space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-colors"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Back to Lobby
      </Link>

      {/* Banner Header */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-800 bg-[#131A2A]">
        {visual.imageUrl && (
          <img
            src={visual.imageUrl}
            alt={`${tournament.map} map`}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-35"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#131A2A] via-[#131A2A]/85 to-[#0B0F19]/40" />

        <div className="relative z-10 p-6 sm:p-8 space-y-5">
          <div className="text-xs font-medium text-slate-300 flex flex-wrap items-center gap-2">
            <span>{tournament.map}</span>
            <span aria-hidden="true">·</span>
            <span>{formatModeLabel(tournament.mode)}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize text-[#F59E0B]">{tournament.status}</span>
          </div>

          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-wide text-white">
            {tournament.title}
          </h1>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-800/90">
            <div>
              <div className="text-xs text-slate-400">Prize Pool</div>
              <div className="font-mono tabular-nums text-xl font-bold text-[#F59E0B]">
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
              <div className="text-xs text-slate-400">Entry Fee</div>
              <div className="font-mono tabular-nums text-xl font-bold text-white">
                {tournament.entryFee === 0 ? 'Free' : formatInr(tournament.entryFee)}
              </div>
            </div>
            <div>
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
          {/* Prize Breakdown & Scoring */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <section className="bg-[#131A2A] border border-slate-800 rounded-2xl p-5 space-y-3">
              <h2 className="font-display text-xl font-bold tracking-wide text-white">
                Prize Breakdown
              </h2>
              <div className="divide-y divide-slate-800/80 text-sm">
                {sortedPrizes.map(([rank, amount]) => (
                  <div key={rank} className="py-2.5 flex items-center justify-between">
                    <span className="text-slate-300">{rank} Place</span>
                    <span className="font-mono tabular-nums font-semibold text-[#F59E0B]">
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

            <section className="bg-[#131A2A] border border-slate-800 rounded-2xl p-5 space-y-3">
              <h2 className="font-display text-xl font-bold tracking-wide text-white">
                Scoring Table
              </h2>
              <div className="divide-y divide-slate-800/80 text-sm">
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

          {/* Match Schedule & Rules */}
          <section className="bg-[#131A2A] border border-slate-800 rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-xl font-bold tracking-wide text-white">
              Schedule &amp; Rules
            </h2>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-300 pb-3 border-b border-slate-800/80">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#F59E0B]" aria-hidden="true" />
                Start:{' '}
                <strong className="font-mono">
                  {new Date(startMs).toLocaleString('en-IN')}
                </strong>
              </span>
              <span>
                Room Reveal:{' '}
                <strong className="font-mono text-amber-300">
                  {new Date(revealMs).toLocaleString('en-IN')}
                </strong>
              </span>
            </div>
            <div className="text-sm text-slate-300 whitespace-pre-line leading-relaxed">
              {tournament.rules ||
                'Standard Free Fire competitive rules apply. No emulators, teaming, or third-party scripts.'}
            </div>
          </section>

          {/* Approved Slots Roster */}
          <section className="bg-[#131A2A] border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-xl font-bold tracking-wide text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-[#FF5E1A]" aria-hidden="true" />
                Approved Slots ({tournament.filledSlots}/{tournament.maxSlots})
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {slots.remaining} open
              </span>
            </div>

            {approvedRegs.length === 0 ? (
              <p className="text-sm text-slate-400 py-4 text-center">
                No approved squads yet. Be the first to claim Slot #1.
              </p>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {approvedRegs.map((reg) => (
                  <div
                    key={reg.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono tabular-nums text-xs font-semibold text-[#F59E0B] w-14 shrink-0">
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

        {/* Right Column: Registration & UPI Payment Box */}
        <aside className="lg:col-span-5 bg-[#131A2A] border border-slate-800 rounded-2xl p-6 space-y-5 lg:sticky lg:top-20">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold tracking-wide text-white">
              Book Your Slot
            </h2>
            <p className="text-xs text-slate-400">
              {formatModeLabel(tournament.mode)} requires {squadSize} player
              {squadSize > 1 ? 's' : ''}. Each 12-digit UTR can be used once.
            </p>
          </div>

          {!user ? (
            <div className="space-y-4 pt-2">
              <p className="text-sm text-slate-300">
                Sign in with your Free Fire profile to pay via UPI and reserve a slot.
              </p>
              <Link
                to="/auth"
                state={{ from: `/tournaments/${tournament.id}` }}
                className="w-full min-h-[48px] rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold flex items-center justify-center transition-colors"
              >
                Sign In to Register
              </Link>
            </div>
          ) : myRegistration || submitSuccess ? (
            <div className="space-y-4 pt-1">
              <div
                className={`rounded-xl border p-4 space-y-2 ${
                  myRegistration?.paymentStatus === 'approved'
                    ? 'bg-emerald-950/40 border-emerald-800/70'
                    : myRegistration?.paymentStatus === 'rejected'
                      ? 'bg-rose-950/40 border-rose-800/70'
                      : 'bg-amber-950/40 border-amber-800/70'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  {myRegistration?.paymentStatus === 'approved' ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                      Approved · Slot #{myRegistration.slotNumber}
                    </>
                  ) : myRegistration?.paymentStatus === 'rejected' ? (
                    <>
                      <ShieldAlert className="w-4 h-4 text-rose-400" aria-hidden="true" />
                      Registration Rejected
                    </>
                  ) : (
                    <>
                      <Clock className="w-4 h-4 text-amber-400" aria-hidden="true" />
                      Pending Admin Verification
                    </>
                  )}
                </div>
                <p className="text-xs text-slate-300">
                  Team: <strong>{myRegistration?.teamName || teamName}</strong> · UTR:{' '}
                  <span className="font-mono">{myRegistration?.utrNumber || utrNumber}</span>
                </p>
                {myRegistration?.adminNote && (
                  <p className="text-xs text-slate-300 pt-1 border-t border-slate-800/60">
                    Organizer Note: {myRegistration.adminNote}
                  </p>
                )}
              </div>
              <Link
                to="/matches"
                className="w-full min-h-[46px] rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold flex items-center justify-center transition-colors"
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
                className="w-full min-h-[46px] rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold flex items-center justify-center transition-colors"
              >
                Complete Profile
              </Link>
            </div>
          ) : !canBook ? (
            <div className="rounded-xl bg-[#0B0F19] border border-slate-800 p-4 text-sm text-slate-300">
              {slots.isFull
                ? 'All slots for this tournament are filled.'
                : `Registration is closed (status: ${tournament.status}).`}
            </div>
          ) : (
            <form onSubmit={handleBookSlot} noValidate className="space-y-5">
              {/* Step 1: Organizer UPI Payment Info */}
              <div className="rounded-xl bg-[#0B0F19] border border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Pay Exact Entry Fee</span>
                  <span className="font-mono tabular-nums text-base font-bold text-[#F59E0B]">
                    {formatInr(tournament.entryFee)}
                  </span>
                </div>

                {tournament.upiQrDataUrl && (
                  <div className="flex justify-center py-2">
                    <img
                      src={tournament.upiQrDataUrl}
                      alt="Organizer UPI QR Code"
                      referrerPolicy="no-referrer"
                      className="w-44 h-44 object-contain rounded-lg bg-white p-2"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800">
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-400">Organizer UPI ID</div>
                    <div className="font-mono text-xs text-white truncate">{tournament.upiId}</div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1A2338] hover:bg-slate-700 text-xs font-medium text-slate-200 shrink-0 transition-colors"
                  >
                    {copiedUpi ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        Copy UPI
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Step 2: Team & Squad Roster */}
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
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm text-white"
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
                        className="w-full h-10 px-3 rounded-lg bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-xs text-white"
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
                        className="w-full h-10 px-3 rounded-lg bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-xs font-mono tabular-nums text-white"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Step 3: UTR & Compressed Screenshot */}
              <div className="space-y-4 pt-2 border-t border-slate-800">
                <div className="space-y-1.5">
                  <label htmlFor="reg-utr" className="block text-sm font-medium text-slate-200">
                    12-Digit UPI UTR / Reference Number
                  </label>
                  <input
                    id="reg-utr"
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={12}
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    placeholder="412345678901"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm font-mono tabular-nums tracking-wider text-white"
                  />
                </div>

                <ImageUploader
                  label="Payment Screenshot"
                  helperText="Auto-compressed client-side to WebP/JPEG under 200 KB."
                  value={paymentProof}
                  onChange={setPaymentProof}
                />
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
                disabled={submitting}
                className="w-full min-h-[48px] rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                Submit Payment &amp; Reserve Slot
              </button>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}
