import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGreetingText,
  generateAssistantReply,
  getQuickPrompts,
  type AssistantDataSnapshot,
} from './assistant.ts';

function fakeTimestamp(ms: number) {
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

const sampleSnapshot: AssistantDataSnapshot = {
  isSignedIn: true,
  playerName: 'Krishu',
  ffIgn: 'IND_KRISHU',
  balance: 550,
  minWithdrawPoints: 50,
  topups: [
    {
      id: 'top1',
      userId: 'u1',
      amount: 100,
      points: 100,
      utrNumber: '123456789012',
      paymentProofId: '',
      status: 'pending',
      adminNote: '',
      createdAt: fakeTimestamp(1765700000000),
    },
    {
      id: 'top2',
      userId: 'u1',
      amount: 250,
      points: 250,
      utrNumber: '998877665544',
      paymentProofId: '',
      status: 'approved',
      adminNote: '',
      createdAt: fakeTimestamp(1765600000000),
    },
  ],
  withdrawals: [
    {
      id: 'wd1',
      userId: 'u1',
      userName: 'Krishu',
      ffIgn: 'IND_KRISHU',
      upiId: 'krishu@okaxis',
      points: 200,
      amount: 200,
      status: 'pending',
      payoutReference: '',
      adminNote: '',
      balanceDeducted: true,
      createdAt: fakeTimestamp(1765750000000),
    },
  ],
  registrations: [
    {
      id: 'reg1',
      tournamentId: 't1',
      userId: 'u1',
      slotNumber: 12,
      teamName: 'Team Matrix',
      squadMembers: [{ ign: 'IND_KRISHU', uid: '123456789' }],
      utrNumber: '112233445566',
      paymentProofId: '',
      paymentStatus: 'approved',
      adminNote: '',
      createdAt: fakeTimestamp(1765680000000),
    },
  ],
  tournamentsById: {
    t1: {
      id: 't1',
      title: 'Bermuda Sunday Rush',
      mode: 'BR_SQUAD',
      map: 'Bermuda',
      entryFee: 50,
      prizePool: 1000,
      perKillPrize: 10,
      prizeBreakdown: { '1': 500 },
      scoringRules: { kill: 1, placement: { '1': 12 } },
      maxSlots: 12,
      filledSlots: 8,
      startTime: fakeTimestamp(1765800000000),
      revealAt: fakeTimestamp(1765799100000),
      status: 'upcoming',
      rules: '',
      upiId: '',
      upiQrDataUrl: '',
      createdAt: fakeTimestamp(1765500000000),
    },
  },
  matchResults: [
    {
      id: 'res1',
      tournamentId: 't0',
      registrationId: 'reg0',
      userId: 'u1',
      teamName: 'Team Matrix',
      ffIgn: 'IND_KRISHU',
      rankPosition: 1,
      kills: 7,
      placementPoints: 12,
      killPoints: 7,
      totalPoints: 19,
      prizeWon: 320,
      resultProofId: 'p1',
      verificationStatus: 'verified',
      payoutStatus: 'paid',
      payoutReference: 'UTR7788',
      createdAt: fakeTimestamp(1765400000000),
    },
  ],
};

test('getQuickPrompts returns 6 prompts in both languages', () => {
  assert.equal(getQuickPrompts('hi').length, 6);
  assert.equal(getQuickPrompts('en').length, 6);
});

test('buildGreetingText includes player name and Hinglish/English copy', () => {
  assert.match(buildGreetingText('Krishu', 'hi'), /Namaste Krishu!/);
  assert.match(buildGreetingText('Krishu', 'en'), /Hello Krishu!/);
});

test('generateAssistantReply answers balance with pending topup & withdrawal summary', () => {
  const hiReply = generateAssistantReply('Mera balance kitna hai?', sampleSnapshot, 'hi');
  assert.match(hiReply, /550 Pts/);
  assert.match(hiReply, /\+100 Pts/);
  assert.match(hiReply, /200 Pts/);

  const enReply = generateAssistantReply('What is my balance?', sampleSnapshot, 'en');
  assert.match(enReply, /550 Pts/);
});

test('generateAssistantReply lists latest wallet transactions newest first', () => {
  const reply = generateAssistantReply('Last 5 transactions', sampleSnapshot, 'hi');
  assert.match(reply, /1\. Withdraw -200 Pts/);
  assert.match(reply, /2\. Add \+100 Pts/);
  assert.match(reply, /UTR 123456789012/);
});

test('generateAssistantReply reports upcoming matches and slot number', () => {
  const reply = generateAssistantReply('Mere upcoming matches', sampleSnapshot, 'hi');
  assert.match(reply, /Bermuda Sunday Rush/);
  assert.match(reply, /Slot #12/);
});

test('generateAssistantReply reports withdraw status and UPI ID', () => {
  const reply = generateAssistantReply('Withdraw status', sampleSnapshot, 'hi');
  assert.match(reply, /krishu@okaxis/);
  assert.match(reply, /PENDING/);
});

test('generateAssistantReply summarizes verified prizes and kills', () => {
  const reply = generateAssistantReply('Prizes & winnings', sampleSnapshot, 'en');
  assert.match(reply, /Total Kills: 7/);
  assert.match(reply, /₹320/);
});

test('generateAssistantReply lists pending add money requests', () => {
  const reply = generateAssistantReply('Add money pending', sampleSnapshot, 'hi');
  assert.match(reply, /123456789012/);
  assert.match(reply, /PENDING/);
});

test('generateAssistantReply blocks personal data queries when signed out', () => {
  const signedOut: AssistantDataSnapshot = {
    ...sampleSnapshot,
    isSignedIn: false,
  };
  const reply = generateAssistantReply('Mera balance kitna hai?', signedOut, 'hi');
  assert.match(reply, /Sign In/i);

  const appGuide = generateAssistantReply('App kaise kaam karta hai?', signedOut, 'hi');
  assert.match(appGuide, /Room ID & Password/);
});

test('generateAssistantReply handles Devanagari Hindi voice queries accurately', () => {
  const ffReply = generateAssistantReply('मुझे फ्री फायर की कुछ टिप्स दो', sampleSnapshot, 'hi');
  assert.match(ffReply, /Free Fire MAX Pro Tips/);
  assert.match(ffReply, /Sensitivity/);

  const withdrawMisheardReply = generateAssistantReply('मेरा वीडियो स्टेटस क्या है', sampleSnapshot, 'hi');
  assert.match(withdrawMisheardReply, /Withdrawal status/);
  assert.match(withdrawMisheardReply, /krishu@okaxis/);

  const withdrawHindiReply = generateAssistantReply('मेरा विथड्रॉ स्टेटस क्या है', sampleSnapshot, 'hi');
  assert.match(withdrawHindiReply, /krishu@okaxis/);

  const balHindiReply = generateAssistantReply('मेरा बैलेंस कितना है', sampleSnapshot, 'hi');
  assert.match(balHindiReply, /550 Pts/);

  const roomHindiReply = generateAssistantReply('रूम आईडी कब मिलेगा', sampleSnapshot, 'hi');
  assert.match(roomHindiReply, /15 minute/);
});

test('generateAssistantReply politely declines off-topic queries and directs users to admin', () => {
  const hiOffTopic = generateAssistantReply('Aaj ka mausam kaisa hai?', sampleSnapshot, 'hi');
  assert.match(hiOffTopic, /Matrix Arena ki assistant hu/i);
  assert.match(hiOffTopic, /admin se contact karein/i);

  const enOffTopic = generateAssistantReply('Tell me a pasta recipe', sampleSnapshot, 'en');
  assert.match(enOffTopic, /Matrix Arena assistant/i);
  assert.match(enOffTopic, /contact the admin/i);
});
