import type { PaymentSettings, WalletTopupStatus } from '../types/models';
import { TXN_ID_REGEX, validateUpiId } from './validation';

export function calculateWalletPoints(amount: number, pointsPerRupee: number): number {
  if (!Number.isFinite(amount) || !Number.isFinite(pointsPerRupee)) return 0;
  if (amount <= 0 || pointsPerRupee <= 0) return 0;
  return Math.floor(amount * pointsPerRupee);
}

export function calculateWithdrawalInr(points: number, pointsPerRupee: number): number {
  if (!Number.isFinite(points) || !Number.isFinite(pointsPerRupee)) return 0;
  if (points <= 0 || pointsPerRupee <= 0) return 0;
  return Math.round((points / pointsPerRupee) * 100) / 100;
}

export function formatPoints(points: number): string {
  const safe = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0;
  return new Intl.NumberFormat('en-IN').format(safe);
}

export interface AmountStepValidationResult {
  valid: boolean;
  error?: string;
  amount?: number;
  points?: number;
}

export interface TopupValidationResult extends AmountStepValidationResult {
  utrNumber?: string;
}

export function validateWalletAmountStep(
  amountInput: string,
  settings: Pick<PaymentSettings, 'isEnabled' | 'minDeposit' | 'maxDeposit' | 'pointsPerRupee'> | null,
): AmountStepValidationResult {
  if (!settings) {
    return {
      valid: false,
      error: 'Payment settings have not been configured by the admin yet.',
    };
  }

  if (!settings.isEnabled) {
    return {
      valid: false,
      error: 'Wallet deposits are temporarily paused by the organizer.',
    };
  }

  const parsedAmount = Number(amountInput.trim());
  if (!amountInput.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return {
      valid: false,
      error: 'Enter a valid deposit amount in INR.',
    };
  }

  const minDeposit = Number.isFinite(settings.minDeposit) && settings.minDeposit > 0 ? settings.minDeposit : 1;
  const maxDeposit = Number.isFinite(settings.maxDeposit) && settings.maxDeposit > 0 ? settings.maxDeposit : 100000;

  if (parsedAmount < minDeposit) {
    return {
      valid: false,
      error: `Minimum deposit amount is ₹${minDeposit}.`,
    };
  }

  if (parsedAmount > maxDeposit) {
    return {
      valid: false,
      error: `Maximum deposit amount is ₹${maxDeposit}.`,
    };
  }

  const points = calculateWalletPoints(parsedAmount, settings.pointsPerRupee);
  if (points <= 0) {
    return {
      valid: false,
      error: 'Calculated points must be greater than zero.',
    };
  }

  return {
    valid: true,
    amount: parsedAmount,
    points,
  };
}

export function validateWalletTopupForm(
  amountInput: string,
  utrInput: string,
  settings: Pick<PaymentSettings, 'isEnabled' | 'minDeposit' | 'maxDeposit' | 'pointsPerRupee'> | null,
  hasProofScreenshot = false,
): TopupValidationResult {
  const amountCheck = validateWalletAmountStep(amountInput, settings);
  if (!amountCheck.valid || !amountCheck.amount || !amountCheck.points) {
    return amountCheck;
  }

  const cleanUtr = utrInput.trim();
  if (!cleanUtr) {
    if (!hasProofScreenshot) {
      return {
        valid: false,
        error:
          'Enter a UTR / Transaction ID (min 6 chars) or upload a Payment Screenshot below.',
      };
    }
    return {
      valid: true,
      amount: amountCheck.amount,
      points: amountCheck.points,
      utrNumber: '',
    };
  }

  if (!TXN_ID_REGEX.test(cleanUtr)) {
    return {
      valid: false,
      error:
        'UTR / Transaction ID must be at least 6 characters (letters, numbers, - or _ only), or leave it blank and upload a Payment Screenshot.',
    };
  }

  return {
    valid: true,
    amount: amountCheck.amount,
    points: amountCheck.points,
    utrNumber: cleanUtr,
  };
}

export interface WithdrawalValidationResult {
  valid: boolean;
  error?: string;
  points?: number;
  amount?: number;
  upiId?: string;
}

export function validateWalletWithdrawalForm(params: {
  pointsInput: string;
  upiInput: string;
  walletBalance: number;
  pendingWithdrawalPoints?: number;
  pointsPerRupee?: number;
  minWithdrawPoints?: number;
}): WithdrawalValidationResult {
  const safeBalance = Number.isFinite(params.walletBalance) ? Math.max(0, Math.floor(params.walletBalance)) : 0;
  const pending = Number.isFinite(params.pendingWithdrawalPoints ?? 0)
    ? Math.max(0, Math.floor(params.pendingWithdrawalPoints ?? 0))
    : 0;
  const available = Math.max(0, safeBalance - pending);
  const rate = Number.isFinite(params.pointsPerRupee ?? 1) && (params.pointsPerRupee ?? 1) > 0
    ? (params.pointsPerRupee as number)
    : 1;
  const minPts = Number.isFinite(params.minWithdrawPoints ?? 10) && (params.minWithdrawPoints ?? 10) > 0
    ? Math.floor(params.minWithdrawPoints as number)
    : 10;

  if (available <= 0) {
    return {
      valid: false,
      error: pending > 0
        ? 'All of your wallet points are already reserved in pending withdrawal requests.'
        : 'Your wallet balance is 0 Pts. Win matches or add points before withdrawing.',
    };
  }

  const trimmedPts = params.pointsInput.trim();
  const parsedPts = Number(trimmedPts);
  if (!trimmedPts || !Number.isInteger(parsedPts) || parsedPts <= 0) {
    return {
      valid: false,
      error: 'Enter a valid whole number of points to withdraw.',
    };
  }

  if (parsedPts < minPts) {
    return {
      valid: false,
      error: `Minimum withdrawal is ${formatPoints(minPts)} Pts.`,
    };
  }

  if (parsedPts > available) {
    return {
      valid: false,
      error: `You only have ${formatPoints(available)} Pts available to withdraw.`,
    };
  }

  const cleanUpi = params.upiInput.trim();
  const upiError = validateUpiId(cleanUpi);
  if (upiError) {
    return {
      valid: false,
      error: upiError,
    };
  }

  const amount = calculateWithdrawalInr(parsedPts, rate);
  if (amount <= 0) {
    return {
      valid: false,
      error: 'Withdrawal amount must be greater than ₹0.',
    };
  }

  return {
    valid: true,
    points: parsedPts,
    amount,
    upiId: cleanUpi,
  };
}

export function getDepositPresets(minDeposit: number, maxDeposit: number): number[] {
  const safeMin = Number.isFinite(minDeposit) && minDeposit > 0 ? minDeposit : 10;
  const safeMax = Number.isFinite(maxDeposit) && maxDeposit >= safeMin ? maxDeposit : 50000;
  const candidates = [20, 50, 100, 250, 500, 1000, 2000];
  const filtered = candidates.filter((v) => v >= safeMin && v <= safeMax).slice(0, 4);
  if (filtered.length > 0) return filtered;
  return [safeMin];
}

export function getWithdrawPresets(availablePoints: number, minWithdrawPoints = 10): number[] {
  const safeMin = Number.isFinite(minWithdrawPoints) && minWithdrawPoints > 0 ? Math.floor(minWithdrawPoints) : 10;
  const safeAvail = Number.isFinite(availablePoints) ? Math.max(0, Math.floor(availablePoints)) : 0;
  const candidates = [50, 100, 250, 500, 1000, 2000];
  const filtered = candidates.filter((v) => v >= safeMin && (safeAvail === 0 || v <= safeAvail)).slice(0, 4);
  if (filtered.length > 0) return filtered;
  if (safeAvail >= safeMin) return [safeAvail];
  return [safeMin];
}

export function sortTopupsNewestFirst<
  T extends { createdAt?: { toMillis?: () => number } | null },
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aMs = a.createdAt?.toMillis ? a.createdAt.toMillis() : Number.MAX_SAFE_INTEGER;
    const bMs = b.createdAt?.toMillis ? b.createdAt.toMillis() : Number.MAX_SAFE_INTEGER;
    return bMs - aMs;
  });
}

export function normalizeWalletTopupStatus(raw: unknown): WalletTopupStatus {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'approved' || s === 'paid' || s === 'success' || s === 'completed') {
    return 'approved';
  }
  if (s === 'rejected') return 'rejected';
  if (s === 'cancelled' || s === 'canceled') return 'cancelled';
  if (s === 'expired' || s === 'timeout') return 'expired';
  if (s === 'failed' || s === 'error') return 'failed';
  return 'pending';
}

export function resolveWalletTopupDisplayStatus(
  item: { id: string; utrNumber?: string; clientOrderId?: string; status: WalletTopupStatus },
  localOverrides?: Record<string, WalletTopupStatus>,
): WalletTopupStatus {
  const normalized = normalizeWalletTopupStatus(item.status);
  if (normalized !== 'pending' || !localOverrides) return normalized;

  const keys = [item.id, item.clientOrderId, item.utrNumber].filter(
    (k): k is string => typeof k === 'string' && k.trim().length > 0,
  );
  for (const key of keys) {
    const override = localOverrides[key.trim()];
    if (override && override !== 'pending') {
      return override;
    }
  }
  return normalized;
}
