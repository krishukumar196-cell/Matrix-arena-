import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bot,
  Camera,
  CheckCircle2,
  ChevronRight,
  Coins,
  Headphones,
  Loader2,
  LogOut,
  Mic,
  Pencil,
  Plus,
  Save,
  ScrollText,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { usePlayerConfig } from '../hooks/usePlayerConfig';
import { useWalletBalance } from '../hooks/useWallet';
import { useNotifications } from '../hooks/useNotifications';
import { extractFriendlyError } from '../lib/firebase';
import { compressAvatarImage } from '../lib/imageCompress';
import { formatPoints } from '../lib/wallet';
import {
  validateFfUid,
  validateIgn,
  validatePhone,
  validateUpiId,
} from '../lib/validation';
import { EditAppSection } from '../components/EditAppSection';

export function ProfilePage() {
  const {
    user,
    profile,
    loading,
    profileComplete,
    updateUserProfile,
    updateUserAvatar,
    logout,
  } = useAuth();
  const { customization } = usePlayerConfig();
  const { balance, loading: balanceLoading } = useWalletBalance();
  const { unreadCount } = useNotifications();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [ffIgn, setFfIgn] = useState('');
  const [ffUid, setFfUid] = useState('');
  const [phone, setPhone] = useState('');
  const [payoutUpi, setPayoutUpi] = useState('');

  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarNotice, setAvatarNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [avatarImgFailed, setAvatarImgFailed] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const initializedEditModeRef = useRef(false);

  const activeAvatarSrc = profile?.avatarDataUrl || user?.photoURL || '';
  const playerInitial = (profile?.ffIgn || profile?.fullName || user?.email || 'P')
    .trim()
    .charAt(0)
    .toUpperCase();

  useEffect(() => {
    setAvatarImgFailed(false);
  }, [activeAvatarSrc]);

  useEffect(() => {
    initializedEditModeRef.current = false;
    setSavedNotice(false);
    setError(null);
  }, [user?.uid]);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName || '');
      setFfIgn(profile.ffIgn || '');
      setFfUid(profile.ffUid || '');
      setPhone(profile.phone || '');
      setPayoutUpi(profile.payoutUpi || '');
      if (!initializedEditModeRef.current) {
        initializedEditModeRef.current = true;
        setIsEditing(!profileComplete);
      }
    } else if (user) {
      setFullName(user.displayName || '');
      if (!initializedEditModeRef.current) {
        initializedEditModeRef.current = true;
        setIsEditing(true);
      }
    }
  }, [profile, user, profileComplete]);

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto py-16 flex justify-center">
        <Loader2 className="w-7 h-7 text-accent animate-spin" aria-label="Loading profile" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-lg mx-auto py-12 text-center bg-[#11141B] border border-[#242A37] rounded-2xl p-8 space-y-4">
        <div className="w-20 h-20 mx-auto rounded-full bg-black border-2 border-accent shadow-[0_0_24px_rgba(var(--matrix-accent-rgb),0.3)] flex items-center justify-center overflow-hidden p-0.5">
          <img
            src={customization.logoUrl}
            alt={customization.appName}
            className="w-full h-full object-contain rounded-full"
          />
        </div>
        <h1 className="font-display text-3xl font-bold text-white">Sign In Required</h1>
        <p className="text-sm text-slate-400">
          Sign in to configure your Free Fire IGN, UID, and UPI payout ID.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/auth"
            state={{ from: '/profile' }}
            className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl bg-accent hover:brightness-110 text-on-accent text-sm font-bold transition-colors"
          >
            Sign In
          </Link>
          <Link
            to="/assistant"
            state={{ from: '/profile' }}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0C0E13] hover:bg-[#1B202B] border border-[#31394A] text-accent text-sm font-semibold transition-colors"
          >
            <Bot className="w-4 h-4" aria-hidden="true" />
            Matrix Assistant
          </Link>
          <Link
            to="/help"
            state={{ from: '/profile' }}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0C0E13] hover:bg-[#1B202B] border border-[#31394A] text-slate-200 hover:text-accent text-sm font-semibold transition-colors"
          >
            <Headphones className="w-4 h-4 text-accent" aria-hidden="true" />
            Help
          </Link>
        </div>
        <div className="pt-2 text-left">
          <EditAppSection />
        </div>
      </div>
    );
  }

  const handleStartEdit = () => {
    setError(null);
    setSavedNotice(false);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setError(null);
    setSavedNotice(false);
    if (profile) {
      setFullName(profile.fullName || '');
      setFfIgn(profile.ffIgn || '');
      setFfUid(profile.ffUid || '');
      setPhone(profile.phone || '');
      setPayoutUpi(profile.payoutUpi || '');
    }
    setIsEditing(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEditing) return;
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
      setIsEditing(false);
    } catch (err) {
      setError(extractFriendlyError(err, 'Failed to save profile.'));
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setAvatarNotice(null);
    setAvatarBusy(true);
    try {
      const compressed = await compressAvatarImage(file);
      await updateUserAvatar(compressed.dataUrl);
      setAvatarImgFailed(false);
      setAvatarNotice('Profile photo updated.');
    } catch (err) {
      setError(extractFriendlyError(err, 'Could not update profile photo.'));
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setError(null);
    setAvatarNotice(null);
    setAvatarBusy(true);
    try {
      await updateUserAvatar('');
      setAvatarNotice('Custom profile photo removed.');
    } catch (err) {
      setError(extractFriendlyError(err, 'Could not remove profile photo.'));
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="bg-[#10131A] border border-[#222938] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="relative shrink-0">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarSelected}
              className="hidden"
              aria-label="Upload custom profile picture"
            />
            <button
              type="button"
              disabled={avatarBusy}
              onClick={() => avatarInputRef.current?.click()}
              aria-label="Change profile picture"
              className="group relative w-18 h-18 rounded-2xl bg-[#0C0E13] border-2 border-accent shadow-[0_0_20px_rgba(var(--matrix-accent-rgb),0.22)] flex items-center justify-center overflow-hidden disabled:opacity-60"
            >
              {activeAvatarSrc && !avatarImgFailed ? (
                <img
                  src={activeAvatarSrc}
                  alt={profile?.ffIgn || profile?.fullName || 'Player profile picture'}
                  onError={() => setAvatarImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : playerInitial ? (
                <span className="font-display text-2xl font-bold text-accent">
                  {playerInitial}
                </span>
              ) : (
                <UserRound className="w-8 h-8 text-accent" aria-hidden="true" />
              )}
              <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <Camera className="w-5 h-5 text-accent" aria-hidden="true" />
              </span>
            </button>
            <button
              type="button"
              disabled={avatarBusy}
              onClick={() => avatarInputRef.current?.click()}
              aria-label="Pick profile photo from gallery"
              className="absolute -bottom-1 -right-1 w-7 h-7 rounded-lg bg-accent hover:brightness-110 text-on-accent border-2 border-[#10131A] flex items-center justify-center shadow-md transition-transform active:scale-95 disabled:opacity-60"
            >
              {avatarBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-2xl md:text-3xl font-bold tracking-wide text-white truncate">
              {profile?.ffIgn || profile?.fullName || 'Player'}
            </h1>
            <p className="text-xs text-slate-400 mt-0.5 truncate">{user.email}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => avatarInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-accent hover:text-accent-bright transition-colors disabled:opacity-60"
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                {profile?.avatarDataUrl ? 'Change Photo' : 'Add Your Photo'}
              </button>
              {profile?.avatarDataUrl && (
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={handleRemoveAvatar}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-rose-300 transition-colors disabled:opacity-60"
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                  Remove
                </button>
              )}
            </div>
            {avatarNotice && (
              <p className="mt-1 text-[11px] font-medium text-emerald-300">{avatarNotice}</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-[#0A0C10] hover:bg-rose-950/60 border border-[#2A3242] hover:border-rose-800/70 text-sm font-medium text-slate-300 hover:text-accent-bright transition-colors"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Live Wallet Points Banner */}
      <div className="bg-[#10131A] border border-[#222938] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent/10 border border-accent/30 flex items-center justify-center shrink-0">
            <Coins className="w-5 h-5 text-accent" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs text-slate-400">Wallet</p>
            <p className="font-display text-2xl font-bold text-white tabular-nums leading-tight">
              {balanceLoading ? '...' : `${formatPoints(balance)} Pts`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/payouts"
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[#0C0E13] hover:bg-slate-800 border border-[#2E3646] text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap"
          >
            Payouts
          </Link>
          <Link
            to="/wallet"
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-accent hover:brightness-110 text-on-accent text-xs font-bold transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add Points
          </Link>
        </div>
      </div>

      {!profileComplete && (
        <div className="rounded-xl bg-amber-950/40 border border-amber-800/60 px-4 py-3 text-xs text-amber-200">
          Complete IGN, UID, phone &amp; UPI ID to join matches.
        </div>
      )}

      <form
        onSubmit={handleSave}
        noValidate
        className="bg-[#10131A] border border-[#222938] rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center justify-between gap-3 pb-1 border-b border-[#1D2330]">
          <div>
            <h2 className="font-display text-lg font-bold tracking-wide text-white uppercase">
              Player Details
            </h2>
            <p className="text-[11px] text-slate-400">
              {isEditing
                ? 'Update your details and tap Save to confirm.'
                : 'Your verified Free Fire & payout information.'}
            </p>
          </div>

          {!isEditing && (
            <button
              type="button"
              onClick={handleStartEdit}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-[#171C26] hover:bg-[#1F2633] border border-[#2E3646] hover:border-accent/60 text-xs font-semibold text-accent whitespace-nowrap transition-colors shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              Edit Profile
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="profile-fullname" className="block text-sm font-medium text-slate-200">
            Full Name
          </label>
          <input
            id="profile-fullname"
            type="text"
            value={fullName}
            readOnly={!isEditing}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Your full name"
            className={`w-full h-11 px-3.5 rounded-xl border text-sm focus:outline-none transition-colors ${
              isEditing
                ? 'bg-[#0C0E13] border-[#2E3646] focus:border-accent text-white'
                : 'bg-[#0C0E13]/65 border-[#1E2430] text-slate-200 cursor-default'
            }`}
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
              readOnly={!isEditing}
              onChange={(e) => setFfIgn(e.target.value)}
              placeholder="e.g. IND_BLAZE"
              className={`w-full h-11 px-3.5 rounded-xl border text-sm focus:outline-none transition-colors ${
                isEditing
                  ? 'bg-[#0C0E13] border-[#2E3646] focus:border-accent text-white'
                  : 'bg-[#0C0E13]/65 border-[#1E2430] text-slate-200 cursor-default'
              }`}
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
              readOnly={!isEditing}
              onChange={(e) => setFfUid(e.target.value.replace(/\D/g, ''))}
              placeholder="1948273645"
              className={`w-full h-11 px-3.5 rounded-xl border text-sm font-mono tabular-nums focus:outline-none transition-colors ${
                isEditing
                  ? 'bg-[#0C0E13] border-[#2E3646] focus:border-accent text-white'
                  : 'bg-[#0C0E13]/65 border-[#1E2430] text-slate-200 cursor-default'
              }`}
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
              readOnly={!isEditing}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="9876543210"
              className={`w-full h-11 px-3.5 rounded-xl border text-sm font-mono tabular-nums focus:outline-none transition-colors ${
                isEditing
                  ? 'bg-[#0C0E13] border-[#2E3646] focus:border-accent text-white'
                  : 'bg-[#0C0E13]/65 border-[#1E2430] text-slate-200 cursor-default'
              }`}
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
              readOnly={!isEditing}
              onChange={(e) => setPayoutUpi(e.target.value)}
              placeholder="player@okicici"
              className={`w-full h-11 px-3.5 rounded-xl border text-sm font-mono focus:outline-none transition-colors ${
                isEditing
                  ? 'bg-[#0C0E13] border-[#2E3646] focus:border-accent text-white'
                  : 'bg-[#0C0E13]/65 border-[#1E2430] text-slate-200 cursor-default'
              }`}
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
            Profile saved.
          </div>
        )}

        {isEditing && (
          <div className="flex items-center justify-end gap-2.5 pt-2">
            {profileComplete && (
              <button
                type="button"
                disabled={saving}
                onClick={handleCancelEdit}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#0C0E13] hover:bg-[#171C26] border border-[#2E3646] text-sm font-semibold text-slate-300 transition-colors disabled:opacity-60"
              >
                <X className="w-4 h-4" aria-hidden="true" />
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 rounded-xl bg-accent hover:brightness-110 text-on-accent text-sm font-bold transition-colors disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-4 h-4" aria-hidden="true" />
              )}
              Save
            </button>
          </div>
        )}
      </form>

      {/* Compact Notifications Shortcut */}
      <Link
        to="/notifications"
        className="bg-[#10131A] border border-[#222938] hover:border-accent/50 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-2.5 transition-colors group"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#171C26] border border-[#2C3446] flex items-center justify-center text-accent shrink-0">
            <Bell className="w-4 h-4" aria-hidden="true" />
          </div>
          <span className="text-sm font-bold text-white group-hover:text-accent transition-colors truncate">
            Notifications
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {unreadCount > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-accent text-on-accent text-[11px] font-mono font-bold">
              {unreadCount}
            </span>
          )}
          <ChevronRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
        </div>
      </Link>

      {/* Compact Matrix Assistant Shortcut */}
      <div className="bg-[#10131A] border border-[#222938] hover:border-accent/50 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-2.5 transition-colors">
        <Link
          to="/assistant"
          state={{ from: '/profile' }}
          className="flex-1 min-w-0 flex items-center gap-3 py-0.5 group"
        >
          <div className="w-10 h-10 rounded-xl bg-accent flex items-center justify-center text-on-accent font-bold shrink-0">
            <Bot className="w-4 h-4" aria-hidden="true" />
          </div>
          <span className="text-sm font-bold text-white group-hover:text-accent transition-colors truncate">
            Matrix Assistant
          </span>
        </Link>

        <div className="flex items-center gap-1.5 shrink-0">
          <Link
            to="/assistant?voice=1"
            state={{ from: '/profile' }}
            aria-label="Open Matrix Assistant with Voice Mic"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#171C26] hover:bg-[#212836] border border-[#2C3446] flex items-center justify-center text-accent transition-colors"
          >
            <Mic className="w-4 h-4" aria-hidden="true" />
          </Link>
          <Link
            to="/assistant"
            state={{ from: '/profile' }}
            aria-label="Open Matrix Assistant"
            className="min-w-[40px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white transition-colors"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Terms & Conditions Folder Shortcut */}
      <Link
        to="/terms"
        className="bg-[#10131A] border border-[#222938] hover:border-accent/50 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-2.5 transition-colors group"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#171C26] border border-[#2C3446] flex items-center justify-center text-accent shrink-0">
            <ScrollText className="w-4 h-4" aria-hidden="true" />
          </div>
          <span className="text-sm font-bold text-white group-hover:text-accent transition-colors truncate">
            Terms &amp; Conditions
          </span>
        </div>
        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
      </Link>

      {/* Help & Support Folder Bar */}
      <Link
        to="/help"
        className="bg-[#10131A] border border-[#222938] hover:border-accent/50 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-2.5 transition-colors group"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-accent/12 border border-accent/35 flex items-center justify-center text-accent shrink-0">
            <Headphones className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <span className="block text-sm font-bold text-white group-hover:text-accent transition-colors truncate">
              Help
            </span>
            <span className="block text-[11px] text-slate-400 truncate">
              WhatsApp &amp; Telegram Support
            </span>
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
      </Link>

      {/* Edit App Theme Customization (Very Bottom) */}
      <EditAppSection />
    </div>
  );
}
