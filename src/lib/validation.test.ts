import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeterministicId,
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
