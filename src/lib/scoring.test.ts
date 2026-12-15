import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PRIZE_BREAKDOWN,
  DEFAULT_SCORING_RULES,
  calculatePoints,
  calculatePrize,
  calculateTotalEntryFee,
  canRevealRoom,
  formatCountdown,
  getOrdinalKey,
  getRequiredSquadSize,
  getSlotAvailability,
  sortLeaderboard,
} from './scoring';

test('getRequiredSquadSize maps Free Fire modes accurately', () => {
  assert.equal(getRequiredSquadSize('BR_SOLO'), 1);
  assert.equal(getRequiredSquadSize('BR_DUO'), 2);
  assert.equal(getRequiredSquadSize('BR_SQUAD'), 4);
  assert.equal(getRequiredSquadSize('CS_SQUAD'), 4);
});

test('calculateTotalEntryFee multiplies per-player entry fee by squad size', () => {
  assert.equal(calculateTotalEntryFee(20, 'BR_SOLO'), 20);
  assert.equal(calculateTotalEntryFee(20, 'BR_DUO'), 40);
  assert.equal(calculateTotalEntryFee(20, 'BR_SQUAD'), 80);
  assert.equal(calculateTotalEntryFee(25, 'CS_SQUAD'), 100);
  assert.equal(calculateTotalEntryFee(0, 'BR_SQUAD'), 0);
});

test('calculatePoints computes placement + kill points from tournament rules', () => {
  const booyah = calculatePoints(1, 8, DEFAULT_SCORING_RULES);
  assert.deepEqual(booyah, { placementPoints: 12, killPoints: 8, totalPoints: 20 });

  const outsideTop10 = calculatePoints(14, 5, DEFAULT_SCORING_RULES);
  assert.deepEqual(outsideTop10, { placementPoints: 0, killPoints: 5, totalPoints: 5 });
});

test('calculatePrize combines placement breakdown and per-kill rewards', () => {
  assert.equal(calculatePrize(1, 6, DEFAULT_PRIZE_BREAKDOWN, 15), 590);
  assert.equal(calculatePrize(2, 4, DEFAULT_PRIZE_BREAKDOWN, 15), 360);
  assert.equal(calculatePrize(7, 3, DEFAULT_PRIZE_BREAKDOWN, 20), 60);
  assert.equal(getOrdinalKey(11), '11th');
  assert.equal(getOrdinalKey(3), '3rd');
});

test('sortLeaderboard ranks by totalPoints DESC, rankPosition ASC, kills DESC', () => {
  const sorted = sortLeaderboard([
    { teamName: 'Alpha', totalPoints: 18, rankPosition: 2, kills: 9 },
    { teamName: 'Bravo', totalPoints: 18, rankPosition: 1, kills: 6 },
    { teamName: 'Charlie', totalPoints: 22, rankPosition: 1, kills: 10 },
    { teamName: 'Delta', totalPoints: 18, rankPosition: 2, kills: 11 },
  ]);
  assert.deepEqual(
    sorted.map((r) => r.teamName),
    ['Charlie', 'Bravo', 'Delta', 'Alpha'],
  );
});

test('canRevealRoom enforces approved payment, published flag, and revealAt timestamp', () => {
  const revealAt = 1_700_000_000_000;
  assert.equal(canRevealRoom('pending', true, revealAt, revealAt + 1000), false);
  assert.equal(canRevealRoom('rejected', true, revealAt, revealAt + 1000), false);
  assert.equal(canRevealRoom('approved', false, revealAt, revealAt + 1000), false);
  assert.equal(canRevealRoom('approved', true, revealAt, revealAt - 1000), false);
  assert.equal(canRevealRoom('approved', true, revealAt, revealAt), true);
  assert.equal(canRevealRoom('approved', true, revealAt, revealAt + 5000), true);
});

test('formatCountdown and getSlotAvailability handle boundaries', () => {
  const now = 1_000_000;
  const past = formatCountdown(now - 500, now);
  assert.equal(past.isPast, true);
  assert.equal(past.label, 'Started');

  const future = formatCountdown(now + (2 * 3600 + 5 * 60 + 9) * 1000, now);
  assert.equal(future.isPast, false);
  assert.equal(future.label, '02:05:09');

  assert.deepEqual(getSlotAvailability(48, 48), { remaining: 0, percentage: 100, isFull: true });
  assert.deepEqual(getSlotAvailability(12, 48), { remaining: 36, percentage: 25, isFull: false });
});
