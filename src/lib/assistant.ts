import { formatInr, formatModeLabel } from './scoring';
import { formatPoints } from './wallet';
import type {
  MatchResult,
  Registration,
  Tournament,
  WalletTopup,
  WalletWithdrawal,
} from '../types/models';

export type AssistantLanguage = 'hi' | 'en';

export type QuickPromptId =
  | 'balance'
  | 'transactions'
  | 'upcoming_matches'
  | 'withdraw_status'
  | 'winnings'
  | 'pending_topups';

export interface QuickPromptItem {
  id: QuickPromptId;
  label: string;
  query: string;
}

export interface AssistantDataSnapshot {
  isSignedIn: boolean;
  playerName: string;
  ffIgn?: string;
  balance: number;
  minWithdrawPoints: number;
  topups: WalletTopup[];
  withdrawals: WalletWithdrawal[];
  registrations: Registration[];
  tournamentsById: Record<string, Tournament>;
  matchResults: MatchResult[];
}

export interface AssistantMessage {
  id: string;
  sender: 'assistant' | 'user';
  text: string;
  timestampMs: number;
}

export function getQuickPrompts(lang: AssistantLanguage): QuickPromptItem[] {
  if (lang === 'en') {
    return [
      { id: 'balance', label: 'What is my balance?', query: 'What is my balance?' },
      { id: 'transactions', label: 'Last 5 transactions', query: 'Last 5 transactions' },
      { id: 'upcoming_matches', label: 'My upcoming matches', query: 'My upcoming matches' },
      { id: 'withdraw_status', label: 'Withdraw status', query: 'Withdraw status' },
      { id: 'winnings', label: 'Prizes & winnings', query: 'Prizes & winnings' },
      { id: 'pending_topups', label: 'Add money pending', query: 'Add money pending' },
    ];
  }

  return [
    { id: 'balance', label: 'Mera balance kitna hai?', query: 'Mera balance kitna hai?' },
    { id: 'transactions', label: 'Last 5 transactions', query: 'Last 5 transactions' },
    { id: 'upcoming_matches', label: 'Mere upcoming matches', query: 'Mere upcoming matches' },
    { id: 'withdraw_status', label: 'Withdraw status', query: 'Withdraw status' },
    { id: 'winnings', label: 'Prizes & winnings', query: 'Prizes & winnings' },
    { id: 'pending_topups', label: 'Add money pending', query: 'Add money pending' },
  ];
}

export function buildGreetingText(playerName: string, lang: AssistantLanguage): string {
  const cleanName = playerName.trim() || 'Player';
  if (lang === 'en') {
    return `Hello ${cleanName}! 👋 I am Matrix Arena Assistant. Ask me anything about your points, transactions, matches, withdraw status, or how the app works.`;
  }
  return `Namaste ${cleanName}! 👋 Main Matrix Arena Assistant hu. Apne points, transactions, matches, withdraw status ya app ke baare me kuch bhi poochiye.`;
}

function getTimestampMillis(value?: { toMillis?: () => number } | null): number {
  if (value && typeof value.toMillis === 'function') {
    return value.toMillis();
  }
  return 0;
}

function formatShortDate(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return 'Recent';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return 'Recent';
  }
}

interface CombinedTransaction {
  kind: 'topup' | 'withdrawal';
  amountInr: number;
  points: number;
  status: string;
  reference: string;
  timeMs: number;
}

function buildCombinedTransactions(
  topups: WalletTopup[],
  withdrawals: WalletWithdrawal[],
): CombinedTransaction[] {
  const mappedTopups: CombinedTransaction[] = topups.map((t) => ({
    kind: 'topup',
    amountInr: Number(t.amount ?? 0),
    points: Number(t.points ?? 0),
    status: t.status,
    reference: t.utrNumber ? `UTR ${t.utrNumber}` : 'UPI Top-up',
    timeMs: getTimestampMillis(t.createdAt),
  }));

  const mappedWithdrawals: CombinedTransaction[] = withdrawals.map((w) => ({
    kind: 'withdrawal',
    amountInr: Number(w.amount ?? 0),
    points: Number(w.points ?? 0),
    status: w.status,
    reference: w.upiId || 'UPI Payout',
    timeMs: getTimestampMillis(w.createdAt),
  }));

  return [...mappedTopups, ...mappedWithdrawals].sort((a, b) => {
    const aOrder = a.timeMs || Number.MAX_SAFE_INTEGER;
    const bOrder = b.timeMs || Number.MAX_SAFE_INTEGER;
    return bOrder - aOrder;
  });
}

function detectIntent(
  rawQuery: string,
): QuickPromptId | 'how_to_app' | 'unknown' {
  const q = rawQuery.toLowerCase().trim();
  if (!q) return 'unknown';

  if (
    q.includes('add money pending') ||
    q.includes('pending topup') ||
    q.includes('pending deposit') ||
    q.includes('topup pending') ||
    q.includes('add point') && q.includes('pending') ||
    q.includes('deposit status') ||
    q.includes('utr pending')
  ) {
    return 'pending_topups';
  }

  if (
    q.includes('transaction') ||
    q.includes('history') ||
    q.includes('last 5') ||
    q.includes('passbook') ||
    q.includes('ledger')
  ) {
    return 'transactions';
  }

  if (
    q.includes('withdraw') ||
    q.includes('payout status') ||
    q.includes('nikal') ||
    q.includes('cashout') ||
    q.includes('paisa aaya')
  ) {
    return 'withdraw_status';
  }

  if (
    q.includes('balance') ||
    q.includes('kitna') && (q.includes('point') || q.includes('coin') || q.includes('paisa') || q.includes('bal')) ||
    q.includes('my points') ||
    q.includes('wallet bal')
  ) {
    return 'balance';
  }

  if (
    q.includes('upcoming') ||
    q.includes('match') ||
    q.includes('room') ||
    q.includes('slot') ||
    q.includes('tournament') ||
    q.includes('booked') ||
    q.includes('khel')
  ) {
    return 'upcoming_matches';
  }

  if (
    q.includes('prize') ||
    q.includes('winning') ||
    q.includes('jeeta') ||
    q.includes('kill') ||
    q.includes('rank') ||
    q.includes('earned')
  ) {
    return 'winnings';
  }

  if (
    q.includes('pending') &&
    (q.includes('add') || q.includes('deposit') || q.includes('topup') || q.includes('money'))
  ) {
    return 'pending_topups';
  }

  if (
    q.includes('how') ||
    q.includes('kaise') ||
    q.includes('help') ||
    q.includes('rule') ||
    q.includes('utr') ||
    q.includes('app') ||
    q.includes('join')
  ) {
    return 'how_to_app';
  }

  return 'unknown';
}

export function generateAssistantReply(
  rawQuery: string,
  snapshot: AssistantDataSnapshot,
  lang: AssistantLanguage,
): string {
  const intent = detectIntent(rawQuery);

  if (intent === 'how_to_app') {
    if (lang === 'en') {
      return [
        'Here is how Matrix Arena works:',
        '• Add Points: Open Wallet → Add Points → pick amount → scan UPI QR & submit your 12-digit UTR.',
        '• Join Match: Open any Upcoming tournament on Home → book your Solo/Duo/Squad slot directly using Wallet Points (entry fee is per player × squad size, or Free).',
        '• Room ID & Password: Unlocks automatically in My Matches 15 minutes before start time.',
        '• Withdraw: Open Wallet → Withdraw → enter points & UPI ID (points are reserved immediately for admin payout).',
      ].join('\n');
    }
    return [
      'Matrix Arena kaise kaam karta hai:',
      '• Points Add karein: Wallet → Add Points → amount select karein → UPI QR scan karke 12-digit UTR submit karein.',
      '• Match Join karein: Home pe Upcoming tournament kholein aur Wallet Points se direct Solo/Duo/Squad slot book karein (entry fee per player × team size ke hisab se lagti hai).',
      '• Room ID & Password: Match shuru hone se 15 minute pehle My Matches me khul jata hai.',
      '• Withdraw: Wallet → Withdraw me points aur UPI ID dalein (points turant deduct hokar admin payout queue me jate hain).',
    ].join('\n');
  }

  if (!snapshot.isSignedIn) {
    return lang === 'en'
      ? 'Please sign in first so I can read your wallet balance, transactions, matches, and withdrawal status.'
      : 'Apna balance, transactions, matches aur withdraw status dekhne ke liye pehle Sign In karein.';
  }

  if (intent === 'balance') {
    const pendingTopupPts = snapshot.topups
      .filter((t) => t.status === 'pending')
      .reduce((sum, t) => sum + Number(t.points || 0), 0);
    const pendingWithdrawPts = snapshot.withdrawals
      .filter((w) => w.status === 'pending' || w.status === 'approved')
      .reduce((sum, w) => sum + Number(w.points || 0), 0);

    if (lang === 'en') {
      const parts = [
        `Your current Wallet Balance is ${formatPoints(snapshot.balance)} Pts.`,
        `Minimum withdrawal: ${formatPoints(snapshot.minWithdrawPoints)} Pts.`,
      ];
      if (pendingTopupPts > 0) {
        parts.push(`Pending Add Points under review: +${formatPoints(pendingTopupPts)} Pts.`);
      }
      if (pendingWithdrawPts > 0) {
        parts.push(`In-progress withdrawal requests: ${formatPoints(pendingWithdrawPts)} Pts.`);
      }
      return parts.join('\n');
    }

    const parts = [
      `Aapka abhi ka Wallet Balance ${formatPoints(snapshot.balance)} Pts hai.`,
      `Minimum withdraw limit: ${formatPoints(snapshot.minWithdrawPoints)} Pts.`,
    ];
    if (pendingTopupPts > 0) {
      parts.push(`Pending Add Points review me: +${formatPoints(pendingTopupPts)} Pts.`);
    }
    if (pendingWithdrawPts > 0) {
      parts.push(`Pending/Approved Withdrawals: ${formatPoints(pendingWithdrawPts)} Pts.`);
    }
    return parts.join('\n');
  }

  if (intent === 'transactions') {
    const combined = buildCombinedTransactions(snapshot.topups, snapshot.withdrawals).slice(0, 5);
    if (combined.length === 0) {
      return lang === 'en'
        ? 'No wallet transactions found yet. Add points or request a withdrawal from the Wallet tab to see activity here.'
        : 'Abhi tak koi wallet transaction nahi mila. Wallet page se Add Points ya Withdraw karne par history yahan dikhegi.';
    }

    const lines = combined.map((tx, idx) => {
      const label =
        tx.kind === 'topup'
          ? lang === 'en'
            ? `Add +${formatPoints(tx.points)} Pts (${formatInr(tx.amountInr)})`
            : `Add +${formatPoints(tx.points)} Pts (${formatInr(tx.amountInr)})`
          : lang === 'en'
            ? `Withdraw -${formatPoints(tx.points)} Pts (${formatInr(tx.amountInr)})`
            : `Withdraw -${formatPoints(tx.points)} Pts (${formatInr(tx.amountInr)})`;
      return `${idx + 1}. ${label} · ${tx.status.toUpperCase()} (${tx.reference}, ${formatShortDate(tx.timeMs)})`;
    });

    const header =
      lang === 'en'
        ? `Your last ${combined.length} wallet transaction(s):`
        : `Aapke last ${combined.length} wallet transaction(s):`;
    return [header, ...lines].join('\n');
  }

  if (intent === 'upcoming_matches') {
    const activeRegs = snapshot.registrations.filter((reg) => {
      if (reg.paymentStatus === 'rejected') return false;
      const tourney = snapshot.tournamentsById[reg.tournamentId];
      if (!tourney) return true;
      return tourney.status === 'upcoming' || tourney.status === 'live';
    });

    if (activeRegs.length === 0) {
      return lang === 'en'
        ? 'You do not have any upcoming or live registered matches right now. Open Home to join an open tournament!'
        : 'Abhi aapka koi upcoming ya live booked match nahi hai. Home tab me jaakar naya tournament join kar sakte hain!';
    }

    const lines = activeRegs.slice(0, 5).map((reg, idx) => {
      const t = snapshot.tournamentsById[reg.tournamentId];
      const title = t ? `${t.title} (${formatModeLabel(t.mode)} · ${t.map})` : reg.tournamentId;
      const startLabel = t?.startTime ? formatShortDate(getTimestampMillis(t.startTime)) : 'Scheduled';
      const slotInfo =
        reg.paymentStatus === 'approved'
          ? `Approved · Slot #${reg.slotNumber ?? '-'}`
          : 'Pending Review';
      return `${idx + 1}. ${title} — ${slotInfo} (${startLabel})`;
    });

    const header =
      lang === 'en'
        ? `You have ${activeRegs.length} upcoming/live booked match(es):`
        : `Aapke ${activeRegs.length} upcoming/live match book hain:`;
    return [header, ...lines].join('\n');
  }

  if (intent === 'withdraw_status') {
    if (snapshot.withdrawals.length === 0) {
      return lang === 'en'
        ? 'You have not submitted any withdrawal requests yet. Go to Wallet → Withdraw whenever you want to cash out.'
        : 'Aapne abhi tak koi withdrawal request nahi lagayi hai. Wallet → Withdraw se kabhi bhi UPI payout request bhej sakte hain.';
    }

    const sorted = [...snapshot.withdrawals].sort(
      (a, b) =>
        (getTimestampMillis(b.createdAt) || Number.MAX_SAFE_INTEGER) -
        (getTimestampMillis(a.createdAt) || Number.MAX_SAFE_INTEGER),
    );
    const pendingCount = sorted.filter(
      (w) => w.status === 'pending' || w.status === 'approved',
    ).length;

    const lines = sorted.slice(0, 3).map((w, idx) => {
      const refText = w.payoutReference ? ` · Ref: ${w.payoutReference}` : '';
      const noteText = w.status === 'rejected' && w.adminNote ? ` · Note: ${w.adminNote}` : '';
      return `${idx + 1}. ${formatPoints(w.points)} Pts (${formatInr(w.amount)}) → ${w.upiId} · ${w.status.toUpperCase()}${refText}${noteText}`;
    });

    const header =
      lang === 'en'
        ? `Withdrawal status (${pendingCount} in progress):`
        : `Withdrawal status (${pendingCount} pending/in-progress):`;
    return [header, ...lines].join('\n');
  }

  if (intent === 'winnings') {
    const verified = snapshot.matchResults.filter((r) => r.verificationStatus === 'verified');
    const pendingResults = snapshot.matchResults.filter((r) => r.verificationStatus === 'pending');

    if (verified.length === 0 && pendingResults.length === 0) {
      return lang === 'en'
        ? 'No match results submitted yet. After playing a match, upload your scoreboard screenshot in My Matches to claim prizes.'
        : 'Abhi tak koi match result submit nahi hua hai. Match khelne ke baad My Matches me apna scoreboard screenshot upload karein.';
    }

    const totalPrize = verified.reduce((sum, r) => sum + Number(r.prizeWon || 0), 0);
    const paidPrize = verified
      .filter((r) => r.payoutStatus === 'paid')
      .reduce((sum, r) => sum + Number(r.prizeWon || 0), 0);
    const unpaidPrize = Math.max(0, totalPrize - paidPrize);
    const totalKills = verified.reduce((sum, r) => sum + Number(r.kills || 0), 0);

    if (lang === 'en') {
      const lines = [
        `Verified Matches: ${verified.length} · Total Kills: ${totalKills}`,
        `Total Prizes Won: ${formatInr(totalPrize)} (Paid: ${formatInr(paidPrize)} · Unpaid: ${formatInr(unpaidPrize)})`,
      ];
      if (pendingResults.length > 0) {
        lines.push(`Pending Result Verifications: ${pendingResults.length}`);
      }
      return lines.join('\n');
    }

    const lines = [
      `Verified Matches: ${verified.length} · Total Kills: ${totalKills}`,
      `Total Prize Jeeta: ${formatInr(totalPrize)} (Paid: ${formatInr(paidPrize)} · Pending Payout: ${formatInr(unpaidPrize)})`,
    ];
    if (pendingResults.length > 0) {
      lines.push(`Pending Result Verifications: ${pendingResults.length}`);
    }
    return lines.join('\n');
  }

  if (intent === 'pending_topups') {
    const pendingTopups = snapshot.topups.filter((t) => t.status === 'pending');
    if (pendingTopups.length === 0) {
      return lang === 'en'
        ? 'You have no pending Add Money / Add Points requests right now.'
        : 'Abhi aapki koi bhi Add Money / Add Points request pending nahi hai.';
    }

    const lines = pendingTopups.slice(0, 4).map((t, idx) => {
      return `${idx + 1}. ${formatInr(t.amount)} (+${formatPoints(t.points)} Pts) · UTR ${t.utrNumber} · PENDING`;
    });

    const header =
      lang === 'en'
        ? `You have ${pendingTopups.length} pending Add Points request(s):`
        : `Aapki ${pendingTopups.length} Add Points request(s) review me hain:`;
    return [header, ...lines].join('\n');
  }

  return lang === 'en'
    ? 'I can only read and answer questions about your own Wallet Balance, Last 5 Transactions, Upcoming Matches, Withdraw Status, Prizes & Winnings, Pending Top-ups, or How Matrix Arena works. Try tapping one of the quick buttons above!'
    : 'Main sirf aapka Wallet Balance, Last 5 Transactions, Upcoming Matches, Withdraw Status, Prizes & Winnings, Pending Add Money aur App guide bata sakta hu. Upar diye quick buttons par tap karein ya apna sawal clearly likhein!';
}

export function buildAssistantContextSummary(snapshot: AssistantDataSnapshot): string {
  const appGuide = [
    'Matrix Arena App Guide:',
    '- Add Points: Wallet -> Add Points -> choose amount -> pay via UPI QR -> submit 12-digit UTR for admin approval.',
    '- Join Match: Home -> Paid or Free Matches -> pick mode folder -> select tournament -> pick slot and book with Wallet Points.',
    '- Room ID & Password: Opens automatically inside My Matches -> Booked/Upcoming 15 minutes before match start time.',
    '- Withdraw: Wallet -> Withdraw -> enter points and UPI ID (minimum withdraw depends on settings).',
    '- Profile Pic: Users can upload their own custom photo from Profile page.',
  ];

  if (!snapshot.isSignedIn) {
    return [
      'User status: Not signed in.',
      ...appGuide,
    ].join('\n');
  }

  const combinedTx = buildCombinedTransactions(snapshot.topups, snapshot.withdrawals).slice(0, 5);
  const pendingTopups = snapshot.topups.filter((t) => t.status === 'pending');
  const pendingWithdrawals = snapshot.withdrawals.filter(
    (w) => w.status === 'pending' || w.status === 'approved',
  );
  const activeRegs = snapshot.registrations.filter((reg) => {
    if (reg.paymentStatus === 'rejected') return false;
    const t = snapshot.tournamentsById[reg.tournamentId];
    return !t || t.status === 'upcoming' || t.status === 'live';
  });
  const verifiedResults = snapshot.matchResults.filter((r) => r.verificationStatus === 'verified');
  const totalPrize = verifiedResults.reduce((sum, r) => sum + Number(r.prizeWon || 0), 0);
  const totalKills = verifiedResults.reduce((sum, r) => sum + Number(r.kills || 0), 0);

  const lines: string[] = [
    `Signed-in Player: ${snapshot.playerName}${snapshot.ffIgn ? ` (Free Fire IGN: ${snapshot.ffIgn})` : ''}`,
    `Wallet Balance: ${formatPoints(snapshot.balance)} Pts (Minimum Withdraw: ${formatPoints(snapshot.minWithdrawPoints)} Pts)`,
    `Pending Add Points Requests: ${pendingTopups.length}${
      pendingTopups.length > 0
        ? ` (${pendingTopups.map((t) => `+${formatPoints(t.points)} Pts / UTR ${t.utrNumber}`).join('; ')})`
        : ''
    }`,
    `In-progress Withdrawals: ${pendingWithdrawals.length}${
      pendingWithdrawals.length > 0
        ? ` (${pendingWithdrawals.map((w) => `${formatPoints(w.points)} Pts to ${w.upiId} [${w.status}]`).join('; ')})`
        : ''
    }`,
    `Last ${combinedTx.length} Wallet Transactions: ${
      combinedTx.length === 0
        ? 'None'
        : combinedTx
            .map(
              (tx) =>
                `${tx.kind === 'topup' ? 'Add +' : 'Withdraw -'}${formatPoints(tx.points)} Pts (${formatInr(tx.amountInr)}, ${tx.status}, ${tx.reference})`,
            )
            .join(' | ')
    }`,
    `Booked/Upcoming/Live Matches (${activeRegs.length}): ${
      activeRegs.length === 0
        ? 'None'
        : activeRegs
            .slice(0, 5)
            .map((r) => {
              const t = snapshot.tournamentsById[r.tournamentId];
              const title = t ? `${t.title} (${formatModeLabel(t.mode)} · ${t.map})` : r.tournamentId;
              return `${title}, Slot #${r.slotNumber ?? '-'}, ${r.paymentStatus}`;
            })
            .join(' | ')
    }`,
    `Verified Match Results: ${verifiedResults.length} matches, ${totalKills} total kills, ${formatInr(totalPrize)} total prize won.`,
    ...appGuide,
  ];

  return lines.join('\n');
}
