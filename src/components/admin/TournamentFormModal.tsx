import React, { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { adminSaveTournament } from '../../lib/tournamentService';
import { extractFriendlyError } from '../../lib/firebase';
import { DEFAULT_PRIZE_BREAKDOWN, DEFAULT_SCORING_RULES } from '../../lib/scoring';
import { validateUpiId } from '../../lib/validation';
import type { CompressedImageResult } from '../../lib/imageCompress';
import { ImageUploader } from '../ImageUploader';
import type {
  FreeFireMap,
  Tournament,
  TournamentMode,
  TournamentStatus,
} from '../../types/models';

interface TournamentFormModalProps {
  tournament: Tournament | null;
  onClose: () => void;
}

function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function TournamentFormModal({ tournament, onClose }: TournamentFormModalProps) {
  const defaultStart = tournament?.startTime
    ? tournament.startTime.toDate()
    : new Date(Date.now() + 2 * 60 * 60 * 1000);
  const defaultReveal = tournament?.revealAt
    ? tournament.revealAt.toDate()
    : new Date(defaultStart.getTime() - 15 * 60 * 1000);

  const [title, setTitle] = useState(tournament?.title ?? '');
  const [mode, setMode] = useState<TournamentMode>(tournament?.mode ?? 'BR_SQUAD');
  const [map, setMap] = useState<FreeFireMap>(tournament?.map ?? 'Bermuda');
  const [entryFee, setEntryFee] = useState(String(tournament?.entryFee ?? 50));
  const [prizePool, setPrizePool] = useState(String(tournament?.prizePool ?? 1000));
  const [perKillPrize, setPerKillPrize] = useState(String(tournament?.perKillPrize ?? 15));
  const [maxSlots, setMaxSlots] = useState(String(tournament?.maxSlots ?? 48));
  const [startTimeStr, setStartTimeStr] = useState(toDatetimeLocalValue(defaultStart));
  const [revealAtStr, setRevealAtStr] = useState(toDatetimeLocalValue(defaultReveal));
  const [status, setStatus] = useState<TournamentStatus>(tournament?.status ?? 'upcoming');
  const [upiId, setUpiId] = useState(tournament?.upiId ?? 'matrixarena@okaxis');
  const [qrUpload, setQrUpload] = useState<CompressedImageResult | null>(null);
  const [rules, setRules] = useState(
    tournament?.rules ??
      '1. Mobile players only — no emulators or triggers.\n2. Join the custom room with your registered Free Fire UID at least 5 minutes before match start.\n3. Upload your end-of-match scoreboard screenshot within 20 minutes after Booyah.',
  );

  // Prize Breakdown (1st, 2nd, 3rd)
  const [prize1, setPrize1] = useState(
    String(tournament?.prizeBreakdown?.['1st'] ?? DEFAULT_PRIZE_BREAKDOWN['1st']),
  );
  const [prize2, setPrize2] = useState(
    String(tournament?.prizeBreakdown?.['2nd'] ?? DEFAULT_PRIZE_BREAKDOWN['2nd']),
  );
  const [prize3, setPrize3] = useState(
    String(tournament?.prizeBreakdown?.['3rd'] ?? DEFAULT_PRIZE_BREAKDOWN['3rd']),
  );

  // Scoring rules
  const [killPts, setKillPts] = useState(
    String(tournament?.scoringRules?.kill ?? DEFAULT_SCORING_RULES.kill),
  );
  const [p1, setP1] = useState(
    String(tournament?.scoringRules?.placement?.['1'] ?? DEFAULT_SCORING_RULES.placement['1']),
  );
  const [p2, setP2] = useState(
    String(tournament?.scoringRules?.placement?.['2'] ?? DEFAULT_SCORING_RULES.placement['2']),
  );
  const [p3, setP3] = useState(
    String(tournament?.scoringRules?.placement?.['3'] ?? DEFAULT_SCORING_RULES.placement['3']),
  );
  const [p4, setP4] = useState(
    String(tournament?.scoringRules?.placement?.['4'] ?? DEFAULT_SCORING_RULES.placement['4']),
  );
  const [p5, setP5] = useState(
    String(tournament?.scoringRules?.placement?.['5'] ?? DEFAULT_SCORING_RULES.placement['5']),
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleStartTimeChange = (val: string) => {
    setStartTimeStr(val);
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime()) && !tournament) {
      setRevealAtStr(toDatetimeLocalValue(new Date(parsed.getTime() - 15 * 60 * 1000)));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (title.trim().length < 3) return setError('Tournament title must be at least 3 characters.');
    const upiErr = validateUpiId(upiId);
    if (upiErr) return setError(upiErr);

    const startDate = new Date(startTimeStr);
    const revealDate = new Date(revealAtStr);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(revealDate.getTime())) {
      return setError('Enter valid Start Time and Room Reveal timestamps.');
    }

    const slotsNum = Number(maxSlots);
    if (!Number.isInteger(slotsNum) || slotsNum < 2 || slotsNum > 100) {
      return setError('Max slots must be a whole number between 2 and 100.');
    }

    setSaving(true);
    try {
      await adminSaveTournament({
        id: tournament?.id,
        title,
        mode,
        map,
        entryFee: Number(entryFee) || 0,
        prizePool: Number(prizePool) || 0,
        perKillPrize: Number(perKillPrize) || 0,
        prizeBreakdown: {
          '1st': Math.max(0, Number(prize1) || 0),
          '2nd': Math.max(0, Number(prize2) || 0),
          '3rd': Math.max(0, Number(prize3) || 0),
        },
        scoringRules: {
          kill: Math.max(0, Number(killPts) || 0),
          placement: {
            '1': Math.max(0, Number(p1) || 0),
            '2': Math.max(0, Number(p2) || 0),
            '3': Math.max(0, Number(p3) || 0),
            '4': Math.max(0, Number(p4) || 0),
            '5': Math.max(0, Number(p5) || 0),
          },
        },
        maxSlots: slotsNum,
        startTime: startDate,
        revealAt: revealDate,
        status,
        rules,
        upiId,
        upiQrDataUrl: qrUpload?.dataUrl ?? tournament?.upiQrDataUrl ?? '',
      });
      onClose();
    } catch (err) {
      setError(extractFriendlyError(err, 'Failed to save tournament.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tournament-form-title"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-2xl bg-[#131A2A] border border-slate-800 rounded-t-3xl sm:rounded-2xl max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 z-10 bg-[#131A2A] px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <h2
            id="tournament-form-title"
            className="font-display text-2xl font-bold tracking-wide text-white"
          >
            {tournament ? 'Edit Tournament' : 'Create New Tournament'}
          </h2>
          <button
            type="button"
            aria-label="Close tournament modal"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-[#1A2338]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="t-title" className="block text-sm font-medium text-slate-200">
              Tournament Title
            </label>
            <input
              id="t-title"
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Bermuda Night Cup #12"
              className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="t-mode" className="block text-sm font-medium text-slate-200">
                Mode
              </label>
              <select
                id="t-mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as TournamentMode)}
                className="w-full h-11 px-3 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm text-white"
              >
                <option value="BR_SOLO">BR Solo</option>
                <option value="BR_DUO">BR Duo</option>
                <option value="BR_SQUAD">BR Squad</option>
                <option value="CS_SQUAD">Clash Squad (4v4)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="t-map" className="block text-sm font-medium text-slate-200">
                Map
              </label>
              <select
                id="t-map"
                value={map}
                onChange={(e) => setMap(e.target.value as FreeFireMap)}
                className="w-full h-11 px-3 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm text-white"
              >
                <option value="Bermuda">Bermuda</option>
                <option value="Purgatory">Purgatory</option>
                <option value="Kalahari">Kalahari</option>
                <option value="Alpine">Alpine</option>
                <option value="Nextera">Nextera</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="t-status" className="block text-sm font-medium text-slate-200">
                Status
              </label>
              <select
                id="t-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TournamentStatus)}
                className="w-full h-11 px-3 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm text-white"
              >
                <option value="upcoming">Upcoming</option>
                <option value="live">Live</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label htmlFor="t-entry" className="block text-xs text-slate-400">
                Entry Fee (INR)
              </label>
              <input
                id="t-entry"
                type="number"
                min={0}
                value={entryFee}
                onChange={(e) => setEntryFee(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#0B0F19] border border-slate-700 text-sm font-mono text-white"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="t-pool" className="block text-xs text-slate-400">
                Prize Pool (INR)
              </label>
              <input
                id="t-pool"
                type="number"
                min={0}
                value={prizePool}
                onChange={(e) => setPrizePool(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#0B0F19] border border-slate-700 text-sm font-mono text-white"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="t-killprize" className="block text-xs text-slate-400">
                Per Kill (INR)
              </label>
              <input
                id="t-killprize"
                type="number"
                min={0}
                value={perKillPrize}
                onChange={(e) => setPerKillPrize(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#0B0F19] border border-slate-700 text-sm font-mono text-white"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="t-slots" className="block text-xs text-slate-400">
                Max Slots
              </label>
              <input
                id="t-slots"
                type="number"
                min={2}
                max={100}
                value={maxSlots}
                onChange={(e) => setMaxSlots(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#0B0F19] border border-slate-700 text-sm font-mono text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="t-start" className="block text-sm font-medium text-slate-200">
                Match Start Time
              </label>
              <input
                id="t-start"
                type="datetime-local"
                required
                value={startTimeStr}
                onChange={(e) => handleStartTimeChange(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm font-mono text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="t-reveal" className="block text-sm font-medium text-slate-200">
                Room Reveal Time (Default -15 min)
              </label>
              <input
                id="t-reveal"
                type="datetime-local"
                required
                value={revealAtStr}
                onChange={(e) => setRevealAtStr(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm font-mono text-white"
              />
            </div>
          </div>

          {/* Prize Breakdown */}
          <div className="space-y-2 pt-2 border-t border-slate-800">
            <div className="text-xs font-semibold text-slate-300">
              Placement Prize Breakdown (INR)
            </div>
            <div className="grid grid-cols-3 gap-3">
              {[
                ['1st Place', prize1, setPrize1],
                ['2nd Place', prize2, setPrize2],
                ['3rd Place', prize3, setPrize3],
              ].map(([label, val, setter]) => (
                <div key={String(label)} className="space-y-1">
                  <label className="block text-[11px] text-slate-400">{String(label)}</label>
                  <input
                    type="number"
                    min={0}
                    value={String(val)}
                    onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[#0B0F19] border border-slate-700 text-sm font-mono text-white"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Scoring Rules */}
          <div className="space-y-2 pt-2 border-t border-slate-800">
            <div className="text-xs font-semibold text-slate-300">Scoring Rules (Points)</div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {[
                ['Kill', killPts, setKillPts],
                ['#1', p1, setP1],
                ['#2', p2, setP2],
                ['#3', p3, setP3],
                ['#4', p4, setP4],
                ['#5', p5, setP5],
              ].map(([label, val, setter]) => (
                <div key={String(label)} className="space-y-1">
                  <label className="block text-[11px] text-slate-400">{String(label)}</label>
                  <input
                    type="number"
                    min={0}
                    value={String(val)}
                    onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#0B0F19] border border-slate-700 text-xs font-mono text-white"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* UPI ID & QR */}
          <div className="space-y-4 pt-2 border-t border-slate-800">
            <div className="space-y-1.5">
              <label htmlFor="t-upi" className="block text-sm font-medium text-slate-200">
                Organizer UPI ID
              </label>
              <input
                id="t-upi"
                type="text"
                required
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="organizer@okaxis"
                className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm font-mono text-white"
              />
            </div>

            <ImageUploader
              label="UPI QR Code Image (Optional)"
              helperText="Compressed client-side to stay lightweight inside Firestore."
              value={qrUpload}
              onChange={setQrUpload}
              existingPreviewUrl={tournament?.upiQrDataUrl || undefined}
              maxWidth={500}
              quality={0.7}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="t-rules" className="block text-sm font-medium text-slate-200">
              Tournament Rules
            </label>
            <textarea
              id="t-rules"
              rows={4}
              value={rules}
              onChange={(e) => setRules(e.target.value)}
              className="w-full p-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm text-white"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-950/50 border border-rose-800/70 px-4 py-3 text-xs text-rose-200"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-700 text-sm text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {tournament ? 'Save Changes' : 'Publish Tournament'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
