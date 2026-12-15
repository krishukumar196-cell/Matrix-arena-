import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, Bot, CheckCircle2, ChevronRight, Coins, Loader2, LogOut, Mic, Plus, Save, UserRound } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useWalletBalance } from '../hooks/useWallet';
import { useNotifications } from '../hooks/useNotifications';
import { extractFriendlyError } from '../lib/firebase';
import { formatPoints } from '../lib/wallet';
import { ARENA_ARTWORK } from '../lib/scoring';
import {
  validateFfUid,
  validateIgn,
  validatePhone,
  validateUpiId,
} from '../lib/validation';

export function ProfilePage() {
  const { user, profile, loading, profileComplete, updateUserProfile, logout } = useAuth();
  const { balance, loading: balanceLoading } = useWalletBalance();
  const { unreadCount } = useNotifications();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [ffIgn, setFfIgn] = useState('');
  const [ffUid, setFfUid] = useState('');
  const [phone, setPhone] = useState('');
  const [payoutUpi, setPayoutUpi] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [avatarImgFailed, setAvatarImgFailed] = useState(false);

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
        <Loader2 className="w-7 h-7 text-[#C6FF2E] animate-spin" aria-label="Loading profile" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-lg mx-auto py-12 text-center bg-[#11141B] border border-[#242A37] rounded-2xl p-8 space-y-4">
        <div className="w-20 h-20 mx-auto rounded-full bg-[#0E1117] border-2 border-[#C6FF2E] shadow-[0_0_24px_rgba(198,255,46,0.3)] flex items-center justify-center overflow-hidden">
          {!avatarImgFailed ? (
            <img
              src={ARENA_ARTWORK.playerAvatar}
              alt="Matrix Arena Esports Avatar"
              onError={() => setAvatarImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <UserRound className="w-9 h-9 text-[#C6FF2E]" aria-hidden="true" />
          )}
        </div>
        <h1 className="font-display text-3xl font-bold text-white">Sign In Required</h1>
        <p className="text-sm text-slate-400">
          Sign in to configure your Free Fire IGN, UID, and UPI payout ID.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/auth"
            state={{ from: '/profile' }}
            className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl bg-[#C6FF2E] hover:brightness-110 text-[#07080A] text-sm font-bold transition-colors"
          >
            Sign In
          </Link>
          <Link
            to="/assistant"
            state={{ from: '/profile' }}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0C0E13] hover:bg-[#1B202B] border border-[#31394A] text-[#C6FF2E] text-sm font-semibold transition-colors"
          >
            <Bot className="w-4 h-4" aria-hidden="true" />
            Matrix Assistant
          </Link>
        </div>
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
      <div className="bg-[#11141B] border border-[#242A37] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-16 h-16 rounded-full bg-[#0E1117] border-2 border-[#C6FF2E] shadow-[0_0_22px_rgba(198,255,46,0.3)] flex items-center justify-center overflow-hidden shrink-0">
            {!avatarImgFailed ? (
              <img
                src={ARENA_ARTWORK.playerAvatar}
                alt={profile?.ffIgn || profile?.fullName || 'Competitor Esports Logo'}
                onError={() => setAvatarImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <UserRound className="w-8 h-8 text-[#C6FF2E]" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-2xl md:text-3xl font-bold tracking-wide text-white truncate">
              {profile?.ffIgn || profile?.fullName || 'Competitor Profile'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5 truncate">
              {user.email} · Competitor
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[#0C0E13] hover:bg-rose-950/60 border border-[#2E3646] hover:border-rose-800/70 text-sm font-medium text-slate-300 hover:text-[#E3FF8A] transition-colors"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Live Wallet Points Banner */}
      <div className="bg-[#11141B] border border-amber-500/30 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/25 flex items-center justify-center shrink-0">
            <Coins className="w-5 h-5 text-[#C6FF2E]" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-400">Wallet Points Balance</p>
            <p className="font-display text-2xl font-bold text-white tabular-nums leading-tight">
              {balanceLoading ? '...' : `${formatPoints(balance)} Pts`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/payouts"
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#0C0E13] hover:bg-slate-800 border border-[#2E3646] text-slate-200 text-sm font-semibold transition-colors whitespace-nowrap"
          >
            My Payouts
          </Link>
          <Link
            to="/wallet"
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#C6FF2E] hover:brightness-110 text-[#07080A] text-sm font-bold transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add Points
          </Link>
        </div>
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
        className="bg-[#11141B] border border-[#242A37] rounded-2xl p-6 space-y-5"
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
            className="w-full h-11 px-3.5 rounded-xl bg-[#0C0E13] border border-[#2E3646] focus:border-[#C6FF2E] focus:outline-none text-sm text-white"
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
              className="w-full h-11 px-3.5 rounded-xl bg-[#0C0E13] border border-[#2E3646] focus:border-[#C6FF2E] focus:outline-none text-sm text-white"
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
              className="w-full h-11 px-3.5 rounded-xl bg-[#0C0E13] border border-[#2E3646] focus:border-[#C6FF2E] focus:outline-none text-sm font-mono tabular-nums text-white"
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
              className="w-full h-11 px-3.5 rounded-xl bg-[#0C0E13] border border-[#2E3646] focus:border-[#C6FF2E] focus:outline-none text-sm font-mono tabular-nums text-white"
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
              className="w-full h-11 px-3.5 rounded-xl bg-[#0C0E13] border border-[#2E3646] focus:border-[#C6FF2E] focus:outline-none text-sm font-mono text-white"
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
            className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 rounded-xl bg-[#C6FF2E] hover:brightness-110 text-[#07080A] text-sm font-bold transition-colors disabled:opacity-60"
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

      {/* Compact Notifications Shortcut */}
      <Link
        to="/notifications"
        className="bg-[#11141B] border border-[#242A37] hover:border-[#C6FF2E]/50 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors group"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-full bg-[#1F2532] border border-[#3B465B] flex items-center justify-center text-[#C6FF2E] shrink-0">
            <Bell className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-white group-hover:text-[#C6FF2E] transition-colors truncate">
              Notifications
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              Room ID alerts, wallet updates &amp; prizes
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {unreadCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-[#9BE814] text-[#07080A] text-[11px] font-mono font-bold">
              {unreadCount} new
            </span>
          )}
          <ChevronRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
        </div>
      </Link>

      {/* Compact Matrix Assistant Bar with Voice Mic */}
      <div className="bg-[#11141B] border border-[#352C66] hover:border-[#C6FF2E]/50 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors">
        <Link
          to="/assistant"
          state={{ from: '/profile' }}
          className="flex-1 min-w-0 flex items-center gap-3 py-0.5 group"
        >
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#C6FF2E] to-[#9BE814] flex items-center justify-center text-[#07080A] font-bold shadow-[0_4px_12px_rgba(198,255,46,0.28)] shrink-0">
            <Bot className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-white group-hover:text-[#C6FF2E] transition-colors truncate">
              Matrix Assistant
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              Ask balance, matches &amp; payouts
            </div>
          </div>
        </Link>

        <div className="flex items-center gap-1.5 shrink-0">
          <Link
            to="/assistant?voice=1"
            state={{ from: '/profile' }}
            aria-label="Open Matrix Assistant with Voice Mic"
            className="w-9 h-9 rounded-full bg-[#1F2532] hover:bg-[#31275A] border border-[#3B465B] flex items-center justify-center text-[#C6FF2E] transition-colors"
          >
            <Mic className="w-4 h-4" aria-hidden="true" />
          </Link>
          <Link
            to="/assistant"
            state={{ from: '/profile' }}
            aria-label="Open Matrix Assistant"
            className="w-8 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-white transition-colors"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
