import type { PaymentSettings } from '../types/models';
import { UTR_REGEX } from './validation';

export function calculateWalletPoints(amount: number, pointsPerRupee: number): number {
  if (!Number.isFinite(amount) || !Number.isFinite(pointsPerRupee)) return 0;
  if (amount <= 0 || pointsPerRupee <= 0) return 0;
  return Math.floor(amount * pointsPerRupee);
}

export function formatPoints(points: number): string {
  const safe = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0;
  return new Intl.NumberFormat('en-IN').format(safe);
}

export interface TopupValidationResult {
  valid: boolean;
  error?: string;
  amount?: number;
  points?: number;
  utrNumber?: string;
}

export function validateWalletTopupForm(
  amountInput: string,
  utrInput: string,
  settings: Pick<PaymentSettings, 'isEnabled' | 'minDeposit' | 'maxDeposit' | 'pointsPerRupee'> | null,
): TopupValidationResult {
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

  const cleanUtr = utrInput.trim();
  if (!UTR_REGEX.test(cleanUtr)) {
    return {
      valid: false,
      error: 'Enter a valid 12-digit numeric UTR transaction reference number.',
    };
  }

  return {
    valid: true,
    amount: parsedAmount,
    points,
    utrNumber: cleanUtr,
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

export function sortTopupsNewestFirst<
  T extends { createdAt?: { toMillis?: () => number } | null },
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aMs = a.createdAt?.toMillis ? a.createdAt.toMillis() : Number.MAX_SAFE_INTEGER;
    const bMs = b.createdAt?.toMillis ? b.createdAt.toMillis() : Number.MAX_SAFE_INTEGER;
    return bMs - aMs;
  });
}
