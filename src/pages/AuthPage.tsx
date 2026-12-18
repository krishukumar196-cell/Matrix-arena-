import React, { useState } from 'react';
import { useNavigate, useLocation, Navigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Lock, Mail, User } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { usePlayerConfig } from '../hooks/usePlayerConfig';
import { extractFriendlyError } from '../lib/firebase';
import { isNativeCapacitorApp } from '../lib/nativePush';
import {
  validateFfUid,
  validateIgn,
  validatePhone,
  validateUpiId,
} from '../lib/validation';
import { ArenaEmblem } from '../components/ArenaEmblem';

export function AuthPage() {
  const { signInWithEmail, signUpWithEmail, signInWithGoogle, user } = useAuth();
  const { customization } = usePlayerConfig();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/';

  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [ffIgn, setFfIgn] = useState('');
  const [ffUid, setFfUid] = useState('');
  const [phone, setPhone] = useState('');
  const [payoutUpi, setPayoutUpi] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isNativeApk =
    isNativeCapacitorApp() ||
    (typeof navigator !== 'undefined' && /MatrixArenaAPK/i.test(navigator.userAgent || ''));

  if (user) {
    return <Navigate to={redirectTo === '/auth' ? '/' : redirectTo} replace />;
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
      navigate(redirectTo === '/auth' ? '/' : redirectTo, { replace: true });
    } catch (err) {
      setError(extractFriendlyError(err, 'Authentication failed. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    if (isNativeApk) {
      setError('Please sign in or register using your Email & Password inside the Android app.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
      navigate(redirectTo === '/auth' ? '/' : redirectTo, { replace: true });
    } catch (err) {
      setError(extractFriendlyError(err, 'Google Sign-In failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#07080A] text-slate-100 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md bg-[#10131A] border border-[#222938] rounded-2xl px-6 py-7 sm:px-8 space-y-6 shadow-2xl">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <ArenaEmblem size="xl" shape="square" className="mx-auto" />
          <div className="pt-1">
            <div className="font-display text-xs font-bold tracking-[0.2em] text-[#C6FF2E] uppercase">
              {customization.appName}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-0.5">
              {mode === 'signup' ? 'Register' : 'Log In'}
            </h1>
          </div>
        </div>

        {/* Register / Log In Segmented Switcher */}
        <div
          role="tablist"
          aria-label="Account access mode"
          className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0C0E13] border border-[#242A37]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors ${
              mode === 'signup'
                ? 'bg-gradient-to-r from-[#C6FF2E] to-[#9BE814] text-[#07080A]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Register
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors ${
              mode === 'login'
                ? 'bg-gradient-to-r from-[#C6FF2E] to-[#9BE814] text-[#07080A]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Log In
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300">
              Email Address
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email"
                className="w-full h-12 pl-10 pr-4 rounded-xl bg-[#171B24] border border-[#2E3646] focus:border-[#C6FF2E] focus:outline-none text-sm text-white placeholder:text-slate-500 transition-colors"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300">
              Password
            </label>
            <div className="relative">
              <Lock
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full h-12 pl-10 pr-11 rounded-xl bg-[#171B24] border border-[#2E3646] focus:border-[#C6FF2E] focus:outline-none text-sm text-white placeholder:text-slate-500 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-white transition-colors"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {mode === 'signup' && (
            <div className="space-y-4 pt-2 border-t border-[#242A37]">
              <div className="space-y-1.5">
                <label htmlFor="auth-fullname" className="block text-xs font-medium text-slate-300">
                  Full Name
                </label>
                <div className="relative">
                  <User
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Aarav Sharma"
                    className="w-full h-12 pl-10 pr-4 rounded-xl bg-[#171B24] border border-[#2E3646] focus:border-[#C6FF2E] focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="auth-ign" className="block text-xs font-medium text-slate-300">
                    Free Fire IGN
                  </label>
                  <input
                    id="auth-ign"
                    type="text"
                    required
                    value={ffIgn}
                    onChange={(e) => setFfIgn(e.target.value)}
                    placeholder="IND_BLAZE"
                    className="w-full h-12 px-3.5 rounded-xl bg-[#171B24] border border-[#2E3646] focus:border-[#C6FF2E] focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="auth-uid" className="block text-xs font-medium text-slate-300">
                    Free Fire UID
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
                    className="w-full h-12 px-3.5 rounded-xl bg-[#171B24] border border-[#2E3646] focus:border-[#C6FF2E] focus:outline-none text-sm font-mono tabular-nums text-white placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="auth-phone" className="block text-xs font-medium text-slate-300">
                    WhatsApp / Phone
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9876543210"
                    className="w-full h-12 px-3.5 rounded-xl bg-[#171B24] border border-[#2E3646] focus:border-[#C6FF2E] focus:outline-none text-sm font-mono tabular-nums text-white placeholder:text-slate-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="auth-upi" className="block text-xs font-medium text-slate-300">
                    Payout UPI ID
                  </label>
                  <input
                    id="auth-upi"
                    type="text"
                    required
                    value={payoutUpi}
                    onChange={(e) => setPayoutUpi(e.target.value)}
                    placeholder="player@okicici"
                    className="w-full h-12 px-3.5 rounded-xl bg-[#171B24] border border-[#2E3646] focus:border-[#C6FF2E] focus:outline-none text-sm font-mono text-white placeholder:text-slate-500"
                  />
                </div>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-950/60 border border-rose-800/70 px-4 py-3 text-xs text-rose-200 leading-relaxed"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#C6FF2E] to-[#9BE814] hover:brightness-110 text-[#07080A] font-bold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>{mode === 'login' ? 'Log In' : 'Create Account'}</span>
          </button>
        </form>

        {/* Google Quick Sign-In (Web browsers only — hidden inside Capacitor Android APK where WebView popups fail) */}
        {!isNativeApk && (
          <>
            <div className="flex items-center gap-3 text-xs font-semibold text-slate-500">
              <div className="flex-1 h-px bg-[#242A37]" />
              <span>OR</span>
              <div className="flex-1 h-px bg-[#242A37]" />
            </div>

            <button
              type="button"
              onClick={handleGoogle}
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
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
          </>
        )}

        {/* Mode Switch Footer */}
        <div className="text-center text-xs text-slate-400 pt-1">
          {mode === 'login' ? (
            <>
              Don&apos;t have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className="font-semibold text-[#C6FF2E] hover:text-[#D9FF6E] transition-colors"
              >
                Register
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className="font-semibold text-[#C6FF2E] hover:text-[#D9FF6E] transition-colors"
              >
                Log In
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
