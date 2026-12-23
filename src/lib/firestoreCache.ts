import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  where,
  type Firestore,
} from 'firebase/firestore';
import { db, handleFirestoreError, isFirebaseConfigured, OperationType } from './firebase';
import { sortLeaderboard } from './scoring';
import { sanitizeAdminNote, sanitizePayoutReference } from './validation';
import { normalizeWalletTopupStatus, sortTopupsNewestFirst } from './wallet';
import type {
  MatchResult,
  NotificationDoc,
  PaymentSettings,
  PushSettings,
  Registration,
  Tournament,
  TournamentMode,
  TournamentStatus,
  WalletTopup,
  WalletWithdrawal,
} from '../types/models';

export const CACHE_TTL_5_MIN = 5 * 60 * 1000;
const PAYMENT_SETTINGS_STORAGE_KEY = 'matrix_payment_settings_cache_v1';

export function parseTournamentDoc(id: string, data: Record<string, unknown>): Tournament {
  return {
    id,
    title: String(data.title ?? ''),
    mode: data.mode as TournamentMode,
    map: data.map as Tournament['map'],
    entryFee: Number(data.entryFee ?? 0),
    prizePool: Number(data.prizePool ?? 0),
    perKillPrize: Number(data.perKillPrize ?? 0),
    prizeBreakdown: (data.prizeBreakdown ?? {}) as Record<string, number>,
    scoringRules: (data.scoringRules as Tournament['scoringRules']) ?? { kill: 1, placement: {} },
    maxSlots: Number(data.maxSlots ?? 48),
    filledSlots: Number(data.filledSlots ?? 0),
    startTime: data.startTime as Tournament['startTime'],
    revealAt: data.revealAt as Tournament['revealAt'],
    status: data.status as TournamentStatus,
    rules: String(data.rules ?? ''),
    upiId: String(data.upiId ?? ''),
    upiQrDataUrl: String(data.upiQrDataUrl ?? ''),
    posterDataUrl: typeof data.posterDataUrl === 'string' ? data.posterDataUrl : '',
    createdAt: (data.createdAt as Tournament['createdAt']) ?? null,
  };
}

function getMs(ts?: { toMillis?: () => number } | null): number {
  return ts && typeof ts.toMillis === 'function' ? ts.toMillis() : 0;
}

export function sortTournamentsByStartDesc(items: Tournament[]): Tournament[] {
  return [...items].sort((a, b) => getMs(b.startTime) - getMs(a.startTime));
}

/* ============================================================================
 * 1. IN-MEMORY TOURNAMENT MAP CACHE + DEDUPLICATED MISSING DOC FETCH
 * ============================================================================ */
const tournamentMemoryCache = new Map<string, Tournament>();
const inflightTournamentFetches = new Map<string, Promise<Tournament | null>>();

export function seedTournamentCache(list: Tournament[]): void {
  list.forEach((t) => {
    if (t && t.id) {
      tournamentMemoryCache.set(t.id, t);
    }
  });
}

export function getCachedTournament(id: string): Tournament | undefined {
  return tournamentMemoryCache.get(id);
}

export async function fetchMissingTournaments(
  firestore: Firestore,
  ids: string[],
): Promise<Record<string, Tournament>> {
  const result: Record<string, Tournament> = {};
  const missing: string[] = [];

  for (const tid of ids) {
    if (!tid) continue;
    const cached = tournamentMemoryCache.get(tid);
    if (cached) {
      result[tid] = cached;
    } else if (!missing.includes(tid)) {
      missing.push(tid);
    }
  }

  if (missing.length > 0) {
    await Promise.all(
      missing.map(async (tid) => {
        let inflight = inflightTournamentFetches.get(tid);
        if (!inflight) {
          inflight = getDoc(doc(firestore, 'tournaments', tid))
            .then((snap) => {
              if (!snap.exists()) return null;
              const parsed = parseTournamentDoc(snap.id, snap.data() as Record<string, unknown>);
              tournamentMemoryCache.set(tid, parsed);
              return parsed;
            })
            .catch(() => null)
            .finally(() => {
              inflightTournamentFetches.delete(tid);
            });
          inflightTournamentFetches.set(tid, inflight);
        }
        const fetched = await inflight;
        if (fetched) {
          result[tid] = fetched;
        }
      }),
    );
  }

  return result;
}

/* ============================================================================
 * 2. SHARED SINGLETON REAL-TIME SUBSCRIPTIONS (PREVENT DUPLICATE LISTENERS)
 * ============================================================================ */
const TEARDOWN_GRACE_MS = 2000;

// 2a. Active tournaments: status in ['upcoming', 'live'], limit(30)
interface ActiveTourneySubscriber {
  onData: (items: Tournament[]) => void;
  onError?: (err: unknown) => void;
}
let activeTourneySubs = new Set<ActiveTourneySubscriber>();
let activeTourneyUnsub: (() => void) | null = null;
let activeTourneyTeardownTimer: number | null = null;
let activeTourneySnapshot: Tournament[] | null = null;

export function subscribeActiveTournaments(
  onData: (items: Tournament[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  if (!db || !isFirebaseConfigured) {
    onData([]);
    return () => {};
  }

  if (activeTourneyTeardownTimer !== null) {
    window.clearTimeout(activeTourneyTeardownTimer);
    activeTourneyTeardownTimer = null;
  }

  const sub: ActiveTourneySubscriber = { onData, onError };
  activeTourneySubs.add(sub);

  if (activeTourneySnapshot !== null) {
    onData(activeTourneySnapshot);
  }

  if (!activeTourneyUnsub) {
    const q = query(
      collection(db, 'tournaments'),
      where('status', 'in', ['upcoming', 'live']),
      limit(30),
    );
    activeTourneyUnsub = onSnapshot(
      q,
      (snap) => {
        const list = sortTournamentsByStartDesc(
          snap.docs.map((d) => parseTournamentDoc(d.id, d.data() as Record<string, unknown>)),
        );
        activeTourneySnapshot = list;
        seedTournamentCache(list);
        activeTourneySubs.forEach((s) => s.onData(list));
      },
      (err) => {
        activeTourneySubs.forEach((s) => s.onError?.(err));
      },
    );
  }

  return () => {
    activeTourneySubs.delete(sub);
    if (activeTourneySubs.size === 0 && activeTourneyUnsub) {
      activeTourneyTeardownTimer = window.setTimeout(() => {
        if (activeTourneySubs.size === 0 && activeTourneyUnsub) {
          activeTourneyUnsub();
          activeTourneyUnsub = null;
          activeTourneySnapshot = null;
        }
        activeTourneyTeardownTimer = null;
      }, TEARDOWN_GRACE_MS);
    }
  };
}

// 2b. Single-doc Wallet listener: wallets/{uid}
interface WalletSubscriber {
  onData: (balance: number) => void;
  onError?: (err: unknown) => void;
}
let walletSubsUid: string | null = null;
let walletSubs = new Set<WalletSubscriber>();
let walletUnsub: (() => void) | null = null;
let walletTeardownTimer: number | null = null;
let walletBalanceSnapshot: number | null = null;

function teardownWalletListener() {
  if (walletUnsub) {
    walletUnsub();
    walletUnsub = null;
  }
  walletSubsUid = null;
  walletBalanceSnapshot = null;
}

export function subscribeWalletBalance(
  uid: string,
  onData: (balance: number) => void,
  onError?: (err: unknown) => void,
): () => void {
  if (!db || !isFirebaseConfigured || !uid) {
    onData(0);
    return () => {};
  }

  if (walletTeardownTimer !== null) {
    window.clearTimeout(walletTeardownTimer);
    walletTeardownTimer = null;
  }

  if (walletSubsUid && walletSubsUid !== uid) {
    teardownWalletListener();
    walletSubs.clear();
  }

  walletSubsUid = uid;
  const sub: WalletSubscriber = { onData, onError };
  walletSubs.add(sub);

  if (walletBalanceSnapshot !== null) {
    onData(walletBalanceSnapshot);
  }

  if (!walletUnsub) {
    walletUnsub = onSnapshot(
      doc(db, 'wallets', uid),
      (snap) => {
        const raw = snap.exists() ? Number(snap.data().balance ?? 0) : 0;
        const bal = Number.isFinite(raw) ? raw : 0;
        walletBalanceSnapshot = bal;
        walletSubs.forEach((s) => s.onData(bal));
      },
      (err) => {
        walletSubs.forEach((s) => s.onError?.(err));
      },
    );
  }

  return () => {
    walletSubs.delete(sub);
    if (walletSubs.size === 0 && walletUnsub) {
      walletTeardownTimer = window.setTimeout(() => {
        if (walletSubs.size === 0) {
          teardownWalletListener();
        }
        walletTeardownTimer = null;
      }, TEARDOWN_GRACE_MS);
    }
  };
}

// 2c. Scoped User Wallet Top-Ups listener: where('userId', '==', uid), limit(15)
interface TopupsSubscriber {
  onData: (items: WalletTopup[]) => void;
  onError?: (err: unknown) => void;
}
let topupsSubsUid: string | null = null;
let topupsSubs = new Set<TopupsSubscriber>();
let topupsUnsub: (() => void) | null = null;
let topupsTeardownTimer: number | null = null;
let topupsSnapshot: WalletTopup[] | null = null;

function teardownTopupsListener() {
  if (topupsUnsub) {
    topupsUnsub();
    topupsUnsub = null;
  }
  topupsSubsUid = null;
  topupsSnapshot = null;
}

export function subscribeUserWalletTopups(
  uid: string,
  onData: (items: WalletTopup[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  if (!db || !isFirebaseConfigured || !uid) {
    onData([]);
    return () => {};
  }

  if (topupsTeardownTimer !== null) {
    window.clearTimeout(topupsTeardownTimer);
    topupsTeardownTimer = null;
  }

  if (topupsSubsUid && topupsSubsUid !== uid) {
    teardownTopupsListener();
    topupsSubs.clear();
  }

  topupsSubsUid = uid;
  const sub: TopupsSubscriber = { onData, onError };
  topupsSubs.add(sub);

  if (topupsSnapshot !== null) {
    onData(topupsSnapshot);
  }

  if (!topupsUnsub) {
    const q = query(
      collection(db, 'wallet_topups'),
      where('userId', '==', uid),
      limit(15),
    );
    topupsUnsub = onSnapshot(
      q,
      (snap) => {
        const list: WalletTopup[] = sortTopupsNewestFirst(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              userId: String(data.userId ?? ''),
              amount: Number(data.amount ?? 0),
              points: Number(data.points ?? 0),
              utrNumber: String(data.utrNumber ?? ''),
              paymentProofId: String(data.paymentProofId ?? ''),
              status: normalizeWalletTopupStatus(data.status),
              adminNote: sanitizeAdminNote(String(data.adminNote ?? '')),
              createdAt: data.createdAt ?? null,
              clientOrderId:
                typeof data.clientOrderId === 'string' && data.clientOrderId.trim()
                  ? data.clientOrderId.trim()
                  : typeof data.orderId === 'string' && data.orderId.trim()
                    ? data.orderId.trim()
                    : undefined,
            };
          }),
        );
        topupsSnapshot = list;
        topupsSubs.forEach((s) => s.onData(list));
      },
      (err) => {
        topupsSubs.forEach((s) => s.onError?.(err));
      },
    );
  }

  return () => {
    topupsSubs.delete(sub);
    if (topupsSubs.size === 0 && topupsUnsub) {
      topupsTeardownTimer = window.setTimeout(() => {
        if (topupsSubs.size === 0) {
          teardownTopupsListener();
        }
        topupsTeardownTimer = null;
      }, TEARDOWN_GRACE_MS);
    }
  };
}

// 2d. Scoped User Registrations listener: where('userId', '==', uid), limit(25)
interface RegsSubscriber {
  onData: (items: Registration[]) => void;
  onError?: (err: unknown) => void;
}
let regsSubsUid: string | null = null;
let regsSubs = new Set<RegsSubscriber>();
let regsUnsub: (() => void) | null = null;
let regsTeardownTimer: number | null = null;
let regsSnapshot: Registration[] | null = null;

function teardownRegsListener() {
  if (regsUnsub) {
    regsUnsub();
    regsUnsub = null;
  }
  regsSubsUid = null;
  regsSnapshot = null;
}

export function subscribeUserRegistrations(
  uid: string,
  onData: (items: Registration[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  if (!db || !isFirebaseConfigured || !uid) {
    onData([]);
    return () => {};
  }

  if (regsTeardownTimer !== null) {
    window.clearTimeout(regsTeardownTimer);
    regsTeardownTimer = null;
  }

  if (regsSubsUid && regsSubsUid !== uid) {
    teardownRegsListener();
    regsSubs.clear();
  }

  regsSubsUid = uid;
  const sub: RegsSubscriber = { onData, onError };
  regsSubs.add(sub);

  if (regsSnapshot !== null) {
    onData(regsSnapshot);
  }

  if (!regsUnsub) {
    const q = query(
      collection(db, 'registrations'),
      where('userId', '==', uid),
      limit(25),
    );
    regsUnsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const raw = d.data() as Omit<Registration, 'id'>;
            return {
              id: d.id,
              ...raw,
              adminNote: sanitizeAdminNote(raw.adminNote),
            };
          })
          .sort((a, b) => getMs(b.createdAt) - getMs(a.createdAt));
        regsSnapshot = list;
        regsSubs.forEach((s) => s.onData(list));
      },
      (err) => {
        regsSubs.forEach((s) => s.onError?.(err));
      },
    );
  }

  return () => {
    regsSubs.delete(sub);
    if (regsSubs.size === 0 && regsUnsub) {
      regsTeardownTimer = window.setTimeout(() => {
        if (regsSubs.size === 0) {
          teardownRegsListener();
        }
        regsTeardownTimer = null;
      }, TEARDOWN_GRACE_MS);
    }
  };
}

/* ============================================================================
 * 3. TTL / SESSION-CACHED getDoc & getDocs HELPERS (NO UNBOUNDED SCANS)
 * ============================================================================ */
interface TimedEntry<T> {
  data: T;
  fetchedAt: number;
}

let completedTourneysCache: TimedEntry<Tournament[]> | null = null;
export async function fetchCompletedTournamentsCached(forceRefresh = false): Promise<Tournament[]> {
  if (!db) return [];
  if (
    !forceRefresh &&
    completedTourneysCache &&
    Date.now() - completedTourneysCache.fetchedAt < CACHE_TTL_5_MIN
  ) {
    return completedTourneysCache.data;
  }
  const snap = await getDocs(
    query(collection(db, 'tournaments'), where('status', '==', 'completed'), limit(20)),
  );
  const list = sortTournamentsByStartDesc(
    snap.docs.map((d) => parseTournamentDoc(d.id, d.data() as Record<string, unknown>)),
  );
  seedTournamentCache(list);
  completedTourneysCache = { data: list, fetchedAt: Date.now() };
  return list;
}

let leaderboardTourneysCache: TimedEntry<Tournament[]> | null = null;
export async function fetchLeaderboardTournamentsCached(forceRefresh = false): Promise<Tournament[]> {
  if (!db) return [];
  if (
    !forceRefresh &&
    leaderboardTourneysCache &&
    Date.now() - leaderboardTourneysCache.fetchedAt < CACHE_TTL_5_MIN
  ) {
    return leaderboardTourneysCache.data;
  }
  const snap = await getDocs(
    query(
      collection(db, 'tournaments'),
      where('status', 'in', ['completed', 'live']),
      limit(20),
    ),
  );
  const list = sortTournamentsByStartDesc(
    snap.docs.map((d) => parseTournamentDoc(d.id, d.data() as Record<string, unknown>)),
  );
  seedTournamentCache(list);
  leaderboardTourneysCache = { data: list, fetchedAt: Date.now() };
  return list;
}

let verifiedRankingsCache: TimedEntry<MatchResult[]> | null = null;
export async function fetchVerifiedRankingsCached(forceRefresh = false): Promise<MatchResult[]> {
  if (!db) return [];
  if (
    !forceRefresh &&
    verifiedRankingsCache &&
    Date.now() - verifiedRankingsCache.fetchedAt < CACHE_TTL_5_MIN
  ) {
    return verifiedRankingsCache.data;
  }
  const snap = await getDocs(
    query(collection(db, 'match_results'), where('verificationStatus', '==', 'verified'), limit(40)),
  );
  const list = snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<MatchResult, 'id'>),
  }));
  verifiedRankingsCache = { data: list, fetchedAt: Date.now() };
  return list;
}

const tournamentResultsCache = new Map<string, TimedEntry<MatchResult[]>>();
export async function fetchTournamentResultsCached(
  tournamentId: string,
  forceRefresh = false,
): Promise<MatchResult[]> {
  if (!db || !tournamentId) return [];
  const cached = tournamentResultsCache.get(tournamentId);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_5_MIN) {
    return cached.data;
  }
  const snap = await getDocs(
    query(
      collection(db, 'match_results'),
      where('tournamentId', '==', tournamentId),
      where('verificationStatus', '==', 'verified'),
      limit(20),
    ),
  );
  const list = sortLeaderboard(
    snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MatchResult, 'id'>) })),
  );
  tournamentResultsCache.set(tournamentId, { data: list, fetchedAt: Date.now() });
  return list;
}

const userMatchResultsCache = new Map<string, TimedEntry<MatchResult[]>>();
export function invalidateUserMatchResultsCache(uid?: string): void {
  if (uid) {
    userMatchResultsCache.delete(uid);
  } else {
    userMatchResultsCache.clear();
  }
}

export async function fetchUserMatchResultsCached(
  uid: string,
  forceRefresh = false,
): Promise<MatchResult[]> {
  if (!db || !uid) return [];
  const cached = userMatchResultsCache.get(uid);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_5_MIN) {
    return cached.data;
  }
  const snap = await getDocs(
    query(collection(db, 'match_results'), where('userId', '==', uid), limit(20)),
  );
  const list = snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<MatchResult, 'id'>) }))
    .sort((a, b) => getMs(b.createdAt) - getMs(a.createdAt));
  userMatchResultsCache.set(uid, { data: list, fetchedAt: Date.now() });
  return list;
}

const userWithdrawalsCache = new Map<string, TimedEntry<WalletWithdrawal[]>>();
export function invalidateUserWithdrawalsCache(uid?: string): void {
  if (uid) {
    userWithdrawalsCache.delete(uid);
  } else {
    userWithdrawalsCache.clear();
  }
}

export async function fetchUserWalletWithdrawalsCached(
  uid: string,
  forceRefresh = false,
): Promise<WalletWithdrawal[]> {
  if (!db || !uid) return [];
  const cached = userWithdrawalsCache.get(uid);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_5_MIN) {
    return cached.data;
  }
  const snap = await getDocs(
    query(collection(db, 'wallet_withdrawals'), where('userId', '==', uid), limit(25)),
  );
  const list = sortTopupsNewestFirst(
    snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId ?? ''),
        userName: String(data.userName ?? ''),
        ffIgn: String(data.ffIgn ?? ''),
        upiId: String(data.upiId ?? ''),
        points: Number(data.points ?? 0),
        amount: Number(data.amount ?? 0),
        status: (data.status as WalletWithdrawal['status']) || 'pending',
        payoutReference: sanitizePayoutReference(String(data.payoutReference ?? '')),
        adminNote: sanitizeAdminNote(String(data.adminNote ?? '')),
        balanceDeducted: data.balanceDeducted === true,
        createdAt: data.createdAt ?? null,
      };
    }),
  );
  userWithdrawalsCache.set(uid, { data: list, fetchedAt: Date.now() });
  return list;
}

let paymentSettingsMemoryCache: TimedEntry<PaymentSettings | null> | null = null;
let paymentSettingsInflight: Promise<PaymentSettings | null> | null = null;
const PAYMENT_SETTINGS_IDB_DB = 'matrix_wallet_cache_db';
const PAYMENT_SETTINGS_IDB_STORE = 'kv';
const PAYMENT_SETTINGS_IDB_KEY = 'payment_settings_v1';

function readPaymentSettingsLocalStorage(): TimedEntry<PaymentSettings | null> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PAYMENT_SETTINGS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TimedEntry<PaymentSettings | null>;
    if (parsed && typeof parsed.fetchedAt === 'number' && Date.now() - parsed.fetchedAt < CACHE_TTL_5_MIN) {
      return parsed;
    }
  } catch {
    // Ignore malformed storage cache
  }
  return null;
}

function readPaymentSettingsIdb(): Promise<TimedEntry<PaymentSettings | null> | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(PAYMENT_SETTINGS_IDB_DB, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(PAYMENT_SETTINGS_IDB_STORE)) {
          database.createObjectStore(PAYMENT_SETTINGS_IDB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const database = req.result;
          const tx = database.transaction(PAYMENT_SETTINGS_IDB_STORE, 'readonly');
          const getReq = tx.objectStore(PAYMENT_SETTINGS_IDB_STORE).get(PAYMENT_SETTINGS_IDB_KEY);
          getReq.onsuccess = () => {
            const val = getReq.result as TimedEntry<PaymentSettings | null> | undefined;
            if (val && typeof val.fetchedAt === 'number' && Date.now() - val.fetchedAt < CACHE_TTL_5_MIN) {
              resolve(val);
            } else {
              resolve(null);
            }
          };
          getReq.onerror = () => resolve(null);
          tx.oncomplete = () => database.close();
        } catch {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function writePaymentSettingsIdb(entry: TimedEntry<PaymentSettings | null>): void {
  if (typeof indexedDB === 'undefined') return;
  try {
    const req = indexedDB.open(PAYMENT_SETTINGS_IDB_DB, 1);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains(PAYMENT_SETTINGS_IDB_STORE)) {
        database.createObjectStore(PAYMENT_SETTINGS_IDB_STORE);
      }
    };
    req.onsuccess = () => {
      try {
        const database = req.result;
        const tx = database.transaction(PAYMENT_SETTINGS_IDB_STORE, 'readwrite');
        tx.objectStore(PAYMENT_SETTINGS_IDB_STORE).put(entry, PAYMENT_SETTINGS_IDB_KEY);
        tx.oncomplete = () => database.close();
      } catch {
        // Ignore IndexedDB write errors
      }
    };
  } catch {
    // Ignore IndexedDB open errors
  }
}

export function readWarmPaymentSettingsSync(): PaymentSettings | null {
  if (paymentSettingsMemoryCache && Date.now() - paymentSettingsMemoryCache.fetchedAt < CACHE_TTL_5_MIN) {
    return paymentSettingsMemoryCache.data;
  }
  const ls = readPaymentSettingsLocalStorage();
  if (ls) {
    paymentSettingsMemoryCache = ls;
    return ls.data;
  }
  return null;
}

export async function fetchPaymentSettingsCached(
  forceRefresh = false,
): Promise<PaymentSettings | null> {
  if (!db) return null;

  if (
    !forceRefresh &&
    paymentSettingsMemoryCache &&
    Date.now() - paymentSettingsMemoryCache.fetchedAt < CACHE_TTL_5_MIN
  ) {
    return paymentSettingsMemoryCache.data;
  }

  if (!forceRefresh) {
    const ls = readPaymentSettingsLocalStorage();
    if (ls) {
      paymentSettingsMemoryCache = ls;
      return ls.data;
    }
    const idbEntry = await readPaymentSettingsIdb();
    if (idbEntry) {
      paymentSettingsMemoryCache = idbEntry;
      return idbEntry.data;
    }
  }

  if (!forceRefresh && paymentSettingsInflight) {
    return paymentSettingsInflight;
  }

  const fetchPromise = (async (): Promise<PaymentSettings | null> => {
    try {
      const snap = await getDoc(doc(db, 'app_config', 'payment_settings'));
      const result: PaymentSettings | null = snap.exists()
        ? {
            upiId: String(snap.data().upiId ?? ''),
            payeeName: String(snap.data().payeeName ?? ''),
            upiQrDataUrl: String(snap.data().upiQrDataUrl ?? ''),
            pointsPerRupee: Number(snap.data().pointsPerRupee ?? 1) || 1,
            minDeposit: Number(snap.data().minDeposit ?? 10) || 10,
            maxDeposit: Number(snap.data().maxDeposit ?? 10000) || 10000,
            minWithdraw:
              snap.data().minWithdraw !== undefined && Number(snap.data().minWithdraw) > 0
                ? Number(snap.data().minWithdraw)
                : 10,
            instructions: String(snap.data().instructions ?? ''),
            isEnabled: snap.data().isEnabled !== false,
          }
        : null;

      const entry: TimedEntry<PaymentSettings | null> = { data: result, fetchedAt: Date.now() };
      paymentSettingsMemoryCache = entry;
      writePaymentSettingsIdb(entry);
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(PAYMENT_SETTINGS_STORAGE_KEY, JSON.stringify(entry));
        } catch {
          // Quota exceeded (e.g. large QR dataUrl) — IndexedDB holds full entry
        }
      }
      return result;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, 'app_config/payment_settings');
    } finally {
      paymentSettingsInflight = null;
    }
  })();

  paymentSettingsInflight = fetchPromise;
  return fetchPromise;
}

let pushSettingsCache: TimedEntry<Record<string, unknown> | null> | null = null;
export async function fetchPushSettingsCached(): Promise<(Partial<PushSettings> & Record<string, unknown>) | null> {
  if (!db) return null;
  if (pushSettingsCache && Date.now() - pushSettingsCache.fetchedAt < CACHE_TTL_5_MIN) {
    return pushSettingsCache.data as (Partial<PushSettings> & Record<string, unknown>) | null;
  }
  const snap = await getDoc(doc(db, 'app_config', 'push_settings'));
  const data = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
  pushSettingsCache = { data, fetchedAt: Date.now() };
  return data as (Partial<PushSettings> & Record<string, unknown>) | null;
}

// Session-cached broadcast notifications (limit(15), fetched once per session)
let broadcastNotificationsSessionCache: NotificationDoc[] | null = null;
export async function fetchBroadcastNotificationsOnce(): Promise<NotificationDoc[]> {
  if (!db) return [];
  if (broadcastNotificationsSessionCache !== null) {
    return broadcastNotificationsSessionCache;
  }
  try {
    const snap = await getDocs(
      query(collection(db, 'notifications'), where('audience', '==', 'all'), limit(15)),
    );
    const list = snap.docs
      .map((d) => {
        const raw = d.data() as Omit<NotificationDoc, 'id'>;
        return {
          id: d.id,
          ...raw,
          title: sanitizeAdminNote(raw.title),
          body: sanitizeAdminNote(raw.body),
        };
      })
      .filter((n) => Boolean(n.title || n.body));
    broadcastNotificationsSessionCache = list;
    return list;
  } catch {
    return [];
  }
}

// Session-cached tournament-scoped notifications for joined matches (limit(15))
const tournamentNotifsCache = new Map<string, NotificationDoc[]>();
export async function fetchTournamentNotificationsOnce(
  joinedIds: string[],
): Promise<NotificationDoc[]> {
  if (!db || joinedIds.length === 0) return [];
  const slice = joinedIds.slice(0, 10);
  const key = slice.join(',');
  const cached = tournamentNotifsCache.get(key);
  if (cached) return cached;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'notifications'),
        where('audience', '==', 'tournament'),
        where('tournamentId', 'in', slice),
        limit(15),
      ),
    );
    const list = snap.docs
      .map((d) => {
        const raw = d.data() as Omit<NotificationDoc, 'id'>;
        return {
          id: d.id,
          ...raw,
          title: sanitizeAdminNote(raw.title),
          body: sanitizeAdminNote(raw.body),
        };
      })
      .filter((n) => Boolean(n.title || n.body));
    tournamentNotifsCache.set(key, list);
    return list;
  } catch {
    return [];
  }
}

export function resetSessionCachesOnSignOut(): void {
  broadcastNotificationsSessionCache = null;
  tournamentNotifsCache.clear();
  userMatchResultsCache.clear();
  userWithdrawalsCache.clear();
}
