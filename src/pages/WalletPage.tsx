import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  IndianRupee,
  Loader2,
  QrCode,
  ReceiptText,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import {
  submitWalletTopup,
  usePaymentSettings,
  useUserWalletTopups,
  useWalletBalance,
} from '../hooks/useWallet';
import { extractFriendlyError } from '../lib/firebase';
import {
  calculateWalletPoints,
  formatPoints,
  getDepositPresets,
  validateWalletTopupForm,
} from '../lib/wallet';
import type { WalletTopupStatus } from '../types/models';

function formatTopupDate(ts: { toDate?: () => Date } | null): string {
  if (!ts?.toDate) return 'Just now';
  return ts.toDate().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function StatusBadge({ status }: { status: WalletTopupStatus }) {
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-950/60 border border-emerald-800/70 text-xs font-semibold text-emerald-300">
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        Approved
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-950/60 border border-rose-800/70 text-xs font-semibold text-rose-300">
        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-950/60 border border-amber-800/70 text-xs font-semibold text-amber-300">
      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
      Pending
    </span>
  );
}

export function WalletPage() {
  const { user, loading: authLoading } = useAuth();
  const { balance, loading: balanceLoading } = useWalletBalance();
  const { settings, loading: settingsLoading, error: settingsError } = usePaymentSettings();
  const { topups, loading: topupsLoading, error: topupsError } = useUserWalletTopups();

  const [amountInput, setAmountInput] = useState('');
  const [utrInput, setUtrInput] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const numericAmount = Number(amountInput.trim());
  const calculatedPoints = useMemo(() => {
    if (!settings) return 0;
    return calculateWalletPoints(numericAmount, settings.pointsPerRupee);
  }, [numericAmount, settings]);

  const presets = useMemo(() => {
    if (!settings) return [50, 100, 250, 500];
    return getDepositPresets(settings.minDeposit, settings.maxDeposit);
  }, [settings]);

  const handleCopyUpi = async () => {
    if (!settings?.upiId) return;
    try {
      await navigator.clipboard.writeText(settings.upiId);
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Clipboard fallback ignored silently
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormError(null);
    setSuccessMsg(null);

    const validation = validateWalletTopupForm(amountInput, utrInput, settings);
    if (!validation.valid || !validation.amount || !validation.points || !validation.utrNumber) {
      setFormError(validation.error || 'Please check your amount and 12-digit UTR number.');
      return;
    }

    setSubmitting(true);
    try {
      await submitWalletTopup({
        userId: user.uid,
        amount: validation.amount,
        points: validation.points,
        utrNumber: validation.utrNumber,
      });
      setAmountInput('');
      setUtrInput('');
      setSuccessMsg(
        `UTR ${validation.utrNumber} submitted for ₹${validation.amount} (${formatPoints(validation.points)} Pts). Your balance will update as soon as an admin verifies it.`,
      );
    } catch (err) {
      setFormError(extractFriendlyError(err, 'Failed to submit UTR for verification.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="max-w-4xl mx-auto py-16 flex justify-center">
        <Loader2 className="w-7 h-7 text-[#FF5E1A] animate-spin" aria-label="Loading wallet" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-lg mx-auto py-12 text-center bg-[#131A2A] border border-slate-800 rounded-2xl p-8 space-y-4">
        <div className="w-12 h-12 mx-auto rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
          <Coins className="w-6 h-6 text-[#F59E0B]" aria-hidden="true" />
        </div>
        <h1 className="font-display text-3xl font-bold text-white">Wallet &amp; Add Points</h1>
        <p className="text-sm text-slate-400">
          Sign in to view your live Matrix Arena wallet points balance, scan the official UPI QR,
          and submit UTR numbers for top-up verification.
        </p>
        <Link
          to="/auth"
          state={{ from: '/wallet' }}
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold transition-colors"
        >
          Sign In to Continue
        </Link>
      </div>
    );
  }

  const depositsOpen = Boolean(settings && settings.isEnabled);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header + Live Balance Card */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#131A2A] border border-slate-800 rounded-2xl p-5 sm:p-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#FF5E1A]">
            Matrix Arena Wallet
          </p>
          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-wide text-white mt-0.5">
            Add Points
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Pay via UPI QR or UPI ID, then submit your 12-digit UTR number for verification.
          </p>
        </div>

        <div className="flex items-center gap-3.5 px-5 py-3.5 rounded-xl bg-[#0B0F19] border border-amber-500/30 shrink-0">
          <div className="w-10 h-10 rounded-lg bg-amber-500/15 flex items-center justify-center shrink-0">
            <Coins className="w-5 h-5 text-[#F59E0B]" aria-hidden="true" />
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">
              Current Balance
            </p>
            <p
              data-testid="wallet-balance-value"
              className="font-display text-2xl font-bold text-white tabular-nums leading-tight"
            >
              {balanceLoading ? '...' : `${formatPoints(balance)} Pts`}
            </p>
          </div>
        </div>
      </div>

      {/* Main Deposit Workspace */}
      {settingsLoading ? (
        <div className="bg-[#131A2A] border border-slate-800 rounded-2xl p-10 flex items-center justify-center gap-3 text-sm text-slate-400">
          <Loader2 className="w-5 h-5 text-[#FF5E1A] animate-spin" aria-hidden="true" />
          Loading UPI payment settings...
        </div>
      ) : settingsError ? (
        <div
          role="alert"
          className="rounded-2xl bg-rose-950/50 border border-rose-800/70 p-5 text-sm text-rose-200 flex items-center gap-3"
        >
          <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
          {settingsError}
        </div>
      ) : !settings ? (
        <div className="bg-[#131A2A] border border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <QrCode className="w-9 h-9 text-slate-500 mx-auto" aria-hidden="true" />
          <h2 className="font-display text-2xl font-bold text-white">
            Payment Settings Not Configured Yet
          </h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            The organizer has not published the UPI QR and deposit settings yet. Check back
            shortly once payment details are live.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Panel: QR Code, UPI ID, Rate & Instructions */}
          <section
            aria-label="UPI payment details"
            className="lg:col-span-5 bg-[#131A2A] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-bold text-white">1. Scan &amp; Pay</h2>
              <span className="text-xs font-semibold text-[#F59E0B] bg-amber-500/10 border border-amber-500/25 px-2.5 py-1 rounded-md tabular-nums">
                ₹1 = {settings.pointsPerRupee} Pts
              </span>
            </div>

            {!settings.isEnabled && (
              <div className="rounded-xl bg-amber-950/50 border border-amber-800/70 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Wallet top-ups are currently paused by the admin. Please wait until deposits
                  reopen.
                </span>
              </div>
            )}

            {/* QR Code */}
            {settings.upiQrDataUrl ? (
              <div className="flex flex-col items-center gap-2.5">
                <div className="bg-white p-3 rounded-xl shadow-md">
                  <img
                    src={settings.upiQrDataUrl}
                    alt={`UPI QR code for ${settings.payeeName || 'Matrix Arena'}`}
                    className="w-48 h-48 sm:w-52 sm:h-52 object-contain"
                  />
                </div>
                {settings.payeeName && (
                  <p className="text-xs text-slate-300 font-medium">
                    Payee: <span className="text-white font-semibold">{settings.payeeName}</span>
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-xl bg-[#0B0F19] border border-slate-800 p-6 text-center text-xs text-slate-400">
                QR image not uploaded — use the UPI ID below to pay directly.
              </div>
            )}

            {/* Copyable UPI ID */}
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-400">Official UPI ID</span>
              <div className="flex items-center justify-between gap-2 bg-[#0B0F19] border border-slate-700/80 rounded-xl px-3.5 py-2.5">
                <span className="font-mono text-sm text-white truncate select-all">
                  {settings.upiId || 'Not set'}
                </span>
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  disabled={!settings.upiId}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A2338] hover:bg-slate-700 text-xs font-semibold text-slate-100 shrink-0 transition-colors disabled:opacity-50"
                >
                  {copiedUpi ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#F59E0B]" aria-hidden="true" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Deposit Limits */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-[#0B0F19] border border-slate-800 px-3.5 py-2.5">
                <span className="block text-slate-400">Min Deposit</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  ₹{settings.minDeposit}
                </span>
              </div>
              <div className="rounded-xl bg-[#0B0F19] border border-slate-800 px-3.5 py-2.5">
                <span className="block text-slate-400">Max Deposit</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  ₹{settings.maxDeposit}
                </span>
              </div>
            </div>

            {/* Payment Instructions */}
            {settings.instructions && (
              <div className="rounded-xl bg-[#0B0F19] border border-slate-800 p-3.5 space-y-1.5">
                <p className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#FF5E1A]" aria-hidden="true" />
                  Payment Instructions
                </p>
                <p className="text-xs text-slate-400 leading-relaxed whitespace-pre-line">
                  {settings.instructions}
                </p>
              </div>
            )}
          </section>

          {/* Right Panel: Amount & 12-Digit UTR Submission Form */}
          <section
            aria-label="Submit UTR verification"
            className="lg:col-span-7 bg-[#131A2A] border border-slate-800 rounded-2xl p-5 sm:p-6"
          >
            <h2 className="font-display text-2xl font-bold text-white">
              2. Submit UTR for Verification
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              After paying via PhonePe, GPay, or Paytm, enter the exact amount and 12-digit UTR /
              Ref No. below.
            </p>

            <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5">
              {/* Quick Presets */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-400">Quick Amounts</span>
                <div className="flex flex-wrap gap-2">
                  {presets.map((preset) => {
                    const selected = amountInput === String(preset);
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={!depositsOpen}
                        onClick={() => setAmountInput(String(preset))}
                        className={`px-3.5 py-2 rounded-lg text-xs font-semibold font-mono tabular-nums border transition-colors disabled:opacity-50 ${
                          selected
                            ? 'bg-[#FF5E1A]/20 border-[#FF5E1A] text-white'
                            : 'bg-[#0B0F19] border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        ₹{preset}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Amount + Live Calculated Points */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="wallet-amount"
                    className="block text-sm font-medium text-slate-200"
                  >
                    Amount Paid (₹)
                  </label>
                  <div className="relative">
                    <IndianRupee
                      className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="wallet-amount"
                      type="number"
                      inputMode="decimal"
                      min={settings.minDeposit}
                      max={settings.maxDeposit}
                      step="any"
                      disabled={!depositsOpen}
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      placeholder={`${settings.minDeposit} – ${settings.maxDeposit}`}
                      className="w-full h-11 pl-9 pr-3.5 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm font-mono tabular-nums text-white disabled:opacity-50"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-sm font-medium text-slate-200">
                    Points to Credit
                  </span>
                  <div className="h-11 px-3.5 rounded-xl bg-[#0B0F19] border border-amber-500/30 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold font-mono tabular-nums text-[#F59E0B]">
                      <Coins className="w-4 h-4" aria-hidden="true" />
                      {formatPoints(calculatedPoints)} Pts
                    </span>
                    <span className="text-[11px] text-slate-500">
                      ×{settings.pointsPerRupee}/₹
                    </span>
                  </div>
                </div>
              </div>

              {/* 12-Digit UTR Input Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="wallet-utr"
                    className="block text-sm font-medium text-slate-200"
                  >
                    12-Digit UTR / Transaction Reference Number
                  </label>
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      utrInput.length === 12 ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {utrInput.length}/12
                  </span>
                </div>
                <input
                  id="wallet-utr"
                  type="text"
                  inputMode="numeric"
                  maxLength={12}
                  disabled={!depositsOpen}
                  value={utrInput}
                  onChange={(e) => setUtrInput(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  placeholder="Enter exact 12-digit UTR (e.g. 412345678901)"
                  className="w-full h-12 px-4 rounded-xl bg-[#0B0F19] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-base font-mono tracking-widest tabular-nums text-white disabled:opacity-50"
                />
                <p className="text-xs text-slate-500">
                  Duplicate or fake UTR numbers will be rejected by admin verification.
                </p>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-950/50 border border-rose-800/70 px-4 py-3 text-xs text-rose-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              {successMsg && (
                <div className="rounded-xl bg-emerald-950/50 border border-emerald-800/70 px-4 py-3 text-xs text-emerald-200 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{successMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !depositsOpen}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold transition-colors disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="w-4 h-4" aria-hidden="true" />
                )}
                Submit UTR for Verification
              </button>
            </form>
          </section>
        </div>
      )}

      {/* User's Top-Up History */}
      <section
        aria-label="Top-up history"
        className="bg-[#131A2A] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ReceiptText className="w-5 h-5 text-[#F59E0B]" aria-hidden="true" />
            <h2 className="font-display text-2xl font-bold text-white">Your Top-Up History</h2>
          </div>
          <span className="text-xs text-slate-400 tabular-nums">
            {topups.length} {topups.length === 1 ? 'request' : 'requests'}
          </span>
        </div>

        {topupsLoading ? (
          <div className="py-8 flex justify-center">
            <Loader2 className="w-5 h-5 text-[#FF5E1A] animate-spin" aria-label="Loading history" />
          </div>
        ) : topupsError ? (
          <div className="rounded-xl bg-rose-950/40 border border-rose-800/60 px-4 py-3 text-xs text-rose-200">
            {topupsError}
          </div>
        ) : topups.length === 0 ? (
          <div className="rounded-xl bg-[#0B0F19] border border-slate-800/80 py-10 px-4 text-center space-y-1">
            <p className="text-sm font-medium text-slate-300">No top-up requests yet</p>
            <p className="text-xs text-slate-500">
              Submit a 12-digit UTR above and track live approval status here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {topups.map((item) => (
              <div
                key={item.id}
                className="rounded-xl bg-[#0B0F19] border border-slate-800 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-base font-bold text-white tabular-nums">
                      ₹{item.amount}
                    </span>
                    <span className="text-xs font-semibold text-[#F59E0B] font-mono tabular-nums">
                      +{formatPoints(item.points)} Pts
                    </span>
                    <StatusBadge status={item.status} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                    <span className="font-mono">UTR: {item.utrNumber}</span>
                    <span>{formatTopupDate(item.createdAt)}</span>
                  </div>
                  {item.adminNote && (
                    <p className="text-xs text-slate-300 bg-[#131A2A] border border-slate-800 rounded-lg px-3 py-1.5 mt-1.5">
                      <span className="text-slate-400 font-medium">Admin Note: </span>
                      {item.adminNote}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
