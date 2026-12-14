import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Coins, Loader2, LogOut, Plus, Save, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useWalletBalance } from '../hooks/useWallet';
import { extractFriendlyError } from '../lib/firebase';
import { formatPoints } from '../lib/wallet';
import {
  validateFfUid,
  validateIgn,
  validatePhone,
  validateUpiId,
} from '../lib/validation';
import { PWAInstallButton } from '../components/PWAInstallButton';

export function ProfilePage() {
  const { user, profile, loading, isAdmin, profileComplete, updateUserProfile, logout } = useAuth();
  const { balance, loading: balanceLoading } = useWalletBalance();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [ffIgn, setFfIgn] = useState('');
  const [ffUid, setFfUid] = useState('');
  const [phone, setPhone] = useState('');
  const [payoutUpi, setPayoutUpi] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName || '');
      setFfIgn(profile.ffIgn || '');
      setFfUid(profile.ffUid || '');
      setPhone(profile.phone || '');
      setPayoutUpi(profile.payoutUpi || '');
    } else if (user) {
      setFullName(user.displayName || '');
    }
  }, [profile, user]);

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto py-16 flex justify-center">
        <Loader2 className="w-7 h-7 text-[#FF5E1A] animate-spin" aria-label="Loading profile" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-lg mx-auto py-12 text-center bg-[#131A2A] border border-slate-800 rounded-2xl p-8 space-y-4">
        <h1 className="font-display text-3xl font-bold text-white">Sign In Required</h1>
        <p className="text-sm text-slate-400">
          Sign in to configure your Free Fire IGN, UID, and UPI payout ID.
        </p>
        <Link
          to="/auth"
          state={{ from: '/profile' }}
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold transition-colors"
        >
          Sign In
        </Link>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);

    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    const ignErr = validateIgn(ffIgn);
    if (ignErr) return setError(ignErr);
    const uidErr = validateFfUid(ffUid);
    if (uidErr) return setError(uidErr);
    const phoneErr = validatePhone(phone);
    if (phoneErr) return setError(phoneErr);
    const upiErr = validateUpiId(payoutUpi);
    if (upiErr) return setError(upiErr);

    setSaving(true);
    try {
      await updateUserProfile({ fullName, ffIgn, ffUid, phone, payoutUpi });
      setSavedNotice(true);
    } catch (err) {
      setError(extractFriendlyError(err, 'Failed to save profile.'));
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-wide text-white">
            Competitor Profile
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {user.email} · {isAdmin ? 'Administrator' : 'Player'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <PWAInstallButton variant="compact" />
          {isAdmin && (
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1A2338] hover:bg-slate-700 border border-slate-700 text-sm font-medium text-amber-400 transition-colors"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              Admin Panel
            </Link>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#131A2A] hover:bg-rose-950/60 border border-slate-800 hover:border-rose-800/70 text-sm font-medium text-slate-300 hover:text-rose-200 transition-colors"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Live Wallet Points Banner */}
      <div className="bg-[#131A2A] border border-amber-500/30 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/25 flex items-center justify-center shrink-0">
            <Coins className="w-5 h-5 text-[#F59E0B]" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-400">Wallet Points Balance</p>
            <p className="font-display text-2xl font-bold text-white tabular-nums leading-tight">
              {balanceLoading ? '...' : `${formatPoints(balance)} Pts`}
            </p>
          </div>
        </div>
        <Link
          to="/wallet"
          className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add Points
        </Link>
      </div>

      {!profileComplete && (
        <div className="rounded-xl bg-amber-950/40 border border-amber-800/60 px-4 py-3.5 text-sm text-amber-200">
          Complete your Free Fire IGN, 8–12 digit UID, phone number, and payout UPI ID below to
          book tournament slots and receive prize money.
        </div>
      )}

      <form
        onSubmit={handleSave}
        noValidate
        className="bg-[#131A2A] border border-slate-800 rounded-2xl p-6 space-y-5"
      >
        <div className="space-y-1.5">
          <label htmlFor="profile-fullname" className="block text-sm font-medium text-slate-200">
            Full Name
          </label>
          <input
            id="profile-fullname"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Your full name"
            className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm text-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="profile-ign" className="block text-sm font-medium text-slate-200">
              Free Fire In-Game Name (IGN)
            </label>
            <input
              id="profile-ign"
              type="text"
              value={ffIgn}
              onChange={(e) => setFfIgn(e.target.value)}
              placeholder="e.g. IND_BLAZE"
              className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profile-uid" className="block text-sm font-medium text-slate-200">
              Free Fire UID (8–12 digits)
            </label>
            <input
              id="profile-uid"
              type="text"
              inputMode="numeric"
              maxLength={12}
              value={ffUid}
              onChange={(e) => setFfUid(e.target.value.replace(/\D/g, ''))}
              placeholder="1948273645"
              className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm font-mono tabular-nums text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="profile-phone" className="block text-sm font-medium text-slate-200">
              Phone / WhatsApp
            </label>
            <input
              id="profile-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="9876543210"
              className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm font-mono tabular-nums text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profile-upi" className="block text-sm font-medium text-slate-200">
              Prize Payout UPI ID
            </label>
            <input
              id="profile-upi"
              type="text"
              value={payoutUpi}
              onChange={(e) => setPayoutUpi(e.target.value)}
              placeholder="player@okicici"
              className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm font-mono text-white"
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-950/50 border border-rose-800/70 px-4 py-3 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        {savedNotice && (
          <div className="rounded-xl bg-emerald-950/50 border border-emerald-800/60 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            Profile saved successfully. You are ready to compete.
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold transition-colors disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="w-4 h-4" aria-hidden="true" />
            )}
            Save Profile
          </button>
        </div>
      </form>
    </div>
  );
}
