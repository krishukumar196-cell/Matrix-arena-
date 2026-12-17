import { Capacitor } from '@capacitor/core';
import OneSignal, {
  type NotificationClickEvent,
  type NotificationWillDisplayEvent,
  type PushSubscriptionChangedState,
} from 'onesignal-cordova-plugin';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { requestNativeAndroidNotificationPermission } from './matrixVoice';

export const DEFAULT_ONESIGNAL_APP_ID = '15f9540c-33b6-4929-9cf9-867219974190';

export interface NativePushAlert {
  id: string;
  title: string;
  body: string;
  link: string;
}

export interface NativePushHandlers {
  onReceived: (alert: NativePushAlert) => void;
  onActionPerformed: (targetPath: string) => void;
  onStatusChange?: (status: 'syncing' | 'synced' | 'denied' | 'error', detail?: string) => void;
}

let oneSignalInitializedAppId: string | null = null;

interface CordovaWindow extends Window {
  cordova?: {
    exec?: (...args: unknown[]) => void;
  };
}

export function isNativeCapacitorApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function hasCordovaExec(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as CordovaWindow).cordova?.exec === 'function';
}

async function waitForCordovaReady(timeoutMs = 5000): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (hasCordovaExec()) return true;

  return new Promise<boolean>((resolve) => {
    let settled = false;
    let pollId: number | null = null;
    let timerId: number | null = null;

    const finish = (ready: boolean) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('deviceready', onDeviceReady);
      if (pollId !== null) window.clearInterval(pollId);
      if (timerId !== null) window.clearTimeout(timerId);
      resolve(ready);
    };

    const onDeviceReady = () => finish(hasCordovaExec());
    document.addEventListener('deviceready', onDeviceReady, { once: true });

    pollId = window.setInterval(() => {
      if (hasCordovaExec()) {
        finish(true);
      }
    }, 100);

    timerId = window.setTimeout(() => {
      finish(hasCordovaExec());
    }, timeoutMs);
  });
}

async function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timerId: number | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timerId = window.setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timerId !== null) {
      window.clearTimeout(timerId);
    }
  }
}

async function resolveOneSignalAppId(): Promise<string> {
  const envId = import.meta.env.VITE_ONESIGNAL_APP_ID?.trim();
  if (db) {
    try {
      const snap = await withTimeout(getDoc(doc(db, 'app_config', 'push_settings')), 3000, null);
      if (snap && snap.exists()) {
        const data = snap.data() as Record<string, unknown>;
        if (typeof data.oneSignalAppId === 'string' && data.oneSignalAppId.trim()) {
          return data.oneSignalAppId.trim();
        }
      }
    } catch {
      // Ignore optional config lookup error
    }
  }
  return envId || DEFAULT_ONESIGNAL_APP_ID;
}

async function ensureOneSignalInitialized(appId: string): Promise<boolean> {
  if (!appId) return false;
  const cordovaReady = await waitForCordovaReady(5000);
  if (!cordovaReady) return false;

  if (oneSignalInitializedAppId === appId) return true;

  OneSignal.initialize(appId);
  oneSignalInitializedAppId = appId;
  // Give Capacitor's Cordova HandlerThread a short tick to finish OneSignalPush.init()
  await new Promise((resolve) => window.setTimeout(resolve, 250));
  return true;
}

export async function requestNativePushPermissionOnLaunch(): Promise<'granted' | 'denied' | 'default'> {
  if (!isNativeCapacitorApp()) {
    return 'default';
  }

  let oneSignalReady = false;
  try {
    const appId = await resolveOneSignalAppId();
    oneSignalReady = await ensureOneSignalInitialized(appId);

    if (oneSignalReady) {
      const alreadyGranted = await withTimeout(
        OneSignal.Notifications.getPermissionAsync().catch(() => false),
        3000,
        false,
      );
      if (alreadyGranted) {
        OneSignal.User.pushSubscription.optIn();
        return 'granted';
      }

      const granted = await withTimeout(
        OneSignal.Notifications.requestPermission(true).catch(() => null),
        12000,
        null,
      );
      if (granted === true) {
        OneSignal.User.pushSubscription.optIn();
        return 'granted';
      }
      if (granted === false) {
        return 'denied';
      }
    }
  } catch {
    // Fall through to Android 13+ direct permission bridge
  }

  const grantedViaNative = await requestNativeAndroidNotificationPermission();
  if (grantedViaNative) {
    if (oneSignalReady) {
      try {
        OneSignal.User.pushSubscription.optIn();
      } catch {
        // Ignore if OneSignal not initialized yet
      }
    }
    return 'granted';
  }
  return 'denied';
}

function resolveNotificationLink(data?: Record<string, unknown>, launchUrl?: string): string {
  if (launchUrl && launchUrl.startsWith('/')) return launchUrl;
  if (!data) return '/notifications';

  const rawLink =
    (typeof data.url === 'string' && data.url) ||
    (typeof data.link === 'string' && data.link) ||
    '';
  if (rawLink.startsWith('/')) return rawLink;

  const category = typeof data.category === 'string' ? data.category.toLowerCase() : '';
  const type = typeof data.type === 'string' ? data.type.toLowerCase() : '';
  if (category === 'wallet' || type.includes('wallet') || type.includes('withdraw') || type.includes('topup')) {
    return '/wallet';
  }
  if (category === 'prize' || type.includes('payout')) {
    return '/payouts';
  }
  if (category === 'room' || type.includes('room')) {
    return '/matches';
  }
  if (typeof data.tournamentId === 'string' && data.tournamentId.trim()) {
    return `/tournaments/${data.tournamentId.trim()}`;
  }
  return '/notifications';
}

export async function initNativeAndroidPush(
  uid: string,
  handlers: NativePushHandlers,
): Promise<() => void> {
  if (!isNativeCapacitorApp()) {
    return () => {};
  }

  if (import.meta.env.VITE_NATIVE_PUSH_ENABLED === 'false') {
    handlers.onStatusChange?.('error', 'google-services.json missing in APK build');
    return () => {};
  }

  let disposed = false;
  let resolved = false;
  const timerIds: number[] = [];

  const clearTimers = () => {
    while (timerIds.length > 0) {
      const id = timerIds.pop();
      if (id !== undefined) {
        window.clearTimeout(id);
      }
    }
  };

  let onSubChange: ((event: PushSubscriptionChangedState) => void) | null = null;
  let onWillDisplay: ((event: NotificationWillDisplayEvent) => void) | null = null;
  let onClick: ((event: NotificationClickEvent) => void) | null = null;

  const cleanup = () => {
    disposed = true;
    clearTimers();
    try {
      if (onSubChange) {
        OneSignal.User.pushSubscription.removeEventListener('change', onSubChange);
      }
      if (onWillDisplay) {
        OneSignal.Notifications.removeEventListener('foregroundWillDisplay', onWillDisplay);
      }
      if (onClick) {
        OneSignal.Notifications.removeEventListener('click', onClick);
      }
    } catch {
      // Ignore cleanup errors
    }
  };

  handlers.onStatusChange?.('syncing', 'Connecting OneSignal push...');

  const syncSubscriptionToFirestore = async (
    subId: string | null | undefined,
    token: string | null | undefined,
  ) => {
    const cleanToken = token?.trim() || '';
    const cleanSubId = subId?.trim() || '';
    // Require actual FCM token (not just an unsubscribed OneSignal ID) so background push is genuinely deliverable
    if (!cleanToken || !db) return false;

    resolved = true;
    clearTimers();

    try {
      await setDoc(doc(db, 'push_tokens', uid), {
        userId: uid,
        token: cleanToken.slice(0, 512),
        oneSignalSubscriptionId: cleanSubId.slice(0, 256) || null,
        role: 'player',
        platform: 'android-apk',
        updatedAt: serverTimestamp(),
      });
      if (!disposed) {
        handlers.onStatusChange?.('synced', 'Active (OneSignal Registered)');
      }
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed saving device subscription';
      if (!disposed) {
        handlers.onStatusChange?.('error', msg);
      }
      return false;
    }
  };

  try {
    const appId = await resolveOneSignalAppId();
    const ready = await ensureOneSignalInitialized(appId);
    if (!ready) {
      if (!disposed) {
        handlers.onStatusChange?.('error', 'Cordova push bridge not ready — tap Sync Push Token');
      }
      return cleanup;
    }

    OneSignal.login(uid);
    OneSignal.User.addTag('role', 'player');
    OneSignal.User.addTag('userId', uid);
    OneSignal.User.pushSubscription.optIn();

    onSubChange = (event: PushSubscriptionChangedState) => {
      if (disposed) return;
      const cur = event?.current;
      if (cur?.token) {
        void syncSubscriptionToFirestore(cur.id, cur.token);
      }
    };
    OneSignal.User.pushSubscription.addEventListener('change', onSubChange);

    onWillDisplay = (event: NotificationWillDisplayEvent) => {
      if (disposed) return;
      const notif = event.getNotification();
      const data = (notif.additionalData || {}) as Record<string, unknown>;
      const link = resolveNotificationLink(data, notif.launchURL);

      handlers.onReceived({
        id: notif.notificationId || `onesignal-${Date.now()}`,
        title: notif.title || 'Matrix Arena Alert',
        body: notif.body || 'Tap to view your latest update.',
        link,
      });

      // Let Android display the heads-up notification tray banner as well
      notif.display();
    };
    OneSignal.Notifications.addEventListener('foregroundWillDisplay', onWillDisplay);

    onClick = (event: NotificationClickEvent) => {
      if (disposed) return;
      const notif = event.notification;
      const data = (notif?.additionalData || {}) as Record<string, unknown>;
      const link = resolveNotificationLink(data, event.result?.url || notif?.launchURL);
      handlers.onActionPerformed(link);
    };
    OneSignal.Notifications.addEventListener('click', onClick);

    const hasPerm = await withTimeout(
      OneSignal.Notifications.getPermissionAsync().catch(() => false),
      3000,
      false,
    );
    if (!hasPerm) {
      const granted = await withTimeout(
        OneSignal.Notifications.requestPermission(true).catch(() => null),
        12000,
        null,
      );
      if (granted === false && !disposed) {
        handlers.onStatusChange?.('denied', 'Allow notification permission in Android settings');
        return cleanup;
      }
      OneSignal.User.pushSubscription.optIn();
    }

    const inspectSubscription = async () => {
      const [id, token, optedIn] = await Promise.all([
        withTimeout(OneSignal.User.pushSubscription.getIdAsync().catch(() => null), 2500, null),
        withTimeout(OneSignal.User.pushSubscription.getTokenAsync().catch(() => null), 2500, null),
        withTimeout(OneSignal.User.pushSubscription.getOptedInAsync().catch(() => false), 2500, false),
      ]);
      return { id, token, optedIn };
    };

    const initial = await inspectSubscription();
    if (initial.token) {
      await syncSubscriptionToFirestore(initial.id, initial.token);
      return cleanup;
    }

    // Re-check periodically while Firebase/OneSignal complete initial registration
    const checkDelays = [2000, 5000, 10000, 18000];
    checkDelays.forEach((delay, idx) => {
      const timerId = window.setTimeout(async () => {
        if (disposed || resolved) return;
        OneSignal.User.pushSubscription.optIn();
        const state = await inspectSubscription();
        if (state.token) {
          await syncSubscriptionToFirestore(state.id, state.token);
          return;
        }
        if (idx === checkDelays.length - 1 && !disposed && !resolved) {
          const reason = state.id
            ? 'FCM token missing — enable Firebase Cloud Messaging API (V1) in matrix-arena-push'
            : 'OneSignal subscription pending — check internet & tap Sync Push Token';
          handlers.onStatusChange?.('error', reason);
        }
      }, delay);
      timerIds.push(timerId);
    });
  } catch (err) {
    clearTimers();
    if (!disposed) {
      const msg = err instanceof Error ? err.message : 'OneSignal init failed';
      handlers.onStatusChange?.('error', msg);
    }
  }

  return cleanup;
}
