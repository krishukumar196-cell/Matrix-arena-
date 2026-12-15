import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../lib/firebase';
import { buildPlayerNotifications, type AppNotification } from '../lib/notifications';
import { useAuth } from './useAuth';
import type {
  MatchResult,
  NotificationDoc,
  Registration,
  Tournament,
  WalletTopup,
  WalletWithdrawal,
} from '../types/models';

export type BrowserPermissionState = 'default' | 'granted' | 'denied' | 'unsupported';

interface NotificationContextValue {
  notifications: AppNotification[];
  unreadIds: Set<string>;
  unreadCount: number;
  loading: boolean;
  activeToast: AppNotification | null;
  dismissToast: () => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  browserPermission: BrowserPermissionState;
  browserAlertsEnabled: boolean;
  requestBrowserAlerts: () => Promise<BrowserPermissionState>;
  toggleBrowserAlerts: (enabled: boolean) => void;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

function readIdsStorageKey(uid: string) {
  return `matrix_arena_notif_read_${uid}`;
}

function browserPrefStorageKey(uid: string) {
  return `matrix_arena_notif_browser_${uid}`;
}

function loadReadIds(uid: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(readIdsStorageKey(uid));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((v): v is string => typeof v === 'string'));
    }
  } catch {
    // Ignore storage access errors
  }
  return new Set();
}

function saveReadIds(uid: string, ids: Set<string>) {
  try {
    const capped = Array.from(ids).slice(-250);
    window.localStorage.setItem(readIdsStorageKey(uid), JSON.stringify(capped));
  } catch {
    // Ignore storage quota errors
  }
}

function getBrowserPermission(): BrowserPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { user, authReady } = useAuth();

  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [tournamentsById, setTournamentsById] = useState<Record<string, Tournament>>({});
  const [recentTournaments, setRecentTournaments] = useState<Tournament[]>([]);
  const [topups, setTopups] = useState<WalletTopup[]>([]);
  const [withdrawals, setWithdrawals] = useState<WalletWithdrawal[]>([]);
  const [matchResults, setMatchResults] = useState<MatchResult[]>([]);
  const [adminNotifications, setAdminNotifications] = useState<NotificationDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [activeToast, setActiveToast] = useState<AppNotification | null>(null);
  const [browserPermission, setBrowserPermission] = useState<BrowserPermissionState>(getBrowserPermission);
  const [browserAlertsEnabled, setBrowserAlertsEnabled] = useState(false);

  const hydratedAtRef = useRef<number>(0);
  const knownIdsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);

  // Sync persisted read IDs & alert preference when user changes
  useEffect(() => {
    knownIdsRef.current = new Set();
    hydratedAtRef.current = Date.now() + 2500;
    setActiveToast(null);
    setBrowserPermission(getBrowserPermission());

    if (!user) {
      setReadIds(new Set());
      setBrowserAlertsEnabled(false);
      return;
    }

    setReadIds(loadReadIds(user.uid));
    try {
      const savedPref = window.localStorage.getItem(browserPrefStorageKey(user.uid));
      setBrowserAlertsEnabled(savedPref === '1' && getBrowserPermission() === 'granted');
    } catch {
      setBrowserAlertsEnabled(false);
    }
  }, [user?.uid]);

  // Periodically refresh nowMs (every 60s) so room unlock & starting-soon alerts flip automatically
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Subscribe to real Firestore collections for signed-in user
  useEffect(() => {
    if (!authReady) return;
    if (!db || !isFirebaseConfigured || !user) {
      setRegistrations([]);
      setTournamentsById({});
      setRecentTournaments([]);
      setTopups([]);
      setWithdrawals([]);
      setMatchResults([]);
      setAdminNotifications([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    let settledCount = 0;
    const markSettled = () => {
      settledCount += 1;
      if (settledCount >= 2) setLoading(false);
    };

    const unsubRegs = onSnapshot(
      query(collection(db, 'registrations'), where('userId', '==', user.uid), limit(30)),
      async (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Registration, 'id'>),
        }));
        setRegistrations(list);

        const uniqueIds = Array.from(new Set(list.map((r) => r.tournamentId)));
        const map: Record<string, Tournament> = {};
        await Promise.all(
          uniqueIds.map(async (tid) => {
            try {
              const tSnap = await getDoc(doc(db!, 'tournaments', tid));
              if (tSnap.exists()) {
                map[tid] = { id: tSnap.id, ...(tSnap.data() as Omit<Tournament, 'id'>) };
              }
            } catch {
              // Ignore missing tournament
            }
          }),
        );
        setTournamentsById((prev) => ({ ...prev, ...map }));
        markSettled();
      },
      () => {
        markSettled();
      },
    );

    const unsubTourneys = onSnapshot(
      query(collection(db, 'tournaments'), orderBy('startTime', 'desc'), limit(15)),
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Tournament, 'id'>),
        }));
        setRecentTournaments(items);
        setTournamentsById((prev) => {
          const next = { ...prev };
          items.forEach((t) => {
            next[t.id] = t;
          });
          return next;
        });
        markSettled();
      },
      () => {
        markSettled();
      },
    );

    const unsubTopups = onSnapshot(
      query(collection(db, 'wallet_topups'), where('userId', '==', user.uid), limit(30)),
      (snap) => {
        setTopups(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WalletTopup, 'id'>) })),
        );
      },
      () => {},
    );

    const unsubWithdrawals = onSnapshot(
      query(collection(db, 'wallet_withdrawals'), where('userId', '==', user.uid), limit(30)),
      (snap) => {
        setWithdrawals(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WalletWithdrawal, 'id'>) })),
        );
      },
      () => {},
    );

    const unsubResults = onSnapshot(
      query(collection(db, 'match_results'), where('userId', '==', user.uid), limit(30)),
      (snap) => {
        setMatchResults(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MatchResult, 'id'>) })),
        );
      },
      () => {},
    );

    const unsubAdminNotifs = onSnapshot(
      query(
        collection(db, 'notifications'),
        where('userId', 'in', [user.uid, 'ALL']),
        limit(30),
      ),
      (snap) => {
        setAdminNotifications(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationDoc, 'id'>) })),
        );
      },
      () => {},
    );

    return () => {
      unsubRegs();
      unsubTourneys();
      unsubTopups();
      unsubWithdrawals();
      unsubResults();
      unsubAdminNotifs();
    };
  }, [authReady, user?.uid]);

  const notifications = useMemo(() => {
    if (!user) return [];
    return buildPlayerNotifications({
      nowMs,
      registrations,
      tournamentsById,
      recentTournaments,
      topups,
      withdrawals,
      matchResults,
      adminNotifications,
    });
  }, [
    user,
    nowMs,
    registrations,
    tournamentsById,
    recentTournaments,
    topups,
    withdrawals,
    matchResults,
    adminNotifications,
  ]);

  const unreadIds = useMemo(() => {
    const next = new Set<string>();
    notifications.forEach((n) => {
      if (!readIds.has(n.id)) next.add(n.id);
    });
    return next;
  }, [notifications, readIds]);

  // Trigger live in-app toast & optional browser alert for newly arrived notifications after initial hydration
  useEffect(() => {
    if (!user || loading) return;

    const currentIds = new Set(notifications.map((n) => n.id));
    if (Date.now() < hydratedAtRef.current) {
      knownIdsRef.current = currentIds;
      return;
    }

    const newlyArrived = notifications.find(
      (n) => !knownIdsRef.current.has(n.id) && !readIds.has(n.id),
    );
    knownIdsRef.current = currentIds;

    if (newlyArrived) {
      setActiveToast(newlyArrived);
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setActiveToast(null);
      }, 6000);

      if (
        browserAlertsEnabled &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted'
      ) {
        try {
          new window.Notification(newlyArrived.title, {
            body: newlyArrived.message,
          });
        } catch {
          // Ignore browser Notification constructor errors in restricted contexts
        }
      }
    }
  }, [user, loading, notifications, readIds, browserAlertsEnabled]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const dismissToast = useCallback(() => {
    setActiveToast(null);
  }, []);

  const markAsRead = useCallback(
    (id: string) => {
      if (!user) return;
      setReadIds((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        saveReadIds(user.uid, next);
        return next;
      });
    },
    [user],
  );

  const markAllAsRead = useCallback(() => {
    if (!user) return;
    setReadIds((prev) => {
      const next = new Set(prev);
      notifications.forEach((n) => next.add(n.id));
      saveReadIds(user.uid, next);
      return next;
    });
  }, [user, notifications]);

  const requestBrowserAlerts = useCallback(async (): Promise<BrowserPermissionState> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPermission('unsupported');
      return 'unsupported';
    }
    try {
      const res = await window.Notification.requestPermission();
      setBrowserPermission(res);
      const granted = res === 'granted';
      setBrowserAlertsEnabled(granted);
      if (user) {
        try {
          window.localStorage.setItem(browserPrefStorageKey(user.uid), granted ? '1' : '0');
        } catch {
          // Ignore
        }
      }
      return res;
    } catch {
      const current = getBrowserPermission();
      setBrowserPermission(current);
      return current;
    }
  }, [user]);

  const toggleBrowserAlerts = useCallback(
    (enabled: boolean) => {
      setBrowserAlertsEnabled(enabled);
      if (user) {
        try {
          window.localStorage.setItem(browserPrefStorageKey(user.uid), enabled ? '1' : '0');
        } catch {
          // Ignore
        }
      }
    },
    [user],
  );

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      unreadIds,
      unreadCount: unreadIds.size,
      loading,
      activeToast,
      dismissToast,
      markAsRead,
      markAllAsRead,
      browserPermission,
      browserAlertsEnabled,
      requestBrowserAlerts,
      toggleBrowserAlerts,
    }),
    [
      notifications,
      unreadIds,
      loading,
      activeToast,
      dismissToast,
      markAsRead,
      markAllAsRead,
      browserPermission,
      browserAlertsEnabled,
      requestBrowserAlerts,
      toggleBrowserAlerts,
    ],
  );

  return (
    <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used inside NotificationProvider');
  }
  return ctx;
}
