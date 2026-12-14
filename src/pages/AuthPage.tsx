import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Download, Flame, Loader2, LogIn, Smartphone, UserPlus } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useAppDistribution } from '../hooks/useAppDistribution';
import { shouldGateAndroidBrowserLogin } from '../lib/distribution';
import { extractFriendlyError } from '../lib/firebase';
import {
  validateFfUid,
  validateIgn,
  validatePhone,
  validateUpiId,
} from '../lib/validation';
import { PWAInstallButton } from '../components/PWAInstallButton';

export function AuthPage() {
  const { signInWithEmail, signUpWithEmail, signInWithGoogle, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/';

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [ffIgn, setFfIgn] = useState('');
  const [ffUid, setFfUid] = useState('');
  const [phone, setPhone] = useState('');
  const [payoutUpi, setPayoutUpi] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bypassApkGate, setBypassApkGate] = useState(false);

  const { platform, isInstalled, apkConfig } = useAppDistribution();
  const showAndroidApkGate =
    !bypassApkGate &&
    shouldGateAndroidBrowserLogin({
      platform,
      isStandalone: isInstalled,
      apkUrl: apkConfig.apkUrl,
      requireApkOnAndroid: apkConfig.requireApkOnAndroid,
    });

  if (user) {
    return (
      <div className="max-w-md mx-auto py-12 text-center space-y-4">
        <h1 className="font-display text-3xl font-bold text-white">You are already signed in</h1>
        <p className="text-sm text-slate-400">
          Head to the tournament lobby or update your Free Fire profile details.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <Link
            to="/"
            className="px-5 py-2.5 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold transition-colors"
          >
            Go to Lobby
          </Link>
          <Link
            to="/profile"
            className="px-5 py-2.5 rounded-xl bg-[#131A2A] hover:bg-[#1A2338] border border-slate-800 text-slate-200 text-sm font-medium transition-colors"
          >
            My Profile
          </Link>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'signup') {
      if (fullName.trim().length < 2) {
        setError('Full name must be at least 2 characters.');
        return;
      }
      const ignErr = validateIgn(ffIgn);
      if (ignErr) {
        setError(ignErr);
        return;
      }
      const uidErr = validateFfUid(ffUid);
      if (uidErr) {
        setError(uidErr);
        return;
      }
      const phoneErr = validatePhone(phone);
      if (phoneErr) {
        setError(phoneErr);
        return;
      }
      const upiErr = validateUpiId(payoutUpi);
      if (upiErr) {
        setError(upiErr);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signInWithEmail(email, password);
      } else {
        await signUpWithEmail(email, password, {
          fullName,
          ffIgn,
          ffUid,
          phone,
          payoutUpi,
        });
      }
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(extractFriendlyError(err, 'Authentication failed. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(extractFriendlyError(err, 'Google Sign-In failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (showAndroidApkGate) {
    return (
      <div className="max-w-lg mx-auto py-4 md:py-8">
        <div className="bg-[#131A2A] border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[#FF5E1A] font-display text-lg font-bold tracking-wide">
              <Smartphone className="w-5 h-5" aria-hidden="true" />
              <span>ANDROID APP REQUIRED</span>
            </div>
            <h1 className="font-display text-3xl font-bold tracking-wide text-white">
              Download Matrix Arena APK to Sign In
            </h1>
            <p className="text-sm text-slate-400">
              Android players play inside the official Matrix Arena APK (v{apkConfig.versionName}
              {apkConfig.fileSizeMb ? ` · ${apkConfig.fileSizeMb}` : ''}). Download &amp; install
              the APK, then open it to log in and book slots.
            </p>
          </div>

          <a
            href={apkConfig.apkUrl}
            download="MatrixArena.apk"
            rel="noopener noreferrer"
            className="w-full min-h-[48px] rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Download MatrixArena.apk
          </a>

          <ol className="space-y-2 text-xs text-slate-300 bg-[#0B0F19] border border-slate-800 rounded-xl p-4">
            <li>
              <strong className="text-white">1.</strong> Tap{' '}
              <strong>Download MatrixArena.apk</strong> and install the file.
            </li>
            <li>
              <strong className="text-white">2.</strong> Open <strong>Matrix Arena</strong> from
              your phone&apos;s app drawer.
            </li>
            <li>
              <strong className="text-white">3.</strong> Sign In with your Free Fire UID to join
              tournaments and view live Room IDs.
            </li>
          </ol>

          <button
            type="button"
            onClick={() => setBypassApkGate(true)}
            className="w-full text-center text-xs text-slate-400 hover:text-slate-200 underline py-1"
          >
            Continue to web sign-in (Admin / Already installed)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto py-4 md:py-8 space-y-4">
      <div className="bg-[#131A2A] border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-[#FF5E1A] font-display text-lg font-bold tracking-wide">
            <Flame className="w-5 h-5" aria-hidden="true" />
            <span>PLAYER ACCESS</span>
          </div>
          <h1 className="font-display text-3xl font-bold tracking-wide text-white">
            {mode === 'login' ? 'Sign In to Matrix Arena' : 'Create Competitor Account'}
          </h1>
          <p className="text-sm text-slate-400">
            {mode === 'login'
              ? 'Access your booked slots, live custom room passwords, and prize payouts.'
              : 'Register with your Free Fire UID and UPI ID so we can verify your slots and send winnings.'}
          </p>
        </div>

        {/* Mode Switcher */}
        <div
          role="tablist"
          aria-label="Authentication mode"
          className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0B0F19] border border-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors ${
              mode === 'login'
                ? 'bg-[#1A2338] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors ${
              mode === 'signup'
                ? 'bg-[#1A2338] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Create Account
          </button>
        </div>

        {/* Google Quick Sign-In */}
        <button
          type="button"
          onClick={handleGoogle}
          disabled={submitting}
          className="w-full min-h-[46px] rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1C6.23 6.87 8.88 4.76 12 4.76Z"
            />
          </svg>
          Continue with Google
        </button>

        <div className="flex items-center gap-3 text-xs text-slate-500">
          <div className="flex-1 h-px bg-slate-800" />
          <span>or use email &amp; password</span>
          <div className="flex-1 h-px bg-slate-800" />
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="auth-email" className="block text-sm font-medium text-slate-200">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="squadleader@example.com"
              className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="auth-password" className="block text-sm font-medium text-slate-200">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm text-white placeholder:text-slate-500"
            />
          </div>

          {mode === 'signup' && (
            <div className="space-y-4 pt-2 border-t border-slate-800">
              <div className="space-y-1.5">
                <label htmlFor="auth-fullname" className="block text-sm font-medium text-slate-200">
                  Full Name
                </label>
                <input
                  id="auth-fullname"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm text-white placeholder:text-slate-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="auth-ign" className="block text-sm font-medium text-slate-200">
                    Free Fire IGN
                  </label>
                  <input
                    id="auth-ign"
                    type="text"
                    required
                    value={ffIgn}
                    onChange={(e) => setFfIgn(e.target.value)}
                    placeholder="IND_BLAZE"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="auth-uid" className="block text-sm font-medium text-slate-200">
                    Free Fire UID (8–12 digits)
                  </label>
                  <input
                    id="auth-uid"
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={12}
                    value={ffUid}
                    onChange={(e) => setFfUid(e.target.value.replace(/\D/g, ''))}
                    placeholder="1948273645"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm font-mono tabular-nums text-white placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="auth-phone" className="block text-sm font-medium text-slate-200">
                    WhatsApp / Phone
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9876543210"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm font-mono tabular-nums text-white placeholder:text-slate-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="auth-upi" className="block text-sm font-medium text-slate-200">
                    Payout UPI ID
                  </label>
                  <input
                    id="auth-upi"
                    type="text"
                    required
                    value={payoutUpi}
                    onChange={(e) => setPayoutUpi(e.target.value)}
                    placeholder="aarav@okicici"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm font-mono text-white placeholder:text-slate-500"
                  />
                </div>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-950/50 border border-rose-800/70 px-4 py-3 text-xs text-rose-200 leading-relaxed"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : mode === 'login' ? (
              <LogIn className="w-4 h-4" aria-hidden="true" />
            ) : (
              <UserPlus className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{mode === 'login' ? 'Sign In' : 'Create Account'}</span>
          </button>
        </form>
      </div>

      {!isInstalled && (
        <div className="flex items-center justify-between gap-3 bg-[#131A2A] border border-slate-800 rounded-2xl px-5 py-4">
          <div className="text-xs text-slate-300">
            Playing on mobile? Get the full-screen app experience.
          </div>
          <PWAInstallButton variant="compact" />
        </div>
      )}
    </div>
  );
}
