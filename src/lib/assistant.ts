import { formatInr, formatModeLabel } from './scoring';
import { sanitizeAdminNote, sanitizePayoutReference } from './validation';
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

type AssistantIntent =
  | QuickPromptId
  | 'how_to_app'
  | 'greeting'
  | 'how_are_you'
  | 'identity'
  | 'thanks'
  | 'goodbye'
  | 'profile_info'
  | 'room_id'
  | 'add_money_guide'
  | 'ff_tips'
  | 'notifications_help'
  | 'support'
  | 'account_summary'
  | 'unknown';

function hasAny(text: string, keywords: readonly string[]): boolean {
  return keywords.some((kw) => text.includes(kw));
}

function detectIntent(rawQuery: string): AssistantIntent {
  const q = rawQuery.toLowerCase().trim();
  if (!q) return 'unknown';

  if (
    hasAny(q, [
      'add money pending',
      'pending topup',
      'pending deposit',
      'topup pending',
      'deposit status',
      'utr pending',
      'पेंडिंग टॉपअप',
      'पेंडिंग डिपॉजिट',
      'ऐड मनी पेंडिंग',
      'डिपॉजिट स्टेटस',
      'यूटीआर स्टेटस',
    ]) ||
    (hasAny(q, ['add point', 'ऐड पॉइंट', 'पैसे डाले', 'पैसा डाला', 'टॉपअप', 'रिचार्ज', 'डिपॉजिट']) &&
      hasAny(q, ['pending', 'status', 'पेंडिंग', 'स्टेटस', 'कब', 'चेक']))
  ) {
    return 'pending_topups';
  }

  if (
    hasAny(q, [
      'transaction',
      'history',
      'last 5',
      'passbook',
      'ledger',
      'statement',
      'ट्रांजेक्शन',
      'ट्रांजैक्शन',
      'हिस्ट्री',
      'पासबुक',
      'स्टेटमेंट',
      'लेनदेन',
      'लेन देन',
      'पिछले 5',
      'पिछला पेमेंट',
    ])
  ) {
    return 'transactions';
  }

  if (
    hasAny(q, [
      'withdraw',
      'withdrawal',
      'withdrew',
      'payout status',
      'nikal',
      'cashout',
      'paisa aaya',
      'paise nikal',
      'विथड्रॉ',
      'विड्रॉ',
      'विड्रॉल',
      'विड्रोल',
      'विथड्रॉल',
      'विड्रॉवल',
      'वीडियो स्टेटस',
      'निकासी',
      'पेआउट',
      'पैसे निकाल',
      'पैसा निकाल',
      'पैसे कब आएंगे',
      'पैसा कब आएगा',
    ])
  ) {
    return 'withdraw_status';
  }

  if (
    hasAny(q, [
      'balance',
      'my points',
      'wallet bal',
      'mere paas kitne',
      'wallet me kitna',
      'बैलेंस',
      'बैलेन्स',
      'वॉलेट',
      'कितने पॉइंट',
      'कितने पैसे',
      'कितना पैसा',
      'मेरे पॉइंट्स',
      'मेरे पॉइंट',
    ]) ||
    (hasAny(q, ['kitna', 'kitne', 'कितना', 'कितने']) &&
      hasAny(q, ['point', 'coin', 'paisa', 'paise', 'bal', 'पॉइंट', 'कॉइन', 'पैसा', 'पैसे']))
  ) {
    return 'balance';
  }

  if (
    (hasAny(q, ['room', 'रूम', 'कस्टम']) &&
      hasAny(q, ['id', 'pass', 'password', 'kahan', 'kab', 'आईडी', 'पासवर्ड', 'कहां', 'कब', 'मिलेगा'])) ||
    hasAny(q, ['custom room', 'कस्टम रूम', 'रूम आईडी', 'रूम पासवर्ड', 'आईडी पासवर्ड'])
  ) {
    return 'room_id';
  }

  if (
    hasAny(q, [
      'upcoming',
      'match',
      'room',
      'slot',
      'tournament',
      'booked',
      'khel',
      'मैच',
      'मैचेस',
      'टूर्नामेंट',
      'अपकमिंग',
      'बुक्ड',
      'स्लॉट',
      'कब शुरू',
      'मेरा गेम',
    ])
  ) {
    return 'upcoming_matches';
  }

  if (
    hasAny(q, [
      'prize',
      'winning',
      'jeeta',
      'kill',
      'rank',
      'earned',
      'booyah',
      'leaderboard',
      'प्राइज',
      'प्राइज़',
      'इनाम',
      'विनिंग',
      'विनिंग्स',
      'जीता',
      'जीते',
      'जीत',
      'किल',
      'किल्स',
      'बूयाह',
      'लीडरबोर्ड',
      'रैंक',
      'कमाई',
    ]) &&
    !hasAny(q, ['rank push', 'रैंक पुश', 'रैंक कैसे'])
  ) {
    return 'winnings';
  }

  if (
    hasAny(q, ['pending', 'पेंडिंग']) &&
    hasAny(q, ['add', 'deposit', 'topup', 'money', 'ऐड', 'डिपॉजिट', 'टॉपअप', 'पैसे', 'पैसा', 'पॉइंट'])
  ) {
    return 'pending_topups';
  }

  if (
    hasAny(q, [
      'add money',
      'add point',
      'paise kaise dale',
      'paisa kaise',
      'deposit kaise',
      'recharge',
      'qr code',
      'पैसे कैसे डालें',
      'पैसा कैसे डालें',
      'पैसे कैसे जोड़ें',
      'पॉइंट कैसे जोड़ें',
      'पॉइंट कैसे लें',
      'ऐड कैसे करें',
      'क्यूआर कोड',
      'यूपीआई से',
    ])
  ) {
    return 'add_money_guide';
  }

  if (
    hasAny(q, [
      'free fire',
      'freefire',
      'headshot',
      'sensitivity',
      'one tap',
      'onetap',
      'dpi',
      'gloo wall',
      'best gun',
      'gun combo',
      'character skill',
      'lag',
      'ping',
      'rank push',
      'pro player',
      'tips',
      'tricks',
      'clash squad',
      'lone wolf',
      'bermuda',
      'purgatory',
      'kalahari',
      'nexterra',
      'alpine',
      'फ्री फायर',
      'फ्रीफायर',
      'टिप्स',
      'टिप',
      'ट्रिक',
      'ट्रिक्स',
      'हेडशॉट',
      'सेंसिटिविटी',
      'सेंसटिविटी',
      'सेंसिविटी',
      'ग्लू वॉल',
      'ग्लूवॉल',
      'कैरेक्टर',
      'किरदार',
      'स्किल',
      'बेस्ट गन',
      'हथियार',
      'रैंक पुश',
      'लैग',
      'पिंग',
      'डीपीआई',
      'क्लैश स्क्वाड',
      'लोन वुल्फ',
      'बर्मूडा',
      'प्रो प्लेयर',
      'वन टैप',
      'वनटैप',
    ])
  ) {
    return 'ff_tips';
  }

  if (
    hasAny(q, [
      'notification',
      'alert',
      'lock screen',
      'नोटिफिकेशन',
      'अलर्ट',
      'मैसेज नहीं',
      'आवाज नहीं',
    ])
  ) {
    return 'notifications_help';
  }

  if (
    hasAny(q, [
      'mera naam',
      'my name',
      'profile',
      'photo',
      'avatar',
      'ign',
      'meri id',
      'मेरा नाम',
      'प्रोफाइल',
      'प्रोफ़ाइल',
      'फोटो',
      'डीपी',
      'यूआईडी',
      'मेरी आईडी',
    ])
  ) {
    return 'profile_info';
  }

  if (
    hasAny(q, [
      'problem',
      'issue',
      'complaint',
      'refund',
      'admin',
      'support',
      'contact',
      'telegram',
      'whatsapp',
      'प्रॉब्लम',
      'समस्या',
      'दिक्कत',
      'शिकायत',
      'रिफंड',
      'एडमिन',
      'सपोर्ट',
      'मदद',
      'हेल्प',
      'टेलीग्राम',
      'व्हाट्सएप',
      'संपर्क',
      'बात करनी',
    ])
  ) {
    return 'support';
  }

  if (hasAny(q, ['status', 'स्टेटस'])) {
    return 'account_summary';
  }

  if (
    hasAny(q, [
      'how',
      'kaise',
      'help',
      'rule',
      'utr',
      'app',
      'join',
      'matrix arena',
      'entry fee',
      'solo',
      'duo',
      'squad',
      'कैसे',
      'नियम',
      'रूल',
      'रिव्यू',
      'ज्वाइन',
      'जॉइन',
      'ऐप',
      'खेलें',
      'खेला जाता',
      'मैट्रिक्स एरीना',
      'एंट्री फीस',
      'सोलो',
      'डुओ',
      'स्क्वाड',
    ])
  ) {
    if (
      hasAny(q, [
        'kaise ho',
        'how are you',
        'kya haal',
        'kya hal',
        'sab badhiya',
        'कैसे हो',
        'क्या हाल',
        'कैसे हैं',
      ])
    ) {
      return 'how_are_you';
    }
    return 'how_to_app';
  }

  if (
    hasAny(q, [
      'kaun ho',
      'kon ho',
      'who are you',
      'tumhara naam',
      'your name',
      'what can you do',
      'kya kar sakte',
      'कौन हो',
      'तुम्हारा नाम',
      'तुम क्या कर सकते',
      'क्या कर सकते हो',
    ])
  ) {
    return 'identity';
  }

  if (
    hasAny(q, [
      'thank',
      'shukriya',
      'dhanyawad',
      'thx',
      'थैंक',
      'थैंक्स',
      'शुक्रिया',
      'धन्यवाद',
    ])
  ) {
    return 'thanks';
  }

  if (
    hasAny(q, [
      'bye',
      'good night',
      'alvida',
      'baad me',
      'बाय',
      'गुड नाइट',
      'अलविदा',
      'बाद में',
    ])
  ) {
    return 'goodbye';
  }

  if (
    /^(hi|hii+|hey|hello|helo|namaste|namaskar|salam|yo|bhai|bro|good morning|good afternoon|good evening|hlo|ok|okay|accha|acha|nice|mast|haan|ha)\b/.test(
      q,
    ) ||
    hasAny(q, ['नमस्ते', 'नमस्कार', 'सलाम', 'हेलो', 'हाय', 'भाई'])
  ) {
    return 'greeting';
  }

  return 'unknown';
}

export function generateAssistantReply(
  rawQuery: string,
  snapshot: AssistantDataSnapshot,
  lang: AssistantLanguage,
): string {
  const intent = detectIntent(rawQuery);
  const name = snapshot.playerName?.trim() || 'Player';

  if (intent === 'greeting') {
    return lang === 'en'
      ? `Hey ${name}! I am ready to help. Ask me about your wallet balance, booked matches, room IDs, withdrawals, or Free Fire MAX tips!`
      : `Namaste ${name}! Bataiye main aapki kya madad kar sakta hu? Apna balance, booked matches, Room ID, withdraw ya Free Fire tips kuch bhi poochiye!`;
  }

  if (intent === 'how_are_you') {
    return lang === 'en'
      ? `I am doing great, ${name}! Always ready for your next Booyah. How can I help you today?`
      : `Main ekdam badhiya hu ${name}! Aap batao, aaj kaunsa match khelna hai ya kya check karna hai?`;
  }

  if (intent === 'identity') {
    return lang === 'en'
      ? `I am Matrix Assistant, your personal Matrix Arena voice & chat guide. I can check your live wallet balance, transactions, booked matches, room ID unlock time, withdrawals, prizes, and share Free Fire MAX tips.`
      : `Main Matrix Assistant hu — aapka Matrix Arena voice aur chat assistant! Main aapka live wallet balance, transactions, booked matches, Room ID timing, withdraw status, prizes aur Free Fire tips bata sakta hu.`;
  }

  if (intent === 'thanks') {
    return lang === 'en'
      ? `You're welcome, ${name}! Good luck in your matches — go get that Booyah!`
      : `Welcome ${name}! Best of luck matches ke liye — Booyah maarke aao!`;
  }

  if (intent === 'goodbye') {
    return lang === 'en'
      ? `Bye ${name}! Tap the Mic anytime whenever you need me.`
      : `Bye ${name}! Jab bhi zaroorat ho, Mic par tap karke bula lena.`;
  }

  if (intent === 'add_money_guide') {
    return lang === 'en'
      ? 'To add points: open Wallet → Add Points → choose amount → pay via UPI QR → enter your 12-digit UTR number and submit. Points are credited right after admin verification.'
      : 'Points add karne ke liye Wallet → Add Points kholein → amount select karein → UPI QR scan karke payment karein → apna 12-digit UTR number dal kar submit kar dein. Admin verify karte hi points wallet me aa jayenge.';
  }

  if (intent === 'room_id') {
    return lang === 'en'
      ? 'Room ID and Password unlock automatically inside My Matches → Booked or Upcoming 15 minutes before match start time. Make sure your slot is booked before the match starts!'
      : 'Room ID aur Password match start hone se 15 minute pehle My Matches → Booked ya Upcoming folder me automatically dikh jata hai. Bas match join karke ready rahiye!';
  }

  if (intent === 'ff_tips') {
    const qLower = rawQuery.toLowerCase();
    if (hasAny(qLower, ['sensitivity', 'headshot', 'one tap', 'onetap', 'dpi', 'सेंसिटिविटी', 'हेडशॉट', 'वन टैप', 'डीपीआई'])) {
      return lang === 'en'
        ? 'Free Fire MAX Headshot & Sensitivity Setup: General 96–100, Red Dot 88–94, 2x Scope 82–88, 4x Scope 76–82. Drag fire button smoothly upward toward chest-to-head and keep fire button size around 42–48% for crisp one-taps!'
        : 'Free Fire MAX Headshot & Sensitivity Setup: General 96–100, Red Dot 88–94, 2x Scope 82–88 aur 4x Scope 76–82 rakhein. Fire button size 42–48% par set karke chest se upar smooth drag karein, one-tap headshot aasani se lagenge!';
    }
    if (hasAny(qLower, ['gun', 'weapon', 'character', 'skill', 'गन', 'हथियार', 'कैरेक्टर', 'किरदार', 'स्किल'])) {
      return lang === 'en'
        ? 'Best Free Fire MAX Combos: Use M1887 + MP40/UMP for close-range Clash Squad or SCAR/Woodpecker + MP40 for BR tournaments. Strong character setup: Tatsuya or Orion + Kelly + Hayato + Moco!'
        : 'Best Free Fire MAX Loadout & Character Combo: Clash Squad me M1887 + MP40/UMP aur BR tournament me Woodpecker/SCAR + MP40 best rehta hai. Character skills me Tatsuya ya Orion ke saath Kelly + Hayato + Moco lagayein!';
    }
    if (hasAny(qLower, ['gloo', 'lag', 'ping', 'rank push', 'ग्लू', 'लैग', 'पिंग', 'रैंक पुश'])) {
      return lang === 'en'
        ? 'Pro Survival & Lag Fix Tips: Turn on Smooth graphics + High FPS before custom rooms so there is zero frame drop. Carry 4+ gloo walls for final zone cover, practice fast crouch gloo wall, and hold high ground with your squad!'
        : 'Pro Survival & Lag Fix Tips: Custom room se pehle Graphics Smooth + High FPS par rakhein taaki bilkul lag na ho. Final zone ke liye kam se kam 4 Gloo Walls rakhein, fast sit-up gloo wall use karein aur squad ke saath high-ground cover pakdein!';
    }
    return lang === 'en'
      ? 'Free Fire MAX Pro Tips: Keep General sensitivity at 95–100 and Red Dot at 85–90 for smooth headshots. Use Smooth graphics + High FPS for lag-free custom rooms, pair Tatsuya/Orion + Kelly + Hayato, and stay with your squad for Booyah points!'
      : 'Free Fire MAX Pro Tips:\n1. Sensitivity: General 96–100 aur Red Dot 88–94 rakhein smooth headshot ke liye.\n2. Guns & Skills: M1887/MP40 ke saath Tatsuya ya Orion + Kelly + Hayato combo best hai.\n3. Lag-Free Room: Match se pehle Smooth graphics + High FPS on karein aur final zone me gloo wall cover ke saath khelein!';
  }

  if (intent === 'notifications_help') {
    return lang === 'en'
      ? 'Open the Bell icon on the top bar to see all Room ID alerts, wallet updates, and admin announcements. Keep Notification permission Allowed in phone settings so lock-screen alerts arrive on time.'
      : 'Upar Bell icon par tap karke saare Room ID, wallet aur admin alerts dekh sakte hain. Phone settings me Matrix Arena ki Notification permission Allow rakhein taaki lock screen par bhi alert aaye.';
  }

  if (intent === 'support') {
    return lang === 'en'
      ? 'For instant admin support on any payment, UTR, withdrawal, or match issue, open Profile → Help & Support and tap Telegram or WhatsApp to message us directly!'
      : 'Agar payment, UTR, withdraw ya match result me koi dikkat hai, to Profile → Help kholein aur wahan se sidha Telegram ya WhatsApp par admin ko message kar dein!';
  }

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

  if (intent === 'profile_info') {
    return lang === 'en'
      ? `You are signed in as ${name}${snapshot.ffIgn ? ` (Free Fire IGN: ${snapshot.ffIgn})` : ''}. You can update your custom profile photo, IGN, UID, and payout UPI anytime from the Profile tab.`
      : `Aap ${name}${snapshot.ffIgn ? ` (IGN: ${snapshot.ffIgn})` : ''} ke naam se logged in hain. Profile page se aap apni marzi ki profile photo, IGN, UID aur UPI kabhi bhi update kar sakte hain.`;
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
      const cleanRef = sanitizePayoutReference(w.payoutReference);
      const refText = cleanRef ? ` · Ref: ${cleanRef}` : '';
      const cleanNote = sanitizeAdminNote(w.adminNote);
      const noteText = w.status === 'rejected' && cleanNote ? ` · Note: ${cleanNote}` : '';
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

  if (intent === 'account_summary') {
    const activeCount = snapshot.registrations.filter((r) => r.paymentStatus !== 'rejected').length;
    const pendingTopupsCount = snapshot.topups.filter((t) => t.status === 'pending').length;
    const latestWd = [...snapshot.withdrawals].sort(
      (a, b) =>
        (getTimestampMillis(b.createdAt) || Number.MAX_SAFE_INTEGER) -
        (getTimestampMillis(a.createdAt) || Number.MAX_SAFE_INTEGER),
    )[0];

    if (lang === 'en') {
      return [
        `Live Account Status for ${name}:`,
        `• Wallet Balance: ${formatPoints(snapshot.balance)} Pts`,
        `• Active Booked Matches: ${activeCount}`,
        `• Pending Add Money Requests: ${pendingTopupsCount}`,
        latestWd
          ? `• Latest Withdrawal: ${formatPoints(latestWd.points)} Pts (${latestWd.status.toUpperCase()})`
          : '• Latest Withdrawal: None submitted yet',
      ].join('\n');
    }

    return [
      `${name}, aapka Live Account Status:`,
      `• Wallet Balance: ${formatPoints(snapshot.balance)} Pts`,
      `• Active Booked Matches: ${activeCount}`,
      `• Pending Add Money Requests: ${pendingTopupsCount}`,
      latestWd
        ? `• Latest Withdraw Status: ${formatPoints(latestWd.points)} Pts (${latestWd.status.toUpperCase()})`
        : '• Latest Withdraw Status: Abhi koi withdrawal request nahi hai',
    ].join('\n');
  }

  return lang === 'en'
    ? 'Sorry, I cannot provide information about other topics. I am the Matrix Arena assistant, so please ask me about Free Fire or this tournament app — and if you have any problem, please contact the admin via Profile → Help.'
    : 'Maaf kijiye, main ye sab chij ki jankari nahi de sakti. Main Matrix Arena ki assistant hu, to aap mujhse Free Fire ya tournament app ke baare me kuch bhi poochiye — aur agar koi problem hai to Profile → Help me jaakar admin se contact karein.';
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
