import React, { useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  IndianRupee,
  Loader2,
  Plus,
  QrCode,
  ReceiptText,
  RefreshCw,
  Send,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { ImageUploader } from '../components/ImageUploader';
import { useAuth } from '../hooks/useAuth';
import {
  submitWalletTopup,
  submitWalletWithdrawal,
  usePaymentSettings,
  useUserWalletTopups,
  useUserWalletWithdrawals,
  useWalletBalance,
} from '../hooks/useWallet';
import { extractFriendlyError } from '../lib/firebase';
import type { CompressedImageResult } from '../lib/imageCompress';
import {
  formatWithdrawalAdminNote,
  sanitizeAdminNote,
  sanitizePayoutReference,
} from '../lib/validation';
import {
  calculateWalletPoints,
  calculateWithdrawalInr,
  formatPoints,
  getDepositPresets,
  getWithdrawPresets,
  validateWalletAmountStep,
  validateWalletTopupForm,
  validateWalletWithdrawalForm,
} from '../lib/wallet';
import type { WalletTopupStatus, WalletWithdrawalStatus } from '../types/models';

type WalletFlowStep = 'overview' | 'amount' | 'payment' | 'withdraw';
type HistoryTab = 'topups' | 'withdrawals';

function formatRecordDate(ts: { toDate?: () => Date } | null): string {
  if (!ts?.toDate) return 'Just now';
  return ts.toDate().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function StatusLabel({ status }: { status: WalletTopupStatus | WalletWithdrawalStatus }) {
  if (status === 'approved' || status === 'paid') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        {status === 'paid' ? 'Paid' : 'Approved'}
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-400">
        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400">
      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
      Pending
    </span>
  );
}

function StepProgress({ activeStep }: { activeStep: 'amount' | 'payment' }) {
  const isPayment = activeStep === 'payment';
  return (
    <nav aria-label="Add points progress" className="flex items-center gap-3 text-xs font-semibold">
      <div className="flex items-center gap-2">
        <span
          className={`w-6 h-6 rounded-full flex items-center justify-center font-mono tabular-nums ${
            isPayment
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'bg-gradient-to-r from-accent to-accent-deep text-on-accent font-bold'
          }`}
        >
          {isPayment ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : '1'}
        </span>
        <span className={isPayment ? 'text-slate-300' : 'text-white'}>Select Amount</span>
      </div>

      <span className="h-px w-6 sm:w-10 bg-[#2E3646]" aria-hidden="true" />

      <div className="flex items-center gap-2">
        <span
          className={`w-6 h-6 rounded-full flex items-center justify-center font-mono tabular-nums ${
            isPayment
              ? 'bg-gradient-to-r from-accent to-accent-deep text-on-accent font-bold'
              : 'bg-[#11141B] text-slate-400 border border-[#2E3646]'
          }`}
        >
          2
        </span>
        <span className={isPayment ? 'text-white' : 'text-slate-400'}>Pay &amp; Submit Proof</span>
      </div>
    </nav>
  );
}

export function WalletPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, profile, authReady } = useAuth();
  const { balance, loading: balanceLoading } = useWalletBalance();
  const {
    settings,
    loading: settingsLoading,
    error: settingsError,
    refresh: refreshSettings,
  } = usePaymentSettings();
  const { topups, loading: topupsLoading, error: topupsError } = useUserWalletTopups();
  const {
    withdrawals,
    loading: withdrawalsLoading,
    error: withdrawalsError,
    refresh: refreshWithdrawals,
  } = useUserWalletWithdrawals();

  const [step, setStep] = useState<WalletFlowStep>(() =>
    searchParams.get('action') === 'add' ? 'amount' : 'overview',
  );
  const [historyTab, setHistoryTab] = useState<HistoryTab>('topups');

  // Top-up state
  const [amountInput, setAmountInput] = useState('');
  const [utrInput, setUtrInput] = useState('');
  const [paymentScreenshot, setPaymentScreenshot] = useState<CompressedImageResult | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Withdrawal / Payout state
  const [withdrawPointsInput, setWithdrawPointsInput] = useState('');
  const [withdrawUpiInput, setWithdrawUpiInput] = useState('');
  const [withdrawNameInput, setWithdrawNameInput] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.payoutUpi && !withdrawUpiInput) {
      setWithdrawUpiInput(profile.payoutUpi);
    }
    if (profile?.fullName && !withdrawNameInput) {
      setWithdrawNameInput(profile.fullName);
    }
  }, [profile?.payoutUpi, profile?.fullName, withdrawUpiInput, withdrawNameInput]);

  const pointsPerRupee = settings?.pointsPerRupee || 1;
  const minWithdrawPoints = settings?.minWithdraw || 10;

  const numericAmount = Number(amountInput.trim());
  const calculatedPoints = useMemo(() => {
    if (!settings) return 0;
    return calculateWalletPoints(numericAmount, settings.pointsPerRupee);
  }, [numericAmount, settings]);

  const presets = useMemo(() => {
    if (!settings) return [50, 100, 250, 500];
    return getDepositPresets(settings.minDeposit, settings.maxDeposit);
  }, [settings]);

  const pendingTopupCount = useMemo(
    () => topups.filter((item) => item.status === 'pending').length,
    [topups],
  );

  const pendingWithdrawalPoints = useMemo(
    () =>
      withdrawals
        .filter((item) => item.status === 'pending')
        .reduce((sum, item) => sum + (item.points || 0), 0),
    [withdrawals],
  );

  const pendingWithdrawalCount = useMemo(
    () => withdrawals.filter((item) => item.status === 'pending').length,
    [withdrawals],
  );

  const availableToWithdraw = Math.max(0, Math.floor(balance));

  const withdrawPresets = useMemo(
    () => getWithdrawPresets(availableToWithdraw, minWithdrawPoints),
    [availableToWithdraw, minWithdrawPoints],
  );

  const numericWithdrawPoints = Number(withdrawPointsInput.trim());
  const calculatedWithdrawInr = useMemo(
    () => calculateWithdrawalInr(numericWithdrawPoints, pointsPerRupee),
    [numericWithdrawPoints, pointsPerRupee],
  );

  const depositsOpen = Boolean(settings && settings.isEnabled);

  const handleOpenAddPoints = () => {
    setFormError(null);
    setSuccessMsg(null);
    setPaymentScreenshot(null);
    setStep('amount');
    if (!settings || settingsError) {
      void refreshSettings();
    }
  };

  useEffect(() => {
    if (searchParams.get('action') === 'add') {
      setStep('amount');
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleOpenWithdraw = () => {
    setFormError(null);
    setSuccessMsg(null);
    if (!withdrawUpiInput && profile?.payoutUpi) {
      setWithdrawUpiInput(profile.payoutUpi);
    }
    if (!withdrawNameInput && profile?.fullName) {
      setWithdrawNameInput(profile.fullName);
    }
    setStep('withdraw');
  };

  const handleBackToOverview = () => {
    setFormError(null);
    setStep('overview');
  };

  const handleProceedToPayment = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const validation = validateWalletAmountStep(amountInput, settings);
    if (!validation.valid || !validation.amount || !validation.points) {
      setFormError(validation.error || 'Please enter a valid deposit amount.');
      return;
    }

    setStep('payment');
  };

  const handleCopyUpi = async () => {
    if (!settings?.upiId) return;
    try {
      const nativeBridge = (
        window as unknown as { MatrixArenaNative?: { copyText?: (t: string) => void } }
      ).MatrixArenaNative;
      if (nativeBridge?.copyText) {
        nativeBridge.copyText(settings.upiId);
      } else {
        await navigator.clipboard.writeText(settings.upiId);
      }
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Clipboard fallback ignored silently
    }
  };

  const verifyPaymentScreenshot = async (
    result: CompressedImageResult,
  ): Promise<string | null> => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 10_000);
    try {
      const configuredBase = (
        import.meta.env.VITE_API_BASE_URL as string | undefined
      )
        ?.trim()
        .replace(/\/+$/, '');
      const apiBase =
        configuredBase ||
        (Capacitor.isNativePlatform()
          ? 'https://ais-pre-j4b76735rw5qv3jgu7bms2-483337266348.asia-northeast1.run.app'
          : '');
      const res = await fetch(`${apiBase}/api/wallet/verify-payment-proof`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: result.dataUrl }),
        signal: controller.signal,
      });
      if (!res.ok) {
        return null;
      }
      const data = (await res.json().catch(() => null)) as {
        isPaymentProof?: boolean;
        message?: string;
      } | null;
      if (data && data.isPaymentProof === false) {
        return (
          data.message ||
          'This image may not look like a UPI payment receipt. Please ensure the amount and transaction ID are clearly visible for manual verification.'
        );
      }
      return null;
    } catch {
      // Gracefully fall back to accepting the screenshot for manual Admin/Telegram review
      return null;
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const handleSubmitTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormError(null);
    setSuccessMsg(null);

    const validation = validateWalletTopupForm(
      amountInput,
      utrInput,
      settings,
      Boolean(paymentScreenshot?.dataUrl),
    );
    if (
      !validation.valid ||
      !validation.amount ||
      !validation.points ||
      validation.utrNumber === undefined
    ) {
      setFormError(
        validation.error ||
          'Please enter a valid UTR / Transaction ID or upload a payment screenshot.',
      );
      return;
    }

    setSubmitting(true);
    try {
      await submitWalletTopup({
        userId: user.uid,
        amount: validation.amount,
        points: validation.points,
        utrNumber: validation.utrNumber,
        imageDataUrl: paymentScreenshot?.dataUrl,
      });
      setAmountInput('');
      setUtrInput('');
      setPaymentScreenshot(null);
      setHistoryTab('topups');
      setStep('overview');
      const refSummary = validation.utrNumber
        ? `Ref ${validation.utrNumber}`
        : 'Payment screenshot';
      setSuccessMsg(
        `${refSummary} submitted for ₹${validation.amount} (+${formatPoints(validation.points)} Pts). Your balance will update as soon as an admin verifies it.`,
      );
    } catch (err) {
      setFormError(extractFriendlyError(err, 'Failed to submit payment proof for verification.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormError(null);
    setSuccessMsg(null);

    const validation = validateWalletWithdrawalForm({
      pointsInput: withdrawPointsInput,
      upiInput: withdrawUpiInput,
      walletBalance: balance,
      pendingWithdrawalPoints: 0,
      pointsPerRupee,
      minWithdrawPoints,
    });

    if (!validation.valid || !validation.points || !validation.amount || !validation.upiId) {
      setFormError(validation.error || 'Please enter a valid withdrawal amount and UPI ID.');
      return;
    }

    setSubmitting(true);
    try {
      await submitWalletWithdrawal({
        userId: user.uid,
        userName: withdrawNameInput || profile?.fullName || user.displayName || '',
        ffIgn: profile?.ffIgn || '',
        upiId: validation.upiId,
        points: validation.points,
        amount: validation.amount,
      });
      await refreshWithdrawals();
      setWithdrawPointsInput('');
      setHistoryTab('withdrawals');
      setStep('overview');
      setSuccessMsg(
        `Withdrawal request for ₹${validation.amount} (${formatPoints(validation.points)} Pts) to ${validation.upiId} submitted! ${formatPoints(validation.points)} Pts have been deducted from your wallet.`,
      );
    } catch (err) {
      setFormError(extractFriendlyError(err, 'Failed to submit withdrawal request.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (!authReady) {
    return (
      <div className="max-w-4xl mx-auto py-16 flex justify-center">
        <Loader2 className="w-7 h-7 text-accent animate-spin" aria-label="Loading wallet" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-lg mx-auto py-12 text-center bg-[#11141B] border border-[#242A37] rounded-2xl p-8 space-y-4">
        <div className="w-12 h-12 mx-auto rounded-xl bg-accent/10 border border-accent/30 flex items-center justify-center">
          <Coins className="w-6 h-6 text-accent" aria-hidden="true" />
        </div>
        <h1 className="font-display text-3xl font-bold text-white">Wallet &amp; Payouts</h1>
        <p className="text-sm text-slate-400">
          Sign in to check your Matrix Arena wallet points balance, add points via UPI, or request
          instant UPI withdrawals.
        </p>
        <Link
          to="/auth"
          state={{ from: '/wallet' }}
          className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-accent to-accent-deep text-on-accent text-sm font-bold transition-all whitespace-nowrap"
        >
          Sign In to Continue
        </Link>
      </div>
    );
  }

  /* =========================================================================
   * WITHDRAW / PAYOUT REQUEST SCREEN
   * ========================================================================= */
  if (step === 'withdraw') {
    return (
      <div className="max-w-3xl mx-auto space-y-6 pb-[calc(8rem+env(safe-area-inset-bottom))] md:pb-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBackToOverview}
            className="inline-flex items-center gap-2 min-h-[44px] px-3 -ml-3 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-[#1B202B] transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to Wallet
          </button>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            Available:{' '}
            <strong className="text-accent">{formatPoints(availableToWithdraw)} Pts</strong>
          </span>
        </div>

        <section
          aria-label="Withdraw points to UPI"
          className="bg-[#10131A] border border-[#222938] rounded-2xl p-5 sm:p-7 space-y-6"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#202632] pb-4">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-wide">
              Withdraw
            </h1>
            <div className="text-xs text-slate-400 font-mono tabular-nums shrink-0">
              <span>Min {formatPoints(minWithdrawPoints)} Pts</span>
            </div>
          </div>

          {availableToWithdraw < minWithdrawPoints && (
            <div className="rounded-xl bg-amber-950/50 border border-amber-800/70 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {balance <= 0
                  ? 'Your wallet balance is currently 0 Pts. Win matches or add points before requesting a payout.'
                  : `Minimum withdrawal is ${formatPoints(minWithdrawPoints)} Pts. Your current balance is ${formatPoints(availableToWithdraw)} Pts.`}
              </span>
            </div>
          )}

          <form onSubmit={handleSubmitWithdrawal} noValidate className="space-y-6">
            {/* Quick Select Withdrawal Points */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="block text-sm font-medium text-slate-200">
                  Select Withdrawal Points
                </span>
                {availableToWithdraw >= minWithdrawPoints && (
                  <button
                    type="button"
                    onClick={() => {
                      setWithdrawPointsInput(String(availableToWithdraw));
                      setFormError(null);
                    }}
                    className="text-xs font-semibold text-accent hover:text-accent-bright transition-colors"
                  >
                    Withdraw Max ({formatPoints(availableToWithdraw)} Pts)
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {withdrawPresets.map((preset) => {
                  const selected = withdrawPointsInput === String(preset);
                  const disabled = preset > availableToWithdraw;
                  const presetInr = calculateWithdrawalInr(preset, pointsPerRupee);
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        setWithdrawPointsInput(String(preset));
                        setFormError(null);
                      }}
                      className={`min-h-[64px] px-4 py-3 rounded-xl border text-left transition-colors disabled:opacity-40 ${
                        selected
                          ? 'bg-emerald-500/15 border-emerald-500 text-white'
                          : 'bg-[#0C0E13] border-[#2E3646] text-slate-200 hover:border-[#45516B]'
                      }`}
                    >
                      <span className="block font-mono text-base font-bold tabular-nums leading-tight">
                        {formatPoints(preset)} Pts
                      </span>
                      <span className="block text-xs font-mono tabular-nums text-emerald-400 mt-0.5">
                        ₹{presetInr}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Points Input + Live INR Payout Preview */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="wallet-withdraw-points"
                  className="block text-sm font-medium text-slate-200"
                >
                  Points to Withdraw
                </label>
                <div className="relative">
                  <Coins
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="wallet-withdraw-points"
                    type="number"
                    inputMode="numeric"
                    min={minWithdrawPoints}
                    max={availableToWithdraw}
                    step="1"
                    disabled={submitting || availableToWithdraw < minWithdrawPoints}
                    value={withdrawPointsInput}
                    onChange={(e) => {
                      setWithdrawPointsInput(e.target.value.replace(/\D/g, ''));
                      setFormError(null);
                    }}
                    placeholder={`Min ${minWithdrawPoints} Pts`}
                    className="w-full h-12 pl-10 pr-4 rounded-xl bg-[#0C0E13] border border-[#2E3646] focus:border-emerald-500 focus:outline-none text-base font-mono tabular-nums text-white disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-sm font-medium text-slate-200">
                  Payout Amount (INR)
                </span>
                <div className="h-12 px-4 rounded-xl bg-[#0C0E13] border border-emerald-500/35 flex items-center justify-between">
                  <span
                    data-testid="calculated-withdraw-inr"
                    className="inline-flex items-center gap-1.5 text-base font-bold font-mono tabular-nums text-emerald-400"
                  >
                    <IndianRupee className="w-4 h-4" aria-hidden="true" />
                    {calculatedWithdrawInr}
                  </span>
                  <span className="text-xs text-slate-400 font-mono">via UPI</span>
                </div>
              </div>
            </div>

            {/* Destination UPI ID & Account Holder Name */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="wallet-withdraw-upi"
                  className="block text-sm font-medium text-slate-200"
                >
                  Your UPI ID
                </label>
                <input
                  id="wallet-withdraw-upi"
                  type="text"
                  disabled={submitting}
                  value={withdrawUpiInput}
                  onChange={(e) => {
                    setWithdrawUpiInput(e.target.value);
                    setFormError(null);
                  }}
                  placeholder="yourname@okaxis / 9876543210@ybl"
                  className="w-full h-12 px-4 rounded-xl bg-[#0C0E13] border border-[#2E3646] focus:border-emerald-500 focus:outline-none text-sm font-mono text-white disabled:opacity-50"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="wallet-withdraw-name"
                  className="block text-sm font-medium text-slate-200"
                >
                  Account Holder Name (Optional)
                </label>
                <input
                  id="wallet-withdraw-name"
                  type="text"
                  maxLength={80}
                  disabled={submitting}
                  value={withdrawNameInput}
                  onChange={(e) => setWithdrawNameInput(e.target.value)}
                  placeholder="Name on UPI account"
                  className="w-full h-12 px-4 rounded-xl bg-[#0C0E13] border border-[#2E3646] focus:border-emerald-500 focus:outline-none text-sm text-white disabled:opacity-50"
                />
              </div>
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

            <button
              type="submit"
              disabled={submitting || availableToWithdraw < minWithdrawPoints}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              )}
              {calculatedWithdrawInr > 0
                ? `Request ₹${calculatedWithdrawInr} Payout`
                : 'Request Withdrawal'}
            </button>
          </form>
        </section>
      </div>
    );
  }

  /* =========================================================================
   * ADD POINTS — STEP 1: SELECT AMOUNT (Matching Video Add Coins Interior)
   * ========================================================================= */
  if (step === 'amount') {
    return (
      <div className="max-w-3xl mx-auto space-y-6 pb-[calc(8rem+env(safe-area-inset-bottom))] md:pb-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBackToOverview}
            className="inline-flex items-center gap-2 min-h-[44px] px-3 -ml-3 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-[#1B202B] transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to Wallet
          </button>
          <StepProgress activeStep="amount" />
        </div>

        <section
          aria-label="Select deposit amount"
          className="bg-[#10131A] border border-[#222938] rounded-2xl p-5 sm:p-7 space-y-6"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#202632] pb-4">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-wide">
              Add Points
            </h1>
            {settings && (
              <div className="text-xs text-slate-400 font-mono tabular-nums shrink-0">
                <span>
                  ₹{settings.minDeposit} – ₹{settings.maxDeposit}
                </span>
              </div>
            )}
          </div>

          {settingsLoading && !settings ? (
            <div className="py-10 flex items-center justify-center gap-3 text-sm text-slate-400">
              <Loader2 className="w-5 h-5 text-accent animate-spin" aria-hidden="true" />
              Loading deposit options...
            </div>
          ) : settingsError && !settings ? (
            <div
              role="alert"
              className="rounded-xl bg-rose-950/50 border border-rose-800/70 p-4 text-sm text-rose-200 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{settingsError}</span>
              </div>
              <button
                type="button"
                onClick={() => void refreshSettings()}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-lg bg-rose-900/60 hover:bg-rose-800/70 border border-rose-600/50 text-xs font-semibold text-white transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry
              </button>
            </div>
          ) : !settings ? (
            <div className="py-8 text-center space-y-3">
              <QrCode className="w-9 h-9 text-slate-500 mx-auto" aria-hidden="true" />
              <h2 className="font-display text-2xl font-bold text-white">
                Payment Settings Not Configured Yet
              </h2>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                The organizer has not published UPI deposit settings yet. Please check back shortly.
              </p>
              <button
                type="button"
                onClick={() => void refreshSettings()}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-xl bg-[#1F2532] hover:bg-[#2E384B] border border-[#394358] text-xs font-semibold text-white transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Refresh
              </button>
            </div>
          ) : (
            <form onSubmit={handleProceedToPayment} noValidate className="space-y-6">
              {!settings.isEnabled && (
                <div className="rounded-xl bg-amber-950/50 border border-amber-800/70 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Wallet top-ups are currently paused by the admin. Please wait until deposits
                    reopen.
                  </span>
                </div>
              )}

              {/* Large Centered Amount Box */}
              <div className="space-y-2">
                <label
                  htmlFor="wallet-amount"
                  className="block text-xs font-semibold tracking-wider text-slate-400"
                >
                  ENTER AMOUNT
                </label>
                <div className="relative">
                  <IndianRupee
                    className="w-5 h-5 text-accent absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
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
                    onChange={(e) => {
                      setAmountInput(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="0"
                    className="w-full h-16 pl-11 pr-4 rounded-2xl bg-[#0C0E13] border border-[#2E3646] focus:border-accent focus:outline-none text-3xl font-bold font-mono tabular-nums text-white disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Quick Select Amount Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {presets.map((preset) => {
                  const selected = amountInput === String(preset);
                  const presetPoints = calculateWalletPoints(preset, settings.pointsPerRupee);
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={!depositsOpen}
                      onClick={() => {
                        setAmountInput(String(preset));
                        setFormError(null);
                      }}
                      className={`min-h-[64px] px-4 py-3 rounded-xl border text-left transition-colors disabled:opacity-50 ${
                        selected
                          ? 'bg-accent/15 border-accent text-white font-bold'
                          : 'bg-[#0C0E13] border-[#2E3646] text-slate-200 hover:border-[#45516B]'
                      }`}
                    >
                      <span className="block font-mono text-lg font-bold tabular-nums leading-tight">
                        ₹{preset}
                      </span>
                      <span className="block text-xs font-mono tabular-nums text-accent mt-0.5">
                        +{formatPoints(presetPoints)} Pts
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Clean Money & Points Breakdown (No Conversion Ratios) */}
              <div className="rounded-2xl bg-[#0C0E13] border border-[#202632] divide-y divide-[#202632]">
                <div className="px-4 py-3 flex items-center justify-between text-sm">
                  <span className="text-slate-400">You pay</span>
                  <span className="font-mono tabular-nums font-semibold text-white">
                    ₹{numericAmount > 0 && Number.isFinite(numericAmount) ? numericAmount : 0}
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between text-sm">
                  <span className="text-slate-400">Points you get</span>
                  <span
                    data-testid="calculated-points-preview"
                    className="inline-flex items-center gap-1.5 font-mono tabular-nums font-bold text-accent"
                  >
                    <Coins className="w-4 h-4" aria-hidden="true" />
                    {formatPoints(calculatedPoints)} Pts
                  </span>
                </div>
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

              <button
                type="submit"
                disabled={!depositsOpen}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[50px] px-6 rounded-xl bg-gradient-to-r from-accent to-accent-deep hover:brightness-110 text-on-accent text-sm font-bold transition-all disabled:opacity-50 whitespace-nowrap"
              >
                {numericAmount > 0 && Number.isFinite(numericAmount)
                  ? `Proceed to Pay ₹${numericAmount}`
                  : 'Proceed to Pay'}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          )}
        </section>
      </div>
    );
  }

  /* =========================================================================
   * ADD POINTS — STEP 2: QR / UPI PAYMENT & 12-DIGIT UTR VERIFICATION
   * ========================================================================= */
  if (step === 'payment' && settings) {
    return (
      <div className="max-w-5xl mx-auto space-y-6 pb-[calc(8rem+env(safe-area-inset-bottom))] md:pb-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setStep('amount');
            }}
            className="inline-flex items-center gap-2 min-h-[44px] px-3 -ml-3 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-[#1B202B] transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Change Amount
          </button>
          <StepProgress activeStep="payment" />
        </div>

        {/* Selected Amount Summary Strip */}
        <div className="bg-[#10131A] border border-[#222938] rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div>
              <p className="text-xs text-slate-400">Amount to Pay</p>
              <p className="font-mono text-2xl font-bold text-white tabular-nums">
                ₹{numericAmount}
              </p>
            </div>
            <span className="hidden sm:block h-8 w-px bg-[#222938]" aria-hidden="true" />
            <div>
              <p className="text-xs text-slate-400">Points to Credit</p>
              <p className="font-mono text-2xl font-bold text-accent tabular-nums">
                +{formatPoints(calculatedPoints)} Pts
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setStep('amount');
            }}
            className="min-h-[40px] px-4 rounded-xl bg-[#0A0C10] hover:bg-[#171C26] border border-[#2A3242] text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap"
          >
            Edit Amount
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Panel: QR Code, Payee Name, Copyable UPI ID, Instructions */}
          <section
            aria-label="UPI payment details"
            className="lg:col-span-5 bg-[#10131A] border border-[#222938] rounded-2xl p-5 sm:p-6 space-y-5"
          >
            <h1 className="font-display text-2xl font-bold text-white">
              Scan &amp; Pay ₹{numericAmount}
            </h1>

            {settings.upiQrDataUrl ? (
              <div className="flex flex-col items-center gap-2.5">
                <div className="bg-white p-3 rounded-xl shadow-md">
                  <img
                    src={settings.upiQrDataUrl}
                    alt={`UPI QR code for ${settings.payeeName || 'Matrix Arena'}`}
                    referrerPolicy="no-referrer"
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
              <div className="rounded-xl bg-[#0C0E13] border border-[#202632] p-6 text-center text-xs text-slate-400">
                QR image not uploaded — use the UPI ID below to pay directly.
              </div>
            )}

            {/* Copyable UPI ID */}
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-400">Official UPI ID</span>
              <div className="flex items-center justify-between gap-2 bg-[#0C0E13] border border-[#2E3646] rounded-xl px-3.5 py-2">
                <span className="font-mono text-sm text-white truncate select-all">
                  {settings.upiId || 'Not set'}
                </span>
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  disabled={!settings.upiId}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-[#1F2532] hover:bg-[#2E384B] text-xs font-semibold text-slate-100 shrink-0 transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  {copiedUpi ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>

            {settings.instructions && (
              <div className="rounded-xl bg-[#0C0E13] border border-[#202632] p-3.5 space-y-1.5">
                <p className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                  Payment Instructions
                </p>
                <p className="text-xs text-slate-400 leading-relaxed whitespace-pre-line">
                  {settings.instructions}
                </p>
              </div>
            )}
          </section>

          {/* Right Panel: UTR / Transaction ID & Payment Screenshot Verification */}
          <section
            aria-label="Submit payment verification"
            className="lg:col-span-7 bg-[#10131A] border border-[#222938] rounded-2xl p-5 sm:p-6"
          >
            <h2 className="font-display text-2xl font-bold text-white">
              Submit Payment Proof
            </h2>

            <form onSubmit={handleSubmitTopup} noValidate className="mt-4 space-y-5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="wallet-utr"
                    className="block text-sm font-medium text-slate-200"
                  >
                    UTR Number or Transaction ID (TXN ID)
                  </label>
                  <span
                    className={`text-xs font-mono tabular-nums shrink-0 ${
                      utrInput.trim().length >= 6 ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {utrInput.trim().length >= 6
                      ? `${utrInput.trim().length} chars`
                      : paymentScreenshot
                        ? 'Optional'
                        : 'Min 6 chars'}
                  </span>
                </div>
                <input
                  id="wallet-utr"
                  type="text"
                  inputMode="text"
                  autoCapitalize="characters"
                  maxLength={64}
                  disabled={!depositsOpen || submitting}
                  value={utrInput}
                  onChange={(e) => {
                    setUtrInput(e.target.value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64));
                    setFormError(null);
                  }}
                  placeholder="12-digit UTR or FamPay / GPay / PhonePe TXN ID"
                  className="w-full h-12 px-4 rounded-xl bg-[#0C0E13] border border-[#2E3646] focus:border-accent focus:outline-none text-base font-mono tracking-wide text-white disabled:opacity-50"
                />
                <p className="text-xs text-slate-400 leading-relaxed">
                  Enter 12-digit UTR or any FamPay / GPay / PhonePe Transaction ID (min 6 chars). If you cannot find the UTR/TXN ID, upload a clear Payment Screenshot below.
                </p>
              </div>

              <ImageUploader
                label={
                  utrInput.trim().length > 0
                    ? 'Upload Payment Screenshot (Recommended)'
                    : 'Upload Payment Screenshot (Required if no UTR/TXN ID)'
                }
                helperText="Only payment receipts / UPI screenshots allowed (max 900px JPEG, < 180 KB)."
                value={paymentScreenshot}
                onChange={(res) => {
                  setPaymentScreenshot(res);
                  setFormError(null);
                }}
                maxWidth={900}
                maxHeight={900}
                quality={0.72}
                maxBytes={180 * 1024}
                forceJpeg
                strictDataUrlLimit
                accept="image/png,image/jpeg,image/webp"
                allowedMimeTypes={['image/png', 'image/jpeg', 'image/webp']}
                warnImage={verifyPaymentScreenshot}
                validatingLabel="Checking screenshot..."
              />

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-950/50 border border-rose-800/70 px-4 py-3 text-xs text-rose-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !depositsOpen}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[50px] px-6 rounded-xl bg-gradient-to-r from-accent to-accent-deep hover:brightness-110 text-on-accent text-sm font-bold transition-all disabled:opacity-50 whitespace-nowrap"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="w-4 h-4" aria-hidden="true" />
                )}
                Submit Payment for Verification
              </button>
            </form>
          </section>
        </div>
      </div>
    );
  }

  /* =========================================================================
   * OVERVIEW: WALLET BALANCE + QUICK ACTIONS + LIVE HISTORIES
   * ========================================================================= */
  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-[calc(8rem+env(safe-area-inset-bottom))] md:pb-8">
      {/* Wallet Hero Card */}
      <section
        aria-label="Wallet balance overview"
        className="bg-gradient-to-br from-[#141821] via-[#10131A] to-[#0B0D12] border border-[#222938] rounded-2xl p-5 sm:p-7 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-1">
            <p className="text-xs font-mono font-semibold tracking-wider text-accent uppercase">
              Wallet Balance
            </p>
            <h1
              data-testid="wallet-balance-value"
              className="font-display text-4xl sm:text-5xl font-bold text-white tabular-nums tracking-tight"
            >
              {balanceLoading ? '...' : `${formatPoints(balance)} Pts`}
            </h1>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleOpenAddPoints}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl bg-accent hover:brightness-110 text-on-accent text-sm font-bold transition-all whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add Points
            </button>

            <button
              type="button"
              onClick={handleOpenWithdraw}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl bg-[#1F2532] hover:bg-[#2E384B] border border-[#394358] text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <ArrowUpRight className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              Withdraw
            </button>
          </div>
        </div>

        {/* Compact Summary Strip */}
        <div className="pt-3.5 border-t border-[#202632] flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              Pending Top-Ups:{' '}
              <strong className="text-amber-400 font-mono tabular-nums">{pendingTopupCount}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              Pending Withdrawals:{' '}
              <strong className="text-emerald-400 font-mono tabular-nums">
                {pendingWithdrawalCount}
                {pendingWithdrawalPoints > 0 ? ` (${formatPoints(pendingWithdrawalPoints)} Pts)` : ''}
              </strong>
            </span>
          </div>
          <Link
            to="/payouts"
            className="text-xs font-semibold text-accent hover:text-accent-bright transition-colors whitespace-nowrap"
          >
            Match Prizes →
          </Link>
        </div>
      </section>

      {/* Paused Deposits Notice */}
      {settings && !settings.isEnabled && (
        <div className="rounded-xl bg-amber-950/50 border border-amber-800/70 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Wallet top-ups are currently paused by the admin. Please wait until deposits reopen.
          </span>
        </div>
      )}

      {/* Submission Confirmation Banner */}
      {successMsg && (
        <div
          role="status"
          className="rounded-xl bg-emerald-950/50 border border-emerald-800/70 px-4 py-3.5 text-xs text-emerald-200 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            aria-label="Dismiss confirmation"
            className="text-emerald-300/80 hover:text-emerald-100 p-1 -m-1"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Wallet Activity: Segmented Top-Ups & Withdrawals History */}
      <section
        id="wallet-activity"
        aria-label="Wallet history"
        className="bg-[#10131A] border border-[#222938] rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ReceiptText className="w-5 h-5 text-accent" aria-hidden="true" />
              <h2 className="font-display text-2xl font-bold text-white">Wallet Activity</h2>
            </div>
            {historyTab === 'withdrawals' && (
              <button
                type="button"
                onClick={() => void refreshWithdrawals()}
                disabled={withdrawalsLoading}
                aria-label="Refresh withdrawals"
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[#0C0E13] hover:bg-[#171C26] border border-[#242A37] text-xs font-semibold text-slate-300 transition-colors disabled:opacity-50 sm:hidden"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-emerald-400 ${withdrawalsLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            {historyTab === 'withdrawals' && (
              <button
                type="button"
                onClick={() => void refreshWithdrawals()}
                disabled={withdrawalsLoading}
                aria-label="Refresh withdrawals"
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-[#0C0E13] hover:bg-[#171C26] border border-[#242A37] text-xs font-semibold text-slate-300 transition-colors disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-emerald-400 ${withdrawalsLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            )}

            <div
              role="tablist"
              aria-label="Wallet activity filter"
              className="inline-flex items-center p-1 rounded-xl bg-[#0C0E13] border border-[#242A37]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={historyTab === 'topups'}
                onClick={() => setHistoryTab('topups')}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  historyTab === 'topups'
                    ? 'bg-gradient-to-r from-accent to-accent-deep text-on-accent font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Add Points ({topups.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={historyTab === 'withdrawals'}
                onClick={() => setHistoryTab('withdrawals')}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  historyTab === 'withdrawals'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Withdrawals ({withdrawals.length})
              </button>
            </div>
          </div>
        </div>

        {historyTab === 'topups' ? (
          topupsLoading ? (
            <div className="py-8 flex justify-center">
              <Loader2 className="w-5 h-5 text-accent animate-spin" aria-label="Loading history" />
            </div>
          ) : topupsError ? (
            <div className="rounded-xl bg-rose-950/40 border border-rose-800/60 px-4 py-3 text-xs text-rose-200">
              {topupsError}
            </div>
          ) : topups.length === 0 ? (
            <div className="rounded-xl bg-[#0C0E13] border border-[#202632] py-8 px-4 text-center">
              <p className="text-sm font-medium text-slate-400">No top-up requests yet</p>
            </div>
          ) : (
            <div className="divide-y divide-[#1E232E] border-t border-[#1E232E]">
              {topups.map((item) => {
                const displayNote = sanitizeAdminNote(item.adminNote);
                return (
                <div
                  key={item.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono text-base font-bold text-white tabular-nums">
                        ₹{item.amount}
                      </span>
                      <span className="text-xs font-semibold text-accent font-mono tabular-nums">
                        +{formatPoints(item.points)} Pts
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <StatusLabel status={item.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                      <span className="font-mono">
                        {item.utrNumber ? `UTR/TXN: ${item.utrNumber}` : 'Screenshot Proof'}
                      </span>
                      {item.utrNumber && item.paymentProofId && (
                        <>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className="text-emerald-400">Screenshot</span>
                        </>
                      )}
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span>{formatRecordDate(item.createdAt)}</span>
                    </div>
                    {displayNote && (
                      <p className="text-xs text-slate-300 bg-[#0C0E13] border border-[#202632] rounded-lg px-3 py-1.5 mt-1.5">
                        <span className="text-slate-400 font-medium">Admin Note: </span>
                        {displayNote}
                      </p>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )
        ) : withdrawalsLoading ? (
          <div className="py-8 flex justify-center">
            <Loader2 className="w-5 h-5 text-emerald-400 animate-spin" aria-label="Loading withdrawals" />
          </div>
        ) : withdrawalsError ? (
          <div className="rounded-xl bg-rose-950/40 border border-rose-800/60 px-4 py-3 text-xs text-rose-200">
            {withdrawalsError}
          </div>
        ) : withdrawals.length === 0 ? (
          <div className="rounded-xl bg-[#0C0E13] border border-[#202632] py-8 px-4 text-center">
            <p className="text-sm font-medium text-slate-400">No withdrawal requests yet</p>
          </div>
        ) : (
          <div className="divide-y divide-[#1E232E] border-t border-[#1E232E]">
            {withdrawals.map((item) => {
              const displayPayoutRef = sanitizePayoutReference(item.payoutReference);
              const displayNote = formatWithdrawalAdminNote(item.status, item.adminNote);
              return (
              <div
                key={item.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono text-base font-bold text-white tabular-nums">
                      ₹{item.amount}
                    </span>
                    <span
                      className={`text-xs font-semibold font-mono tabular-nums ${
                        item.status === 'rejected'
                          ? 'text-slate-400 line-through'
                          : item.status === 'pending'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }`}
                    >
                      {item.status === 'rejected'
                        ? `${formatPoints(item.points)} Pts`
                        : `-${formatPoints(item.points)} Pts`}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <StatusLabel status={item.status} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                    <span className="font-mono">UPI: {item.upiId}</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>{formatRecordDate(item.createdAt)}</span>
                  </div>
                  {displayPayoutRef && (
                    <p className="text-xs text-emerald-300 font-mono">
                      Payout UTR: {displayPayoutRef}
                    </p>
                  )}
                  {displayNote && (
                    <p className="text-xs text-slate-300 bg-[#0C0E13] border border-[#202632] rounded-lg px-3 py-1.5 mt-1.5">
                      <span className="text-slate-400 font-medium">Admin Note: </span>
                      {displayNote}
                    </p>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
