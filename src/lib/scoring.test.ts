import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PRIZE_BREAKDOWN,
  DEFAULT_SCORING_RULES,
  aggregatePlayerRankings,
  calculatePoints,
  calculatePrize,
  calculateTotalEntryFee,
  canRevealRoom,
  decodeCustomFolderParam,
  encodeCustomFolderParam,
  extractCustomFolderLabel,
  formatCountdown,
  formatMapLabel,
  formatModeLabel,
  getOrdinalKey,
  getRequiredSquadSize,
  getSlotAvailability,
  getTournamentPosterUrl,
  isClashSquadMode,
  isCsOrLoneWolfMode,
  isLoneWolfMode,
  matchesTournamentModeFilter,
  parseTournamentRuleMeta,
  sortLeaderboard,
} from './scoring';

test('getRequiredSquadSize maps Free Fire BR, CS, and Lone Wolf modes accurately', () => {
  assert.equal(getRequiredSquadSize('BR_SOLO'), 1);
  assert.equal(getRequiredSquadSize('BR_DUO'), 2);
  assert.equal(getRequiredSquadSize('BR_SQUAD'), 4);
  assert.equal(getRequiredSquadSize('CS_1V1'), 1);
  assert.equal(getRequiredSquadSize('CS_2V2'), 2);
  assert.equal(getRequiredSquadSize('CS_SQUAD'), 4);
  assert.equal(getRequiredSquadSize('LONE_WOLF_1V1'), 1);
  assert.equal(getRequiredSquadSize('LONE_WOLF_2V2'), 2);
});

test('calculateTotalEntryFee multiplies per-player entry fee by squad size', () => {
  assert.equal(calculateTotalEntryFee(20, 'BR_SOLO'), 20);
  assert.equal(calculateTotalEntryFee(20, 'BR_DUO'), 40);
  assert.equal(calculateTotalEntryFee(20, 'BR_SQUAD'), 80);
  assert.equal(calculateTotalEntryFee(30, 'CS_1V1'), 30);
  assert.equal(calculateTotalEntryFee(30, 'CS_2V2'), 60);
  assert.equal(calculateTotalEntryFee(25, 'CS_SQUAD'), 100);
  assert.equal(calculateTotalEntryFee(50, 'LONE_WOLF_1V1'), 50);
  assert.equal(calculateTotalEntryFee(50, 'LONE_WOLF_2V2'), 100);
  assert.equal(calculateTotalEntryFee(0, 'BR_SQUAD'), 0);
});

test('parseTournamentRuleMeta and mode/map helpers parse Admin Panel format tags', () => {
  const parsed = parseTournamentRuleMeta('[FORMAT: Lone Wolf 1v1 | MAP: Iron Cage]\nNo grenades allowed.');
  assert.equal(parsed.formatLabel, 'Lone Wolf 1v1');
  assert.equal(parsed.mapLabel, 'Iron Cage');
  assert.equal(parsed.folderLabel, null);
  assert.equal(parsed.cleanRules, 'No grenades allowed.');

  assert.equal(isLoneWolfMode('BR_SOLO', '[FORMAT: Lone Wolf 1v1 | MAP: Iron Cage]'), true);
  assert.equal(isCsOrLoneWolfMode('BR_SOLO', '[FORMAT: Lone Wolf 1v1 | MAP: Iron Cage]'), true);
  assert.equal(isClashSquadMode('CS_2V2', ''), true);
  assert.equal(isCsOrLoneWolfMode('BR_SQUAD', 'Standard BR rules'), false);
  assert.equal(formatModeLabel('BR_SOLO', '[FORMAT: CS 1v1 | MAP: Bermuda]'), 'CS 1v1');
  assert.equal(formatMapLabel('Bermuda', '[FORMAT: Lone Wolf 1v1 | MAP: Iron Cage]'), 'Iron Cage');
});

test('custom Admin folders like [FOLDER: UMP Headshot] or custom [FORMAT] are extracted and filtered cleanly', () => {
  const folderRules = '[FOLDER: UMP Headshot]\nUMP only, headshot counts.';
  assert.equal(extractCustomFolderLabel(folderRules), 'UMP Headshot');
  assert.equal(parseTournamentRuleMeta(folderRules).cleanRules, 'UMP only, headshot counts.');

  const param = encodeCustomFolderParam('UMP Headshot');
  assert.equal(decodeCustomFolderParam(param), 'UMP HEADSHOT');
  assert.equal(matchesTournamentModeFilter('CS_1V1', folderRules, param), true);
  assert.equal(matchesTournamentModeFilter('CS_1V1', 'Normal CS rules', param), false);

  const customFormatRules = '[FORMAT: One Tap Only | MAP: Iron Cage]\nDesert Eagle only.';
  assert.equal(extractCustomFolderLabel(customFormatRules), 'One Tap Only');
});

test('getTournamentPosterUrl prefers posterDataUrl and falls back to wallet@points upiQrDataUrl', () => {
  assert.equal(
    getTournamentPosterUrl({
      posterDataUrl: 'data:image/jpeg;base64,abc',
      upiId: 'wallet@points',
      upiQrDataUrl: 'data:image/jpeg;base64,fallback',
    }),
    'data:image/jpeg;base64,abc',
  );
  assert.equal(
    getTournamentPosterUrl({
      posterDataUrl: '',
      upiId: 'wallet@points',
      upiQrDataUrl: 'data:image/jpeg;base64,poster',
    }),
    'data:image/jpeg;base64,poster',
  );
  assert.equal(
    getTournamentPosterUrl({
      posterDataUrl: '',
      upiId: 'merchant@upi',
      upiQrDataUrl: 'data:image/jpeg;base64,qr',
    }),
    null,
  );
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

test('aggregatePlayerRankings sums earned points per player and sorts accurately', () => {
  const rankings = aggregatePlayerRankings([
    {
      userId: 'u1',
      ffIgn: 'SpiderOld',
      teamName: 'Team A',
      totalPoints: 18,
      kills: 6,
      prizeWon: 200,
      rankPosition: 2,
      createdAt: 1000,
    },
    {
      userId: 'u1',
      ffIgn: 'Spiderx1',
      teamName: 'Team A',
      totalPoints: 24,
      kills: 10,
      prizeWon: 500,
      rankPosition: 1,
      createdAt: 2000,
    },
    {
      userId: 'u2',
      ffIgn: 'ViperFF',
      teamName: 'Vipers',
      totalPoints: 30,
      kills: 8,
      prizeWon: 300,
      rankPosition: 1,
      createdAt: 1500,
    },
    {
      userId: 'u3',
      ffIgn: 'GhostYT',
      teamName: 'Ghosts',
      totalPoints: 30,
      kills: 12,
      prizeWon: 150,
      rankPosition: 3,
      createdAt: 1800,
    },
  ]);

  assert.equal(rankings.length, 3);
  assert.equal(rankings[0].userId, 'u1');
  assert.equal(rankings[0].ffIgn, 'Spiderx1');
  assert.equal(rankings[0].earnedPoints, 42);
  assert.equal(rankings[0].totalKills, 16);
  assert.equal(rankings[0].totalPrizeWon, 700);
  assert.equal(rankings[0].matchesPlayed, 2);
  assert.equal(rankings[0].bestRank, 1);

  // Tie on earnedPoints (30): u2 wins over u3 on higher totalPrizeWon (300 vs 150)
  assert.equal(rankings[1].userId, 'u2');
  assert.equal(rankings[2].userId, 'u3');
});
