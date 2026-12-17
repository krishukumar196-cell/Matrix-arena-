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
import {
  isRunningInIframe,
  registerAppServiceWorker,
  showOuterSystemNotification,
  syncFcmPushToken,
  type FcmSyncStatus,
} from '../lib/pushNotifications';
import {
  initNativeAndroidPush,
  isNativeCapacitorApp,
  requestNativePushPermissionOnLaunch,
} from '../lib/nativePush';
import { showNativeAndroidNotification } from '../lib/matrixVoice';
import { useAuth } from './useAuth';
import type {
  MatchResult,
  NotificationDoc,
  Registration,
  Tournament,
  TournamentRoom,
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
  isInIframe: boolean;
  isNativeApp: boolean;
  fcmSyncStatus: FcmSyncStatus;
  fcmErrorDetail: string | null;
  pendingNavigationPath: string | null;
  clearPendingNavigation: () => void;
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

function shownTrayIdsStorageKey(uid: string) {
  return `matrix_arena_tray_shown_${uid}`;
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

function loadShownTrayIds(uid: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(shownTrayIdsStorageKey(uid));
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

function saveShownTrayIds(uid: string, ids: Set<string>) {
  try {
    const capped = Array.from(ids).slice(-250);
    window.localStorage.setItem(shownTrayIdsStorageKey(uid), JSON.stringify(capped));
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
  const { user, profile, authReady } = useAuth();

  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [tournamentsById, setTournamentsById] = useState<Record<string, Tournament>>({});
  const [publishedRoomsById, setPublishedRoomsById] = useState<Record<string, TournamentRoom>>({});
  const [recentTournaments, setRecentTournaments] = useState<Tournament[]>([]);
  const [topups, setTopups] = useState<WalletTopup[]>([]);
  const [withdrawals, setWithdrawals] = useState<WalletWithdrawal[]>([]);
  const [matchResults, setMatchResults] = useState<MatchResult[]>([]);

  // Store notification docs by query source so all/player/tournament/legacy audiences merge cleanly
  const [allAudienceDocs, setAllAudienceDocs] = useState<NotificationDoc[]>([]);
  const [playerAudienceDocs, setPlayerAudienceDocs] = useState<NotificationDoc[]>([]);
  const [tournamentAudienceDocs, setTournamentAudienceDocs] = useState<NotificationDoc[]>([]);
  const [legacyAdminDocs, setLegacyAdminDocs] = useState<NotificationDoc[]>([]);

  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [activeToast, setActiveToast] = useState<AppNotification | null>(null);
  const [browserPermission, setBrowserPermission] = useState<BrowserPermissionState>(getBrowserPermission);
  const [browserAlertsEnabled, setBrowserAlertsEnabled] = useState(false);
  const [fcmSyncStatus, setFcmSyncStatus] = useState<FcmSyncStatus>('idle');
  const [fcmErrorDetail, setFcmErrorDetail] = useState<string | null>(null);
  const [isInIframe] = useState<boolean>(() => isRunningInIframe());
  const [isNativeApp] = useState<boolean>(() => isNativeCapacitorApp());
  const [nativePermSettled, setNativePermSettled] = useState<boolean>(() => !isNativeCapacitorApp());
  const [nativePushRetryTick, setNativePushRetryTick] = useState(0);
  const [pendingNavigationPath, setPendingNavigationPath] = useState<string | null>(null);

  const hydratedAtRef = useRef<number>(0);
  const knownIdsRef = useRef<Set<string>>(new Set());
  const shownTrayIdsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);

  // Register PWA service worker on web, OR request native Android notification permission immediately on app open
  useEffect(() => {
    if (!isNativeApp) {
      void registerAppServiceWorker();
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void requestNativePushPermissionOnLaunch()
        .then((result) => {
          if (cancelled) return;
          if (result === 'granted') {
            setBrowserPermission('granted');
            setBrowserAlertsEnabled(true);
          } else if (result === 'denied') {
            setBrowserPermission('denied');
          }
        })
        .finally(() => {
          if (!cancelled) {
            setNativePermSettled(true);
          }
        });
    }, 650);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isNativeApp]);

  // Register native Capacitor Android push notifications on login after initial permission check settles
  useEffect(() => {
    if (!authReady || !user || !isNativeApp || !nativePermSettled) return;

    let cleanupFn: (() => void) | null = null;
    let cancelled = false;

    void initNativeAndroidPush(user.uid, {
      onReceived: (alert) => {
        setActiveToast({
          id: alert.id,
          category: 'announcement',
          title: alert.title,
          message: alert.body,
          timestampMs: Date.now(),
          link: alert.link,
          isImportant: true,
        });
        if (toastTimerRef.current) {
          window.clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = window.setTimeout(() => {
          setActiveToast(null);
        }, 6500);
      },
      onActionPerformed: (targetPath) => {
        setPendingNavigationPath(targetPath);
      },
      onStatusChange: (status, detail) => {
        if (status === 'denied') {
          setBrowserPermission('denied');
          setFcmSyncStatus('idle');
          setFcmErrorDetail(detail || null);
        } else {
          setFcmSyncStatus(status);
          setFcmErrorDetail(status === 'error' ? detail || 'Token sync failed' : null);
        }
      },
    }).then((cleanup) => {
      if (cancelled) {
        cleanup();
      } else {
        cleanupFn = cleanup;
      }
    });

    return () => {
      cancelled = true;
      cleanupFn?.();
    };
  }, [authReady, user?.uid, isNativeApp, nativePermSettled, nativePushRetryTick]);

  // Sync persisted read IDs & alert preference when user changes
  useEffect(() => {
    knownIdsRef.current = new Set();
    hydratedAtRef.current = Date.now() + 2500;
    setActiveToast(null);
    const perm = getBrowserPermission();
    if (!isNativeApp) {
      setBrowserPermission(perm);
      setFcmSyncStatus('idle');
    }

    if (!user) {
      shownTrayIdsRef.current = new Set();
      setReadIds(new Set());
      setBrowserAlertsEnabled(false);
      setFcmSyncStatus('idle');
      setFcmErrorDetail(null);
      return;
    }

    shownTrayIdsRef.current = loadShownTrayIds(user.uid);
    setReadIds(loadReadIds(user.uid));

    // Automatically enable alerts for every new or existing account (no manual toggle required)
    const enableAlertsForAccount = async () => {
      if (isNativeApp) {
        setBrowserAlertsEnabled(true);
        try {
          window.localStorage.setItem(browserPrefStorageKey(user.uid), '1');
        } catch {
          // Ignore storage errors
        }
        return;
      }

      let currentPerm = getBrowserPermission();
      if (currentPerm === 'default' && !isInIframe && 'Notification' in window) {
        try {
          currentPerm = await window.Notification.requestPermission();
          setBrowserPermission(currentPerm);
        } catch {
          currentPerm = getBrowserPermission();
        }
      }

      const granted = currentPerm === 'granted';
      setBrowserAlertsEnabled(granted);
      if (granted) {
        try {
          window.localStorage.setItem(browserPrefStorageKey(user.uid), '1');
        } catch {
          // Ignore storage errors
        }
        if (!isInIframe) {
          setFcmSyncStatus('syncing');
          void syncFcmPushToken(user.uid, (fg) => {
            setActiveToast({
              id: fg.tag || `fcm-${Date.now()}`,
              category: 'announcement',
              title: fg.title,
              message: fg.body,
              timestampMs: Date.now(),
              link: fg.url || '/notifications',
              isImportant: true,
            });
          }).then((res) => setFcmSyncStatus(res.status));
        }
      }
    };

    void enableAlertsForAccount();

    // If the browser deferred notification prompt until first user tap, automatically trigger once on next tap
    if (!isNativeApp && !isInIframe && perm === 'default' && 'Notification' in window) {
      const handleFirstGesture = () => {
        if (getBrowserPermission() !== 'default') return;
        void window.Notification.requestPermission()
          .then((res) => {
            setBrowserPermission(res);
            if (res === 'granted') {
              setBrowserAlertsEnabled(true);
              try {
                window.localStorage.setItem(browserPrefStorageKey(user.uid), '1');
              } catch {
                // Ignore
              }
              setFcmSyncStatus('syncing');
              return syncFcmPushToken(user.uid, (fg) => {
                setActiveToast({
                  id: fg.tag || `fcm-${Date.now()}`,
                  category: 'announcement',
                  title: fg.title,
                  message: fg.body,
                  timestampMs: Date.now(),
                  link: fg.url || '/notifications',
                  isImportant: true,
                });
              }).then((syncRes) => setFcmSyncStatus(syncRes.status));
            }
            return undefined;
          })
          .catch(() => {});
      };
      window.addEventListener('pointerdown', handleFirstGesture, { once: true });
      return () => {
        window.removeEventListener('pointerdown', handleFirstGesture);
      };
    }
    return undefined;
  }, [user?.uid, isInIframe, isNativeApp]);

  // Silently retry native Android push registration on reconnect/foreground if an account's initial sync failed
  useEffect(() => {
    if (!authReady || !user || !isNativeApp) return;
    const handleRetry = () => {
      if (fcmSyncStatus === 'error' || fcmSyncStatus === 'idle') {
        setNativePushRetryTick((n) => n + 1);
      }
    };
    window.addEventListener('online', handleRetry);
    window.addEventListener('focus', handleRetry);
    return () => {
      window.removeEventListener('online', handleRetry);
      window.removeEventListener('focus', handleRetry);
    };
  }, [authReady, user?.uid, isNativeApp, fcmSyncStatus]);

  // Periodically refresh nowMs (every 60s) so room unlock & starting-soon alerts flip automatically
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Subscribe to core Firestore collections for signed-in user
  useEffect(() => {
    if (!authReady) return;
    if (!db || !isFirebaseConfigured || !user) {
      setRegistrations([]);
      setTournamentsById({});
      setPublishedRoomsById({});
      setRecentTournaments([]);
      setTopups([]);
      setWithdrawals([]);
      setMatchResults([]);
      setAllAudienceDocs([]);
      setPlayerAudienceDocs([]);
      setTournamentAudienceDocs([]);
      setLegacyAdminDocs([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    let settledCount = 0;
    const markSettled = () => {
      settledCount += 1;
      if (settledCount >= 2) setLoading(false);
    };

    let unsubscribers: Array<() => void> = [];
    let cancelled = false;

    const attachTimer = window.setTimeout(() => {
      if (cancelled || !db) return;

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
          if (!cancelled) {
            setTournamentsById((prev) => ({ ...prev, ...map }));
            markSettled();
          }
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

      // Realtime listeners on Firestore 'notifications' collection (audience: 'all' | 'player' + legacy)
      const unsubAudienceAll = onSnapshot(
        query(collection(db, 'notifications'), where('audience', '==', 'all'), limit(30)),
        (snap) => {
          setAllAudienceDocs(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationDoc, 'id'>) })),
          );
        },
        () => {},
      );

      const unsubAudiencePlayer = onSnapshot(
        query(collection(db, 'notifications'), where('targetUserId', '==', user.uid), limit(30)),
        (snap) => {
          setPlayerAudienceDocs(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationDoc, 'id'>) })),
          );
        },
        () => {},
      );

      const unsubLegacyAdmin = onSnapshot(
        query(
          collection(db, 'notifications'),
          where('userId', 'in', [user.uid, 'ALL']),
          limit(30),
        ),
        (snap) => {
          setLegacyAdminDocs(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationDoc, 'id'>) })),
          );
        },
        () => {},
      );

      unsubscribers = [
        unsubRegs,
        unsubTourneys,
        unsubTopups,
        unsubWithdrawals,
        unsubResults,
        unsubAudienceAll,
        unsubAudiencePlayer,
        unsubLegacyAdmin,
      ];
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(attachTimer);
      unsubscribers.forEach((fn) => fn());
    };
  }, [authReady, user?.uid]);

  // Joined tournament IDs for audience == 'tournament' notifications & live room publishing checks
  const joinedTournamentKey = useMemo(() => {
    const ids = Array.from(
      new Set(
        registrations
          .filter((r) => r.paymentStatus !== 'rejected')
          .map((r) => r.tournamentId),
      ),
    ).sort();
    return ids.slice(0, 10).join(',');
  }, [registrations]);

  // Subscribe to tournament-scoped admin notifications for tournaments this player joined
  useEffect(() => {
    if (!authReady || !db || !isFirebaseConfigured || !user || !joinedTournamentKey) {
      setTournamentAudienceDocs([]);
      return;
    }

    const joinedIds = joinedTournamentKey.split(',').filter(Boolean);
    if (joinedIds.length === 0) {
      setTournamentAudienceDocs([]);
      return;
    }

    const unsubTourneyNotifs = onSnapshot(
      query(
        collection(db, 'notifications'),
        where('audience', '==', 'tournament'),
        where('tournamentId', 'in', joinedIds),
        limit(30),
      ),
      (snap) => {
        setTournamentAudienceDocs(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationDoc, 'id'>) })),
        );
      },
      () => {},
    );

    return () => unsubTourneyNotifs();
  }, [authReady, user?.uid, joinedTournamentKey]);

  // Check tournament_rooms/{tournamentId} when a joined active match reaches revealAt so Room ID publish triggers outer alerts
  useEffect(() => {
    if (!authReady || !db || !isFirebaseConfigured || !user) return;

    const eligibleTourneyIds = registrations
      .filter((reg) => reg.paymentStatus === 'approved')
      .map((reg) => tournamentsById[reg.tournamentId])
      .filter((t): t is Tournament => {
        if (!t || t.status === 'completed' || t.status === 'cancelled') return false;
        const revealMs = t.revealAt?.toMillis?.() ?? 0;
        return t.status === 'live' || (revealMs > 0 && nowMs >= revealMs);
      })
      .map((t) => t.id)
      .slice(0, 5);

    if (eligibleTourneyIds.length === 0) return;

    let cancelled = false;
    void Promise.all(
      eligibleTourneyIds.map(async (tid) => {
        try {
          const snap = await getDoc(doc(db!, 'tournament_rooms', tid));
          if (!cancelled && snap.exists()) {
            const roomData = snap.data() as Omit<TournamentRoom, 'id'>;
            if (roomData.isPublished && roomData.roomId) {
              setPublishedRoomsById((prev) => {
                const existingRoom = prev[tid];
                if (
                  existingRoom &&
                  existingRoom.roomId === roomData.roomId &&
                  existingRoom.roomPassword === roomData.roomPassword
                ) {
                  return prev;
                }
                return {
                  ...prev,
                  [tid]: { id: snap.id, ...roomData },
                };
              });
            }
          }
        } catch {
          // Room not published yet or permission-gated until revealAt — silently retry on next tick
        }
      }),
    );

    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid, registrations, tournamentsById, nowMs]);

  const adminNotifications = useMemo(() => {
    const byId = new Map<string, NotificationDoc>();
    [...allAudienceDocs, ...playerAudienceDocs, ...tournamentAudienceDocs, ...legacyAdminDocs].forEach(
      (n) => {
        byId.set(n.id, n);
      },
    );
    return Array.from(byId.values());
  }, [allAudienceDocs, playerAudienceDocs, tournamentAudienceDocs, legacyAdminDocs]);

  const userCreatedAtMs = useMemo(() => {
    const profileMs = profile?.createdAt?.toMillis?.() ?? 0;
    const authParsed = user?.metadata?.creationTime ? Date.parse(user.metadata.creationTime) : 0;
    const authMs = Number.isFinite(authParsed) && authParsed > 0 ? authParsed : 0;
    if (profileMs > 0 && authMs > 0) return Math.min(profileMs, authMs);
    return profileMs || authMs || 0;
  }, [profile?.createdAt, user?.metadata?.creationTime]);

  const notifications = useMemo(() => {
    if (!user) return [];
    return buildPlayerNotifications({
      userId: user.uid,
      userCreatedAtMs,
      nowMs,
      registrations,
      tournamentsById,
      publishedRoomsById,
      recentTournaments,
      topups,
      withdrawals,
      matchResults,
      adminNotifications,
    });
  }, [
    user,
    userCreatedAtMs,
    nowMs,
    registrations,
    tournamentsById,
    publishedRoomsById,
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

  // Trigger live in-app toast & outer Android / Browser tray notifications for fresh unread alerts
  useEffect(() => {
    if (!user || loading) return;

    const dispatchToSystemTray = (items: AppNotification[]) => {
      if (items.length === 0) return;
      const canDispatchNative = isNativeApp && browserPermission !== 'denied';
      const canDispatchBrowser = !isNativeApp && browserAlertsEnabled && browserPermission === 'granted';
      if (!canDispatchNative && !canDispatchBrowser) return;

      const unsent = items.filter((item) => !shownTrayIdsRef.current.has(item.id)).slice(0, 3);
      if (unsent.length === 0) return;

      unsent.forEach((item) => {
        shownTrayIdsRef.current.add(item.id);
        if (canDispatchNative) {
          void showNativeAndroidNotification({
            title: item.title,
            body: item.message,
            link: item.link,
            id: item.id,
          });
        } else {
          void showOuterSystemNotification({
            title: item.title,
            body: item.message,
            url: item.link,
            tag: item.id,
          });
        }
      });
      saveShownTrayIds(user.uid, shownTrayIdsRef.current);
    };

    const currentIds = new Set(notifications.map((n) => n.id));
    if (Date.now() < hydratedAtRef.current) {
      knownIdsRef.current = currentIds;
      const now = Date.now();
      const recentUnread = notifications.filter(
        (n) =>
          !readIds.has(n.id) &&
          !shownTrayIdsRef.current.has(n.id) &&
          now - n.timestampMs <= 5 * 60 * 1000 &&
          now - n.timestampMs >= -30_000,
      );
      if (recentUnread.length > 0) {
        dispatchToSystemTray(recentUnread);
      }
      return;
    }

    const newlyArrivedList = notifications.filter(
      (n) => !knownIdsRef.current.has(n.id) && !readIds.has(n.id),
    );
    knownIdsRef.current = currentIds;

    if (newlyArrivedList.length > 0) {
      const topAlert = newlyArrivedList[0];
      setActiveToast(topAlert);
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setActiveToast(null);
      }, 6500);

      dispatchToSystemTray(newlyArrivedList);
    }
  }, [user, loading, notifications, readIds, browserAlertsEnabled, browserPermission, isNativeApp]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const dismissToast = useCallback(() => {
    setActiveToast(null);
  }, []);

  const clearPendingNavigation = useCallback(() => {
    setPendingNavigationPath(null);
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
    if (isNativeApp) {
      const nativeResult = await requestNativePushPermissionOnLaunch();
      const mapped: BrowserPermissionState =
        nativeResult === 'granted' ? 'granted' : nativeResult === 'denied' ? 'denied' : 'default';
      setBrowserPermission(mapped);
      const granted = mapped === 'granted';
      setBrowserAlertsEnabled(granted);
      if (user) {
        try {
          window.localStorage.setItem(browserPrefStorageKey(user.uid), granted ? '1' : '0');
        } catch {
          // Ignore
        }
      }
      if (granted) {
        setNativePushRetryTick((n) => n + 1);
        void showNativeAndroidNotification({
          title: 'Matrix Arena Notifications Enabled',
          body: 'Ab Room ID, Wallet updates aur Admin alerts seedhe phone notification tray me milenge.',
          link: '/notifications',
          id: 'matrix-arena-welcome',
        });
      }
      return mapped;
    }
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

      if (granted) {
        await registerAppServiceWorker();
        void showOuterSystemNotification({
          title: 'Matrix Arena Notifications Enabled',
          body: 'Ab Room ID, Wallet updates aur Admin alerts seedhe phone notification tray me milenge.',
          url: '/notifications',
          tag: 'matrix-arena-welcome',
        });

        if (user) {
          setFcmSyncStatus('syncing');
          const syncRes = await syncFcmPushToken(user.uid, (fg) => {
            setActiveToast({
              id: fg.tag || `fcm-${Date.now()}`,
              category: 'announcement',
              title: fg.title,
              message: fg.body,
              timestampMs: Date.now(),
              link: fg.url || '/notifications',
              isImportant: true,
            });
          });
          setFcmSyncStatus(syncRes.status);
        }
      }

      return res;
    } catch {
      const current = getBrowserPermission();
      setBrowserPermission(current);
      return current;
    }
  }, [user, isNativeApp, browserPermission]);

  const toggleBrowserAlerts = useCallback(
    (enabled: boolean) => {
      setBrowserAlertsEnabled(enabled);
      if (user) {
        try {
          window.localStorage.setItem(browserPrefStorageKey(user.uid), enabled ? '1' : '0');
        } catch {
          // Ignore
        }
        if (enabled) {
          if (isNativeApp) {
            setNativePushRetryTick((n) => n + 1);
          } else if (getBrowserPermission() === 'granted') {
            setFcmSyncStatus('syncing');
            void syncFcmPushToken(user.uid).then((res) => setFcmSyncStatus(res.status));
          }
        }
      }
    },
    [user, isNativeApp],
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
      isInIframe,
      isNativeApp,
      fcmSyncStatus,
      fcmErrorDetail,
      pendingNavigationPath,
      clearPendingNavigation,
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
      isInIframe,
      isNativeApp,
      fcmSyncStatus,
      fcmErrorDetail,
      pendingNavigationPath,
      clearPendingNavigation,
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
