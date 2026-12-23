import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateWalletPoints,
  calculateWithdrawalInr,
  formatPoints,
  getDepositPresets,
  getWithdrawPresets,
  normalizeWalletTopupStatus,
  resolveWalletTopupDisplayStatus,
  sortTopupsNewestFirst,
  validateWalletAmountStep,
  validateWalletTopupForm,
  validateWalletWithdrawalForm,
} from './wallet';

test('calculateWalletPoints floors amount * pointsPerRupee and guards invalid values', () => {
  assert.equal(calculateWalletPoints(100, 1), 100);
  assert.equal(calculateWalletPoints(49.9, 2), 99);
  assert.equal(calculateWalletPoints(50, 10), 500);
  assert.equal(calculateWalletPoints(0, 10), 0);
  assert.equal(calculateWalletPoints(-25, 10), 0);
  assert.equal(calculateWalletPoints(Number.NaN, 10), 0);
});

test('calculateWithdrawalInr converts points to INR accurately', () => {
  assert.equal(calculateWithdrawalInr(100, 1), 100);
  assert.equal(calculateWithdrawalInr(250, 2), 125);
  assert.equal(calculateWithdrawalInr(100, 3), 33.33);
  assert.equal(calculateWithdrawalInr(0, 1), 0);
  assert.equal(calculateWithdrawalInr(-10, 1), 0);
});

test('validateWalletAmountStep validates amount bounds and enabled status before payment step', () => {
  const settings = {
    isEnabled: true,
    minDeposit: 20,
    maxDeposit: 5000,
    pointsPerRupee: 2,
  };

  assert.equal(validateWalletAmountStep('', settings).valid, false);
  assert.equal(validateWalletAmountStep('10', settings).valid, false);
  assert.equal(validateWalletAmountStep('6000', settings).valid, false);
  assert.equal(validateWalletAmountStep('100', { ...settings, isEnabled: false }).valid, false);

  const ok = validateWalletAmountStep('150', settings);
  assert.equal(ok.valid, true);
  assert.equal(ok.amount, 150);
  assert.equal(ok.points, 300);
});

test('validateWalletTopupForm accepts 12-digit UTR, alphanumeric TXN ID (>=6 chars), or payment screenshot', () => {
  const settings = {
    isEnabled: true,
    minDeposit: 20,
    maxDeposit: 5000,
    pointsPerRupee: 1,
  };

  assert.equal(validateWalletTopupForm('100', '123456789012', null).valid, false);
  assert.equal(
    validateWalletTopupForm('100', '123456789012', { ...settings, isEnabled: false }).valid,
    false,
  );
  assert.equal(validateWalletTopupForm('10', '123456789012', settings).valid, false);
  assert.equal(validateWalletTopupForm('10000', '123456789012', settings).valid, false);
  // Missing both TXN ID and screenshot is rejected
  assert.equal(validateWalletTopupForm('100', '', settings, false).valid, false);
  // Short TXN ID (< 6 chars) is rejected even if screenshot present
  assert.equal(validateWalletTopupForm('100', '12345', settings, false).valid, false);
  assert.equal(validateWalletTopupForm('100', 'TXN12', settings, true).valid, false);

  // Alphanumeric TXN ID accepted (FamPay / GPay / PhonePe)
  const txnOk = validateWalletTopupForm('100', 'FMP_2412-ABC99', settings, false);
  assert.equal(txnOk.valid, true);
  assert.equal(txnOk.utrNumber, 'FMP_2412-ABC99');

  // Screenshot-only submission accepted with empty utrNumber
  const screenshotOnly = validateWalletTopupForm('150', '   ', settings, true);
  assert.equal(screenshotOnly.valid, true);
  assert.equal(screenshotOnly.utrNumber, '');

  const ok = validateWalletTopupForm('250', '412345678901', {
    ...settings,
    pointsPerRupee: 2,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.amount, 250);
  assert.equal(ok.points, 500);
  assert.equal(ok.utrNumber, '412345678901');
});

test('validateWalletWithdrawalForm enforces balance, pending lock, minimum points, and UPI ID', () => {
  assert.equal(
    validateWalletWithdrawalForm({
      pointsInput: '100',
      upiInput: 'player@okaxis',
      walletBalance: 0,
    }).valid,
    false,
  );

  assert.equal(
    validateWalletWithdrawalForm({
      pointsInput: '100',
      upiInput: 'player@okaxis',
      walletBalance: 150,
      pendingWithdrawalPoints: 100,
    }).valid,
    false,
  );

  assert.equal(
    validateWalletWithdrawalForm({
      pointsInput: '5',
      upiInput: 'player@okaxis',
      walletBalance: 500,
      minWithdrawPoints: 50,
    }).valid,
    false,
  );

  assert.equal(
    validateWalletWithdrawalForm({
      pointsInput: '100',
      upiInput: 'invalid-upi',
      walletBalance: 500,
    }).valid,
    false,
  );

  const ok = validateWalletWithdrawalForm({
    pointsInput: '200',
    upiInput: 'blaze.ff@ybl',
    walletBalance: 500,
    pendingWithdrawalPoints: 100,
    pointsPerRupee: 2,
    minWithdrawPoints: 50,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.points, 200);
  assert.equal(ok.amount, 100);
  assert.equal(ok.upiId, 'blaze.ff@ybl');
});

test('formatPoints, getDepositPresets, and getWithdrawPresets handle bounds cleanly', () => {
  assert.equal(formatPoints(0), '0');
  assert.equal(formatPoints(12500), '12,500');
  assert.equal(formatPoints(-10), '0');
  assert.deepEqual(getDepositPresets(50, 500), [50, 100, 250, 500]);
  assert.deepEqual(getDepositPresets(7500, 10000), [7500]);
  assert.deepEqual(getWithdrawPresets(300, 50), [50, 100, 250]);
  assert.deepEqual(getWithdrawPresets(35, 20), [35]);
});

test('sortTopupsNewestFirst orders pending/newest records first', () => {
  const sorted = sortTopupsNewestFirst([
    { id: 'old', createdAt: { toMillis: () => 1000 } },
    { id: 'pending-local', createdAt: null },
    { id: 'mid', createdAt: { toMillis: () => 2000 } },
  ]);
  assert.deepEqual(
    sorted.map((item) => item.id),
    ['pending-local', 'mid', 'old'],
  );
});

test('normalizeWalletTopupStatus and resolveWalletTopupDisplayStatus handle cancelled and expired orders', () => {
  assert.equal(normalizeWalletTopupStatus('canceled'), 'cancelled');
  assert.equal(normalizeWalletTopupStatus('CANCELLED'), 'cancelled');
  assert.equal(normalizeWalletTopupStatus('expired'), 'expired');
  assert.equal(normalizeWalletTopupStatus('failed'), 'failed');
  assert.equal(normalizeWalletTopupStatus('paid'), 'approved');
  assert.equal(normalizeWalletTopupStatus('pending'), 'pending');

  assert.equal(
    resolveWalletTopupDisplayStatus(
      { id: 'doc-1', utrNumber: 'ORD_99', status: 'pending' },
      { ORD_99: 'cancelled' },
    ),
    'cancelled',
  );
  assert.equal(
    resolveWalletTopupDisplayStatus(
      { id: 'doc-2', clientOrderId: 'ORD_100', status: 'pending' },
      { ORD_100: 'expired' },
    ),
    'expired',
  );
  // Server-approved status must never be downgraded by a local override.
  assert.equal(
    resolveWalletTopupDisplayStatus(
      { id: 'doc-3', utrNumber: 'ORD_101', status: 'approved' },
      { ORD_101: 'cancelled' },
    ),
    'approved',
  );
});
