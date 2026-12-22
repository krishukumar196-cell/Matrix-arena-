import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeterministicId,
  formatWithdrawalAdminNote,
  sanitizeAdminNote,
  sanitizePayoutReference,
  validateFfUid,
  validatePhone,
  validateSquadMembers,
  validateUpiId,
  validateUtr,
} from './validation';

test('validateFfUid enforces 8-12 numeric digits', () => {
  assert.equal(validateFfUid('12345678'), null);
  assert.equal(validateFfUid('123456789012'), null);
  assert.notEqual(validateFfUid('1234567'), null);
  assert.notEqual(validateFfUid('1234567890123'), null);
  assert.notEqual(validateFfUid('1234abcd'), null);
});

test('validateUtr enforces exact 12 numeric digits', () => {
  assert.equal(validateUtr('412345678901'), null);
  assert.notEqual(validateUtr('41234567890'), null);
  assert.notEqual(validateUtr('41234567890A'), null);
});

test('validateUpiId and validatePhone validate expected formats', () => {
  assert.equal(validateUpiId('proplayer@okicici'), null);
  assert.notEqual(validateUpiId('not-a-upi'), null);
  assert.equal(validatePhone('+919876543210'), null);
  assert.equal(validatePhone('9876543210'), null);
  assert.notEqual(validatePhone('12345'), null);
});

test('validateSquadMembers enforces mode player count and unique UIDs', () => {
  assert.equal(
    validateSquadMembers('BR_SOLO', [{ ign: 'BooyahKing', uid: '123456789' }]),
    null,
  );
  assert.notEqual(
    validateSquadMembers('BR_DUO', [{ ign: 'BooyahKing', uid: '123456789' }]),
    null,
  );
  assert.notEqual(
    validateSquadMembers('BR_DUO', [
      { ign: 'PlayerOne', uid: '123456789' },
      { ign: 'PlayerTwo', uid: '123456789' },
    ]),
    null,
  );
  assert.equal(
    validateSquadMembers('BR_SQUAD', [
      { ign: 'P1', uid: '11111111' },
      { ign: 'P2', uid: '22222222' },
      { ign: 'P3', uid: '33333333' },
      { ign: 'P4', uid: '44444444' },
    ]),
    null,
  );
});

test('buildDeterministicId formats tournamentId_userId', () => {
  assert.equal(buildDeterministicId('tourney1', 'user99'), 'tourney1_user99');
});

test('sanitizeAdminNote strips automated Telegram Bot notes while preserving real admin notes', () => {
  assert.equal(sanitizeAdminNote('Approved via Telegram Bot'), '');
  assert.equal(sanitizeAdminNote('Approved by Telegram Bot'), '');
  assert.equal(sanitizeAdminNote('Paid via Telegram Bot'), '');
  assert.equal(sanitizeAdminNote('Rejected via Telegram Bot'), '');
  assert.equal(sanitizeAdminNote('Updated via Telegram Bot'), '');
  assert.equal(sanitizeAdminNote('Marked paid via Telegram'), '');
  assert.equal(sanitizeAdminNote('Top-up approved from Telegram bot (@admin)'), '');
  assert.equal(sanitizeAdminNote('Payment rejected via Telegram Bot.'), '');
  assert.equal(sanitizeAdminNote('Withdrawal paid via TG Bot'), '');
  assert.equal(sanitizeAdminNote('Telegram Bot: Approved'), '');
  assert.equal(sanitizeAdminNote('Telegram Bot - Rejected'), '');
  assert.equal(sanitizeAdminNote('Telegram Bot'), '');
  assert.equal(sanitizeAdminNote('Invalid screenshot (Rejected via Telegram Bot)'), 'Invalid screenshot');
  assert.equal(sanitizeAdminNote('Wrong UTR - Rejected via Telegram Bot'), 'Wrong UTR');
  assert.equal(sanitizeAdminNote('Rejected via Telegram Bot: Invalid UTR'), 'Invalid UTR');
  assert.equal(sanitizeAdminNote('Invalid proof rejected via Telegram Bot'), 'Invalid proof');
  assert.equal(sanitizeAdminNote('Approved via Telegram Bot (TXN verified)'), 'TXN verified');
  assert.equal(sanitizeAdminNote('Verified manually by admin'), 'Verified manually by admin');
  assert.equal(
    sanitizeAdminNote('Join our official Telegram channel @matrixarena for live updates'),
    'Join our official Telegram channel @matrixarena for live updates',
  );
  assert.equal(sanitizeAdminNote('Telegram 1-Tap Payout'), '');
  assert.equal(sanitizeAdminNote('Telegram 1-Tap Withdrawal'), '');
});

test('sanitizePayoutReference removes Telegram 1-Tap labels and keeps real UTRs', () => {
  assert.equal(sanitizePayoutReference('Telegram 1-Tap Payout'), '');
  assert.equal(sanitizePayoutReference('Telegram 1-Tap Withdrawal'), '');
  assert.equal(sanitizePayoutReference('1-Tap Payout via Telegram'), '');
  assert.equal(sanitizePayoutReference('412345678901'), '412345678901');
  assert.equal(sanitizePayoutReference('UPI998877'), 'UPI998877');
});

test('formatWithdrawalAdminNote shows APPROVED & PAID TO UPI when withdrawal is approved or paid', () => {
  assert.equal(formatWithdrawalAdminNote('approved', 'Approved & Deducted'), 'APPROVED & PAID TO UPI');
  assert.equal(formatWithdrawalAdminNote('approved', ''), 'APPROVED & PAID TO UPI');
  assert.equal(formatWithdrawalAdminNote('paid', 'Paid via Telegram Bot'), 'APPROVED & PAID TO UPI');
  assert.equal(formatWithdrawalAdminNote('approved', 'APPROVED & PAID TO UPI'), 'APPROVED & PAID TO UPI');
  assert.equal(
    formatWithdrawalAdminNote('rejected', 'Invalid or Inactive UPI ID'),
    'Invalid or Inactive UPI ID',
  );
  assert.equal(formatWithdrawalAdminNote('pending', ''), '');
});


