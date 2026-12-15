import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPlayerNotifications, formatNotificationTime } from './notifications.ts';

function ts(ms: number) {
  return {
    seconds: Math.floor(ms / 1000),
    nanoseconds: 0,
    toMillis: () => ms,
    toDate: () => new Date(ms),
    isEqual: () => false,
    toJSON: () => ({ seconds: Math.floor(ms / 1000), nanoseconds: 0 }),
    valueOf: () => String(ms),
  } as never;
}

test('buildPlayerNotifications emits room unlocked alert for booked match past revealAt', () => {
  const now = 1_765_800_000_000;
  const tourney = {
    id: 't1',
    title: 'Bermuda Duo Clash',
    mode: 'BR_DUO' as const,
    map: 'Bermuda' as const,
    entryFee: 20,
    prizePool: 500,
    perKillPrize: 10,
    prizeBreakdown: { '1st': 300 },
    scoringRules: { kill: 1, placement: { '1': 12 } },
    maxSlots: 24,
    filledSlots: 10,
    startTime: ts(now + 10 * 60 * 1000),
    revealAt: ts(now - 5 * 60 * 1000),
    status: 'upcoming' as const,
    rules: '',
    upiId: '',
    upiQrDataUrl: '',
    createdAt: ts(now - 3600_000),
  };

  const items = buildPlayerNotifications({
    nowMs: now,
    registrations: [
      {
        id: 't1_u1',
        tournamentId: 't1',
        userId: 'u1',
        slotNumber: 4,
        teamName: 'FireDuo',
        squadMembers: [
          { ign: 'Alpha', uid: '12345678' },
          { ign: 'Bravo', uid: '87654321' },
        ],
        utrNumber: 'WALLET',
        paymentProofId: '',
        paymentStatus: 'approved',
        adminNote: '',
        createdAt: ts(now - 1800_000),
      },
    ],
    tournamentsById: { t1: tourney },
    recentTournaments: [tourney],
    topups: [],
    withdrawals: [],
    matchResults: [],
    adminNotifications: [],
  });

  assert.ok(items.some((n) => n.id === 'room:t1:unlocked' && n.category === 'room'));
  assert.ok(items.some((n) => n.id === 'reg:t1_u1:approved' && n.message.includes('40 Wallet Pts')));
  assert.ok(!items.some((n) => n.id === 'tourney:t1:open'));
});

test('buildPlayerNotifications emits wallet, prize, open tournament, and admin announcements', () => {
  const now = 1_765_800_000_000;
  const openTourney = {
    id: 't2',
    title: 'CS Night Showdown',
    mode: 'CS_SQUAD' as const,
    map: 'Kalahari' as const,
    entryFee: 25,
    prizePool: 800,
    perKillPrize: 0,
    prizeBreakdown: {},
    scoringRules: { kill: 0, placement: {} },
    maxSlots: 2,
    filledSlots: 1,
    startTime: ts(now + 7200_000),
    revealAt: ts(now + 6300_000),
    status: 'upcoming' as const,
    rules: '',
    upiId: '',
    upiQrDataUrl: '',
    createdAt: ts(now - 300_000),
  };

  const items = buildPlayerNotifications({
    nowMs: now,
    registrations: [],
    tournamentsById: {},
    recentTournaments: [openTourney],
    topups: [
      {
        id: 'top1',
        userId: 'u1',
        amount: 100,
        points: 100,
        utrNumber: '123456789012',
        paymentProofId: '',
        status: 'approved',
        adminNote: '',
        createdAt: ts(now - 120_000),
      },
    ],
    withdrawals: [
      {
        id: 'wd1',
        userId: 'u1',
        userName: 'Spider',
        ffIgn: 'Spiderx1',
        upiId: 'spider@okicici',
        points: 200,
        amount: 200,
        status: 'paid',
        payoutReference: 'UPI9988',
        adminNote: '',
        balanceDeducted: true,
        createdAt: ts(now - 60_000),
      },
    ],
    matchResults: [
      {
        id: 'res1',
        tournamentId: 't0',
        registrationId: 't0_u1',
        userId: 'u1',
        teamName: 'SpiderSquad',
        ffIgn: 'Spiderx1',
        rankPosition: 1,
        kills: 6,
        placementPoints: 12,
        killPoints: 6,
        totalPoints: 18,
        prizeWon: 350,
        resultProofId: 'p1',
        verificationStatus: 'verified',
        payoutStatus: 'paid',
        payoutReference: 'PAYOUT77',
        createdAt: ts(now - 30_000),
      },
    ],
    adminNotifications: [
      {
        id: 'an1',
        userId: 'ALL',
        category: 'announcement',
        title: 'Sunday Mega Cup Live!',
        body: 'Double prize pool tonight at 9 PM.',
        link: '/',
        createdAt: ts(now - 10_000),
      },
    ],
  });

  assert.equal(items[0]?.id, 'admin:an1');
  assert.ok(items.some((n) => n.id === 'res:res1:verified:paid' && n.title.includes('₹350')));
  assert.ok(items.some((n) => n.id === 'wd:wd1:paid' && n.message.includes('UPI9988')));
  assert.ok(items.some((n) => n.id === 'topup:top1:approved' && n.title.includes('+100 Pts')));
  assert.ok(items.some((n) => n.id === 'tourney:t2:open'));
});

test('formatNotificationTime returns readable relative labels', () => {
  const now = 1_765_800_000_000;
  assert.equal(formatNotificationTime(now - 15_000, now), 'Just now');
  assert.equal(formatNotificationTime(now - 8 * 60_000, now), '8m ago');
  assert.equal(formatNotificationTime(now - 3 * 3600_000, now), '3h ago');
});
