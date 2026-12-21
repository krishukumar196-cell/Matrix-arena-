import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MOBILE_NAV_ORDER,
  isDefaultMobileNavOrder,
  isValidMobileNavOrder,
  normalizeMobileNavOrder,
  swapMobileNavTabs,
} from './mobileNavOrder.ts';

test('DEFAULT_MOBILE_NAV_ORDER matches expected 5 bottom navigation tabs', () => {
  assert.deepEqual(DEFAULT_MOBILE_NAV_ORDER, ['ranks', 'wallet', 'lobby', 'matches', 'profile']);
  assert.equal(isDefaultMobileNavOrder(DEFAULT_MOBILE_NAV_ORDER), true);
});

test('isValidMobileNavOrder and normalizeMobileNavOrder reject corrupted or incomplete arrays', () => {
  assert.equal(isValidMobileNavOrder(['matches', 'wallet', 'lobby', 'ranks', 'profile']), true);
  assert.equal(isValidMobileNavOrder(['ranks', 'wallet', 'lobby', 'matches']), false);
  assert.equal(isValidMobileNavOrder(['ranks', 'ranks', 'lobby', 'matches', 'profile']), false);
  assert.equal(isValidMobileNavOrder(['ranks', 'wallet', 'unknown', 'matches', 'profile']), false);
  assert.equal(isValidMobileNavOrder(null), false);

  assert.deepEqual(normalizeMobileNavOrder(['invalid']), DEFAULT_MOBILE_NAV_ORDER);
  assert.deepEqual(
    normalizeMobileNavOrder(['matches', 'wallet', 'lobby', 'ranks', 'profile']),
    ['matches', 'wallet', 'lobby', 'ranks', 'profile'],
  );
});

test('swapMobileNavTabs cleanly exchanges any two valid slots and ignores out-of-bounds indices', () => {
  const swapped = swapMobileNavTabs(DEFAULT_MOBILE_NAV_ORDER, 3, 2);
  assert.deepEqual(swapped, ['ranks', 'wallet', 'matches', 'lobby', 'profile']);
  assert.equal(isDefaultMobileNavOrder(swapped), false);

  const swappedEnds = swapMobileNavTabs(swapped, 0, 4);
  assert.deepEqual(swappedEnds, ['profile', 'wallet', 'matches', 'lobby', 'ranks']);

  assert.deepEqual(swapMobileNavTabs(DEFAULT_MOBILE_NAV_ORDER, 2, 2), DEFAULT_MOBILE_NAV_ORDER);
  assert.deepEqual(swapMobileNavTabs(DEFAULT_MOBILE_NAV_ORDER, -1, 2), DEFAULT_MOBILE_NAV_ORDER);
  assert.deepEqual(swapMobileNavTabs(DEFAULT_MOBILE_NAV_ORDER, 1, 9), DEFAULT_MOBILE_NAV_ORDER);
});
