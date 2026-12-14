import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Eye,
  KeyRound,
  Loader2,
  Plus,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { db, extractFriendlyError, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  adminApproveRegistrationTransaction,
  adminMarkPayoutPaid,
  adminPublishRoom,
  adminRejectRegistration,
  adminSaveApkConfig,
  adminUpdateTournamentStatus,
  adminVerifyMatchResult,
} from '../lib/tournamentService';
import { validateApkUrl } from '../lib/distribution';
import {
  calculatePoints,
  calculatePrize,
  formatInr,
  formatModeLabel,
} from '../lib/scoring';
import { useAuth } from '../hooks/useAuth';
import { TournamentFormModal } from '../components/admin/TournamentFormModal';
import { ProofViewerModal } from '../components/admin/ProofViewerModal';
import type {
  MatchResult,
  Registration,
  Tournament,
  TournamentStatus,
} from '../types/models';

type AdminTab = 'tournaments' | 'rooms' | 'payments' | 'results' | 'apk';

function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function AdminPage() {
  const { user, authReady, isAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('tournaments');

  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [results, setResults] = useState<MatchResult[]>([]);
  const [loading, setLoading] = useState(true);

  // Modals & action states
  const [editingTournament, setEditingTournament] = useState<Tournament | null | undefined>(
    undefined,
  );
  const [viewingProof, setViewingProof] = useState<{
    id: string;
    title: string;
    subtitle?: string;
  } | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Payment reject dialog
  const [rejectingReg, setRejectingReg] = useState<Registration | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'pending' | 'approved' | 'rejected'>(
    'pending',
  );

  // Room publisher state
  const [roomTournamentId, setRoomTournamentId] = useState('');
  const [roomIdInput, setRoomIdInput] = useState('');
  const [roomPassInput, setRoomPassInput] = useState('');
  const [roomRevealStr, setRoomRevealStr] = useState('');
  const [roomPublished, setRoomPublished] = useState(false);
  const [roomSaving, setRoomSaving] = useState(false);

  // Results inline edit state (rank, kills, payout ref)
  const [resultDrafts, setResultDrafts] = useState<
    Record<string, { rank: string; kills: string; payoutRef: string }>
  >({});
  const [resultFilter, setResultFilter] = useState<'pending' | 'verified' | 'unpaid'>('pending');

  // Android APK distribution form state
  const [apkUrlInput, setApkUrlInput] = useState('');
  const [apkVersionInput, setApkVersionInput] = useState('1.0.0');
  const [apkSizeInput, setApkSizeInput] = useState('4.5 MB');
  const [apkNotesInput, setApkNotesInput] = useState(
    'Official Matrix Arena Android build with full-screen lobbies and instant Room ID reveals.',
  );
  const [requireApkGate, setRequireApkGate] = useState(true);
  const [apkSaving, setApkSaving] = useState(false);

  // Subscribe to collections when admin is authenticated
  useEffect(() => {
    if (!authReady) return;
    if (!db || !user || !isAdmin) {
      setLoading(false);
      return;
    }

    const unsubTourneys = onSnapshot(
      query(collection(db, 'tournaments'), orderBy('startTime', 'desc'), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Tournament, 'id'>),
        }));
        setTournaments(list);
        if (list.length > 0 && !roomTournamentId) {
          setRoomTournamentId(list[0].id);
        }
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'tournaments');
      },
    );

    const unsubRegs = onSnapshot(
      query(collection(db, 'registrations'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        setRegistrations(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Registration, 'id'>) })),
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'registrations');
      },
    );

    const unsubResults = onSnapshot(
      query(collection(db, 'match_results'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MatchResult, 'id'>),
        }));
        setResults(list);
        setResultDrafts((prev) => {
          const next = { ...prev };
          list.forEach((r) => {
            if (!next[r.id]) {
              next[r.id] = {
                rank: String(r.rankPosition),
                kills: String(r.kills),
                payoutRef: r.payoutReference || '',
              };
            }
          });
          return next;
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'match_results');
      },
    );

    return () => {
      unsubTourneys();
      unsubRegs();
      unsubResults();
    };
  }, [authReady, user, isAdmin, roomTournamentId]);

  // Load existing Android APK release config
  useEffect(() => {
    if (!db || !isAdmin) return;
    getDoc(doc(db, 'app_config', 'android_apk'))
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setApkUrlInput(String(d.apkUrl ?? ''));
          setApkVersionInput(String(d.versionName ?? '1.0.0'));
          setApkSizeInput(String(d.fileSizeMb ?? '4.5 MB'));
          setApkNotesInput(String(d.releaseNotes ?? ''));
          setRequireApkGate(Boolean(d.requireApkOnAndroid));
        }
      })
      .catch(() => {
        // Use defaults
      });
  }, [isAdmin]);

  // Load room doc whenever roomTournamentId changes
  useEffect(() => {
    if (!db || !isAdmin || !roomTournamentId) return;
    const t = tournaments.find((item) => item.id === roomTournamentId);
    const defaultReveal = t?.revealAt ? t.revealAt.toDate() : new Date();

    getDoc(doc(db, 'tournament_rooms', roomTournamentId))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setRoomIdInput(String(data.roomId ?? ''));
          setRoomPassInput(String(data.roomPassword ?? ''));
          setRoomPublished(Boolean(data.isPublished));
          setRoomRevealStr(
            toDatetimeLocalValue(data.revealAt ? data.revealAt.toDate() : defaultReveal),
          );
        } else {
          setRoomIdInput('');
          setRoomPassInput('');
          setRoomPublished(false);
          setRoomRevealStr(toDatetimeLocalValue(defaultReveal));
        }
      })
      .catch(() => {
        setRoomRevealStr(toDatetimeLocalValue(defaultReveal));
      });
  }, [roomTournamentId, isAdmin, tournaments]);

  const tournamentsById = useMemo(() => {
    const map: Record<string, Tournament> = {};
    tournaments.forEach((t) => {
      map[t.id] = t;
    });
    return map;
  }, [tournaments]);

  const kpis = useMemo(() => {
    const activeTourneys = tournaments.filter(
      (t) => t.status === 'upcoming' || t.status === 'live',
    ).length;
    const pendingPayments = registrations.filter((r) => r.paymentStatus === 'pending').length;
    const pendingResults = results.filter((r) => r.verificationStatus === 'pending').length;
    const unpaidAmount = results
      .filter((r) => r.verificationStatus === 'verified' && r.payoutStatus === 'unpaid')
      .reduce((sum, r) => sum + r.prizeWon, 0);
    return { activeTourneys, pendingPayments, pendingResults, unpaidAmount };
  }, [tournaments, registrations, results]);

  const filteredRegistrations = useMemo(
    () => registrations.filter((r) => r.paymentStatus === paymentFilter),
    [registrations, paymentFilter],
  );

  const filteredResults = useMemo(() => {
    if (resultFilter === 'pending') {
      return results.filter((r) => r.verificationStatus === 'pending');
    }
    if (resultFilter === 'unpaid') {
      return results.filter(
        (r) =>
          r.verificationStatus === 'verified' && r.payoutStatus === 'unpaid' && r.prizeWon > 0,
      );
    }
    return results.filter((r) => r.verificationStatus === 'verified');
  }, [results, resultFilter]);

  const notify = (type: 'success' | 'error', message: string) => {
    setActionBanner({ type, message });
  };

  const handleStatusChange = async (tournamentId: string, nextStatus: TournamentStatus) => {
    setBusyId(tournamentId);
    try {
      await adminUpdateTournamentStatus(tournamentId, nextStatus);
      notify('success', `Tournament status updated to ${nextStatus}.`);
    } catch (err) {
      notify('error', extractFriendlyError(err, 'Failed to update status.'));
    } finally {
      setBusyId(null);
    }
  };

  const handlePublishRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomTournamentId) return;
    if (!roomIdInput.trim() || !roomPassInput.trim()) {
      notify('error', 'Enter both Room ID and Room Password.');
      return;
    }
    const revealDate = new Date(roomRevealStr);
    if (Number.isNaN(revealDate.getTime())) {
      notify('error', 'Enter a valid reveal timestamp.');
      return;
    }
    setRoomSaving(true);
    try {
      await adminPublishRoom(
        roomTournamentId,
        roomIdInput,
        roomPassInput,
        revealDate,
        roomPublished,
      );
      notify(
        'success',
        roomPublished
          ? 'Room credentials saved and published (gated until reveal time).'
          : 'Room credentials saved as draft (not yet visible to players).',
      );
    } catch (err) {
      notify('error', extractFriendlyError(err, 'Failed to save room credentials.'));
    } finally {
      setRoomSaving(false);
    }
  };

  const handleApproveReg = async (reg: Registration) => {
    setBusyId(reg.id);
    try {
      const slot = await adminApproveRegistrationTransaction(reg.tournamentId, reg.id);
      notify('success', `Approved ${reg.teamName} and assigned Slot #${slot}.`);
    } catch (err) {
      notify('error', extractFriendlyError(err, 'Approval failed.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingReg) return;
    setBusyId(rejectingReg.id);
    try {
      await adminRejectRegistration(rejectingReg.id, rejectReason);
      notify('success', `Rejected registration for ${rejectingReg.teamName}.`);
      setRejectingReg(null);
      setRejectReason('');
    } catch (err) {
      notify('error', extractFriendlyError(err, 'Rejection failed.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyResult = async (res: MatchResult, status: 'verified' | 'rejected') => {
    const tourney = tournamentsById[res.tournamentId];
    if (!tourney) {
      notify('error', 'Parent tournament document not found.');
      return;
    }
    const draft = resultDrafts[res.id] || {
      rank: String(res.rankPosition),
      kills: String(res.kills),
      payoutRef: res.payoutReference || '',
    };
    setBusyId(res.id);
    try {
      await adminVerifyMatchResult(
        res,
        tourney,
        Number(draft.rank),
        Number(draft.kills),
        status,
      );
      notify(
        'success',
        status === 'verified'
          ? `Verified ${res.teamName} and published to official leaderboard.`
          : `Rejected result claim for ${res.teamName}.`,
      );
    } catch (err) {
      notify('error', extractFriendlyError(err, 'Failed to update match result.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkPaid = async (res: MatchResult) => {
    const refText = (resultDrafts[res.id]?.payoutRef || '').trim();
    if (!refText) {
      notify('error', 'Enter the UPI payout UTR reference before marking as paid.');
      return;
    }
    setBusyId(res.id);
    try {
      await adminMarkPayoutPaid(res.id, refText);
      notify('success', `Marked payout as Paid for ${res.teamName}.`);
    } catch (err) {
      notify('error', extractFriendlyError(err, 'Failed to mark payout paid.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveApkConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const urlErr = validateApkUrl(apkUrlInput);
    if (urlErr) {
      notify('error', urlErr);
      return;
    }
    setApkSaving(true);
    try {
      await adminSaveApkConfig({
        apkUrl: apkUrlInput,
        versionName: apkVersionInput,
        fileSizeMb: apkSizeInput,
        releaseNotes: apkNotesInput,
        requireApkOnAndroid: requireApkGate,
      });
      notify(
        'success',
        apkUrlInput.trim()
          ? 'Android APK download link published! Android users can now download directly.'
          : 'Android APK settings saved.',
      );
    } catch (err) {
      notify('error', extractFriendlyError(err, 'Failed to save Android APK settings.'));
    } finally {
      setApkSaving(false);
    }
  };

  if (!authReady || loading) {
    return (
      <div className="py-20 flex justify-center">
        <Loader2 className="w-7 h-7 text-[#FF5E1A] animate-spin" aria-label="Loading admin panel" />
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="max-w-lg mx-auto py-12 text-center bg-[#131A2A] border border-slate-800 rounded-2xl p-8 space-y-4">
        <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" aria-hidden="true" />
        <h1 className="font-display text-3xl font-bold text-white">Admin Access Restricted</h1>
        <p className="text-sm text-slate-400 leading-relaxed">
          This area requires <code className="font-mono text-amber-400">users/{'{uid}'}.role == 'admin'</code>.
          Sign in with an administrator account or promote your user document in Firebase Console.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <Link
            to={user ? '/' : '/auth'}
            className="px-5 py-2.5 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold"
          >
            {user ? 'Return to Lobby' : 'Sign In'}
          </Link>
          <Link
            to="/setup"
            className="px-5 py-2.5 rounded-xl bg-[#1A2338] border border-slate-700 text-slate-200 text-sm font-medium"
          >
            Setup Guide
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-wide text-white">
            Admin Command Console
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage tournaments, verify UPI screenshots, publish timed Room IDs, and settle payouts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditingTournament(null)}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          New Tournament
        </button>
      </div>

      {/* Dashboard KPI Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#131A2A] border border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-slate-400">Active Tournaments</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-white mt-1">
            {kpis.activeTourneys}
          </div>
        </div>
        <div className="bg-[#131A2A] border border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-slate-400">Pending Payments</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#FF5E1A] mt-1">
            {kpis.pendingPayments}
          </div>
        </div>
        <div className="bg-[#131A2A] border border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-slate-400">Pending Results</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#F59E0B] mt-1">
            {kpis.pendingResults}
          </div>
        </div>
        <div className="bg-[#131A2A] border border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-slate-400">Unpaid Prizes</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-emerald-400 mt-1">
            {formatInr(kpis.unpaidAmount)}
          </div>
        </div>
      </div>

      {/* Action Feedback Banner */}
      {actionBanner && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-3 border ${
            actionBanner.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-800/70 text-emerald-200'
              : 'bg-rose-950/40 border-rose-800/70 text-rose-200'
          }`}
        >
          <span>{actionBanner.message}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-slate-300 hover:text-white underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Admin Section Tabs */}
      <div
        role="tablist"
        aria-label="Admin sections"
        className="flex items-center gap-1 p-1 rounded-xl bg-[#131A2A] border border-slate-800 overflow-x-auto"
      >
        {(
          [
            ['tournaments', `Tournaments (${tournaments.length})`],
            ['rooms', 'Room Publisher'],
            ['payments', `Payment Queue (${kpis.pendingPayments})`],
            ['results', `Results & Payouts (${kpis.pendingResults})`],
            ['apk', 'Android APK'],
          ] as [AdminTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={`min-h-[42px] px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              activeTab === id
                ? 'bg-[#FF5E1A] text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Tournament Manager */}
      {activeTab === 'tournaments' && (
        <div className="bg-[#131A2A] border border-slate-800 rounded-2xl divide-y divide-slate-800">
          {tournaments.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-slate-400">
                No tournaments created yet. Click “New Tournament” to publish your first Free Fire
                lobby.
              </p>
            </div>
          ) : (
            tournaments.map((t) => (
              <div
                key={t.id}
                className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="text-xs text-slate-400">
                    {t.map} · {formatModeLabel(t.mode)} · Entry {formatInr(t.entryFee)} · Pool{' '}
                    <span className="font-mono text-[#F59E0B]">{formatInr(t.prizePool)}</span>
                  </div>
                  <h2 className="font-display text-xl font-bold text-white">{t.title}</h2>
                  <div className="text-xs font-mono tabular-nums text-slate-300">
                    Slots: {t.filledSlots} / {t.maxSlots} · Starts{' '}
                    {t.startTime?.toDate().toLocaleString('en-IN')}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <select
                    aria-label={`Status for ${t.title}`}
                    value={t.status}
                    disabled={busyId === t.id}
                    onChange={(e) =>
                      handleStatusChange(t.id, e.target.value as TournamentStatus)
                    }
                    className="h-10 px-3 rounded-xl bg-[#0B0F19] border border-slate-700 text-xs font-medium text-white"
                  >
                    <option value="upcoming">Upcoming</option>
                    <option value="live">Live</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => setEditingTournament(t)}
                    className="h-10 px-3.5 rounded-xl bg-[#1A2338] hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white"
                  >
                    Edit
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setRoomTournamentId(t.id);
                      setActiveTab('rooms');
                    }}
                    className="h-10 px-3.5 rounded-xl bg-[#0B0F19] hover:bg-[#1A2338] border border-slate-700 text-xs font-semibold text-amber-300 inline-flex items-center gap-1.5"
                  >
                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                    Room ID
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: Room ID & Password Publisher */}
      {activeTab === 'rooms' && (
        <div className="bg-[#131A2A] border border-slate-800 rounded-2xl p-6 max-w-2xl space-y-5">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-wide text-white">
              Custom Room Credentials Publisher
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Stored in isolated <code className="font-mono">tournament_rooms/{'{id}'}</code>.
              Firestore rules block non-admins until Published is enabled AND server time passes
              Reveal Time AND payment is approved.
            </p>
          </div>

          {tournaments.length === 0 ? (
            <p className="text-sm text-slate-400">Create a tournament first to publish room IDs.</p>
          ) : (
            <form onSubmit={handlePublishRoom} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="room-tourney" className="block text-sm font-medium text-slate-200">
                  Tournament
                </label>
                <select
                  id="room-tourney"
                  value={roomTournamentId}
                  onChange={(e) => setRoomTournamentId(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm text-white"
                >
                  {tournaments.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.status})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="room-id" className="block text-sm font-medium text-slate-200">
                    Custom Room ID
                  </label>
                  <input
                    id="room-id"
                    type="text"
                    required
                    value={roomIdInput}
                    onChange={(e) => setRoomIdInput(e.target.value)}
                    placeholder="e.g. 4829104"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm font-mono text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="room-pass" className="block text-sm font-medium text-slate-200">
                    Room Password
                  </label>
                  <input
                    id="room-pass"
                    type="text"
                    required
                    value={roomPassInput}
                    onChange={(e) => setRoomPassInput(e.target.value)}
                    placeholder="e.g. 2026"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm font-mono text-white"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="room-reveal" className="block text-sm font-medium text-slate-200">
                  Reveal At Timestamp
                </label>
                <input
                  id="room-reveal"
                  type="datetime-local"
                  required
                  value={roomRevealStr}
                  onChange={(e) => setRoomRevealStr(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm font-mono text-white"
                />
              </div>

              <label className="flex items-center gap-3 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={roomPublished}
                  onChange={(e) => setRoomPublished(e.target.checked)}
                  className="w-4 h-4 accent-[#FF5E1A]"
                />
                <span className="text-sm text-slate-200">
                  Publish credentials (allow approved players to unlock at Reveal Time)
                </span>
              </label>

              <button
                type="submit"
                disabled={roomSaving}
                className="inline-flex items-center gap-2 min-h-[46px] px-6 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold disabled:opacity-60"
              >
                {roomSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                Save Room Credentials
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 3: Payment Verification Queue */}
      {activeTab === 'payments' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            {(['pending', 'approved', 'rejected'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setPaymentFilter(status)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold capitalize border transition-colors ${
                  paymentFilter === status
                    ? 'bg-[#1A2338] border-[#F59E0B] text-amber-300'
                    : 'bg-[#131A2A] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {status} ({registrations.filter((r) => r.paymentStatus === status).length})
              </button>
            ))}
          </div>

          <div className="bg-[#131A2A] border border-slate-800 rounded-2xl divide-y divide-slate-800">
            {filteredRegistrations.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-400">
                No {paymentFilter} registrations.
              </p>
            ) : (
              filteredRegistrations.map((reg) => {
                const tourney = tournamentsById[reg.tournamentId];
                return (
                  <div
                    key={reg.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="text-xs text-slate-400">
                        {tourney?.title || reg.tournamentId} · UTR{' '}
                        <strong className="font-mono text-white">{reg.utrNumber}</strong>
                        {reg.slotNumber !== null && (
                          <>
                            {' '}
                            · <span className="text-emerald-400">Slot #{reg.slotNumber}</span>
                          </>
                        )}
                      </div>
                      <div className="text-base font-semibold text-white">{reg.teamName}</div>
                      <div className="text-xs text-slate-300 font-mono">
                        {reg.squadMembers.map((m) => `${m.ign} (${m.uid})`).join(' · ')}
                      </div>
                      {reg.adminNote && (
                        <div className="text-xs text-slate-400">Note: {reg.adminNote}</div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setViewingProof({
                            id: reg.paymentProofId,
                            title: `Payment Proof · ${reg.teamName}`,
                            subtitle: `UTR: ${reg.utrNumber} · ${tourney?.title || reg.tournamentId}`,
                          })
                        }
                        className="min-h-[40px] px-3.5 rounded-xl bg-[#0B0F19] hover:bg-[#1A2338] border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#F59E0B]" aria-hidden="true" />
                        View Screenshot
                      </button>

                      {reg.paymentStatus === 'pending' && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === reg.id}
                            onClick={() => handleApproveReg(reg)}
                            className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Approve &amp; Assign Slot
                          </button>

                          <button
                            type="button"
                            disabled={busyId === reg.id}
                            onClick={() => {
                              setRejectingReg(reg);
                              setRejectReason('');
                            }}
                            className="min-h-[40px] px-3.5 rounded-xl bg-rose-950/60 hover:bg-rose-900 border border-rose-800/70 text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Results, Points Table & Payout Manager */}
      {activeTab === 'results' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            {(
              [
                ['pending', 'Pending Verification'],
                ['unpaid', 'Unpaid Winners'],
                ['verified', 'All Verified'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setResultFilter(key)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                  resultFilter === key
                    ? 'bg-[#1A2338] border-[#F59E0B] text-amber-300'
                    : 'bg-[#131A2A] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="bg-[#131A2A] border border-slate-800 rounded-2xl divide-y divide-slate-800">
            {filteredResults.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-400">
                No match results in this view.
              </p>
            ) : (
              filteredResults.map((res) => {
                const tourney = tournamentsById[res.tournamentId];
                const draft = resultDrafts[res.id] || {
                  rank: String(res.rankPosition),
                  kills: String(res.kills),
                  payoutRef: res.payoutReference || '',
                };

                const previewPts = tourney
                  ? calculatePoints(Number(draft.rank) || 1, Number(draft.kills) || 0, tourney.scoringRules)
                  : { placementPoints: res.placementPoints, killPoints: res.killPoints, totalPoints: res.totalPoints };

                const previewPrize = tourney
                  ? calculatePrize(
                      Number(draft.rank) || 1,
                      Number(draft.kills) || 0,
                      tourney.prizeBreakdown,
                      tourney.perKillPrize,
                    )
                  : res.prizeWon;

                return (
                  <div key={res.id} className="p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="text-xs text-slate-400">
                          {tourney?.title || res.tournamentId} · Status:{' '}
                          <strong className="capitalize text-slate-200">
                            {res.verificationStatus}
                          </strong>
                        </div>
                        <h3 className="text-base font-semibold text-white mt-0.5">
                          {res.teamName} <span className="text-slate-400 font-normal">({res.ffIgn})</span>
                        </h3>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setViewingProof({
                            id: res.resultProofId,
                            title: `Match Result · ${res.teamName}`,
                            subtitle: `Claimed Rank #${res.rankPosition} · ${res.kills} Kills`,
                          })
                        }
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#0B0F19] hover:bg-[#1A2338] border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 self-start"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#F59E0B]" aria-hidden="true" />
                        Inspect Screenshot
                      </button>
                    </div>

                    {/* Score & Verify Controls */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
                      <div className="space-y-1">
                        <label className="block text-[11px] text-slate-400">Official Rank #</label>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={draft.rank}
                          onChange={(e) =>
                            setResultDrafts((prev) => ({
                              ...prev,
                              [res.id]: { ...draft, rank: e.target.value },
                            }))
                          }
                          className="w-full h-10 px-3 rounded-lg bg-[#0B0F19] border border-slate-700 text-sm font-mono text-white"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] text-slate-400">Official Kills</label>
                        <input
                          type="number"
                          min={0}
                          max={99}
                          value={draft.kills}
                          onChange={(e) =>
                            setResultDrafts((prev) => ({
                              ...prev,
                              [res.id]: { ...draft, kills: e.target.value },
                            }))
                          }
                          className="w-full h-10 px-3 rounded-lg bg-[#0B0F19] border border-slate-700 text-sm font-mono text-white"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] text-slate-400">Auto Points</div>
                        <div className="h-10 px-3 rounded-lg bg-[#0B0F19]/60 border border-slate-800 flex items-center font-mono text-sm text-white">
                          {previewPts.totalPoints} pts
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] text-slate-400">Auto Prize</div>
                        <div className="h-10 px-3 rounded-lg bg-[#0B0F19]/60 border border-slate-800 flex items-center font-mono text-sm font-semibold text-[#F59E0B]">
                          {formatInr(previewPrize)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 col-span-2 sm:col-span-1">
                        <button
                          type="button"
                          disabled={busyId === res.id}
                          onClick={() => handleVerifyResult(res, 'verified')}
                          className="flex-1 h-10 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-60"
                        >
                          Verify
                        </button>
                        {res.verificationStatus === 'pending' && (
                          <button
                            type="button"
                            disabled={busyId === res.id}
                            onClick={() => handleVerifyResult(res, 'rejected')}
                            className="h-10 px-3 rounded-xl bg-rose-950/60 hover:bg-rose-900 border border-rose-800/70 text-rose-200 text-xs font-semibold"
                          >
                            Reject
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Payout Settlement Row */}
                    {res.verificationStatus === 'verified' && res.prizeWon > 0 && (
                      <div className="pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        {res.payoutStatus === 'paid' ? (
                          <div className="text-xs text-emerald-400 font-mono">
                            Paid {formatInr(res.prizeWon)} · Ref: {res.payoutReference}
                          </div>
                        ) : (
                          <>
                            <input
                              type="text"
                              placeholder="Enter UPI payout UTR / reference"
                              value={draft.payoutRef}
                              onChange={(e) =>
                                setResultDrafts((prev) => ({
                                  ...prev,
                                  [res.id]: { ...draft, payoutRef: e.target.value },
                                }))
                              }
                              className="flex-1 h-10 px-3 rounded-lg bg-[#0B0F19] border border-slate-700 text-xs font-mono text-white"
                            />
                            <button
                              type="button"
                              disabled={busyId === res.id}
                              onClick={() => handleMarkPaid(res)}
                              className="h-10 px-4 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                            >
                              Mark Paid ({formatInr(res.prizeWon)})
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Android APK Release Manager */}
      {activeTab === 'apk' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveApkConfig}
            className="lg:col-span-7 bg-[#131A2A] border border-slate-800 rounded-2xl p-6 space-y-5"
          >
            <div>
              <h2 className="font-display text-2xl font-bold tracking-wide text-white">
                Android APK Download Link
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Paste the direct HTTPS download link to your signed <code className="font-mono">MatrixArena.apk</code>.
                Android visitors will download this APK directly, while iPhone visitors automatically
                get the Safari Add to Home Screen flow.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="apk-url" className="block text-sm font-medium text-slate-200">
                Direct Signed APK URL (HTTPS)
              </label>
              <input
                id="apk-url"
                type="url"
                value={apkUrlInput}
                onChange={(e) => setApkUrlInput(e.target.value)}
                placeholder="https://github.com/your-org/matrix-arena/releases/download/v1.0.0/MatrixArena.apk"
                className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm font-mono text-white placeholder:text-slate-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="apk-version" className="block text-sm font-medium text-slate-200">
                  Version Name
                </label>
                <input
                  id="apk-version"
                  type="text"
                  required
                  maxLength={32}
                  value={apkVersionInput}
                  onChange={(e) => setApkVersionInput(e.target.value)}
                  placeholder="1.0.0"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm font-mono text-white"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="apk-size" className="block text-sm font-medium text-slate-200">
                  File Size Label
                </label>
                <input
                  id="apk-size"
                  type="text"
                  maxLength={24}
                  value={apkSizeInput}
                  onChange={(e) => setApkSizeInput(e.target.value)}
                  placeholder="4.5 MB"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm font-mono text-white"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="apk-notes" className="block text-sm font-medium text-slate-200">
                Release Notes
              </label>
              <textarea
                id="apk-notes"
                rows={3}
                maxLength={500}
                value={apkNotesInput}
                onChange={(e) => setApkNotesInput(e.target.value)}
                className="w-full p-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm text-white"
              />
            </div>

            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={requireApkGate}
                onChange={(e) => setRequireApkGate(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-[#FF5E1A]"
              />
              <span className="text-sm text-slate-200 leading-snug">
                Require Android browser users to download APK before Login (once opened inside the
                installed APK, login opens directly; iPhone stays on Add to Home Screen)
              </span>
            </label>

            <button
              type="submit"
              disabled={apkSaving}
              className="inline-flex items-center gap-2 min-h-[46px] px-6 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold disabled:opacity-60"
            >
              {apkSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              Save APK Distribution Settings
            </button>
          </form>

          <aside className="lg:col-span-5 bg-[#131A2A] border border-slate-800 rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold tracking-wide text-white">
              Auto-Build MatrixArena.apk on GitHub
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              This project already includes an Android TWA project (
              <code className="font-mono text-slate-200">android-apk/</code>) and a GitHub Actions
              workflow that automatically builds and publishes a signed{' '}
              <code className="font-mono text-amber-400">MatrixArena.apk</code>:
            </p>
            <ol className="space-y-3 text-xs text-slate-300 leading-relaxed">
              <li>
                <strong className="text-white">1.</strong> Push this project to a public GitHub
                repository (<code className="font-mono">main</code> branch).
              </li>
              <li>
                <strong className="text-white">2.</strong> Open the repository&apos;s{' '}
                <strong className="text-[#F59E0B]">Actions</strong> tab and wait ~90 seconds for{' '}
                <strong>Build &amp; Release Matrix Arena Android APK</strong> to turn green.
              </li>
              <li>
                <strong className="text-white">3.</strong> Open <strong>Releases → latest</strong>{' '}
                to download <code className="font-mono text-amber-400">MatrixArena.apk</code> or
                copy its permanent direct download link:
                <div className="mt-1.5 p-2 rounded-lg bg-[#0B0F19] border border-slate-800 font-mono text-[11px] text-slate-200 break-all">
                  https://github.com/YOUR_USER/YOUR_REPO/releases/latest/download/MatrixArena.apk
                </div>
              </li>
              <li>
                <strong className="text-white">4.</strong> Paste that HTTPS URL in the form on the
                left and click <strong>Save</strong>. Every Android player immediately gets direct
                APK downloads.
              </li>
            </ol>
          </aside>
        </div>
      )}

      {/* Modals */}
      {editingTournament !== undefined && (
        <TournamentFormModal
          tournament={editingTournament}
          onClose={() => setEditingTournament(undefined)}
        />
      )}

      <ProofViewerModal
        proofId={viewingProof?.id ?? null}
        title={viewingProof?.title ?? ''}
        subtitle={viewingProof?.subtitle}
        onClose={() => setViewingProof(null)}
      />

      {rejectingReg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-modal-title"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmReject}
            className="max-w-md w-full bg-[#131A2A] border border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <h2
              id="reject-modal-title"
              className="font-display text-2xl font-bold text-white"
            >
              Reject Registration
            </h2>
            <p className="text-xs text-slate-400">
              Provide a clear reason for <strong>{rejectingReg.teamName}</strong> (UTR:{' '}
              {rejectingReg.utrNumber}).
            </p>
            <textarea
              rows={3}
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Payment amount did not match entry fee or UTR could not be verified."
              className="w-full p-3 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm text-white"
            />
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setRejectingReg(null)}
                className="px-4 py-2 rounded-xl bg-[#0B0F19] border border-slate-700 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === rejectingReg.id}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
              >
                Confirm Rejection
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
