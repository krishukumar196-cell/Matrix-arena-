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

export function isNativeCapacitorApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

async function resolveOneSignalAppId(): Promise<string> {
  const envId = import.meta.env.VITE_ONESIGNAL_APP_ID?.trim();
  if (db) {
    try {
      const snap = await getDoc(doc(db, 'app_config', 'push_settings'));
      if (snap.exists()) {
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

function ensureOneSignalInitialized(appId: string): void {
  if (!appId || oneSignalInitializedAppId === appId) return;
  OneSignal.initialize(appId);
  oneSignalInitializedAppId = appId;
}

export async function requestNativePushPermissionOnLaunch(): Promise<'granted' | 'denied' | 'default'> {
  if (!isNativeCapacitorApp()) {
    return 'default';
  }

  try {
    const appId = await resolveOneSignalAppId();
    ensureOneSignalInitialized(appId);

    const alreadyGranted = await OneSignal.Notifications.getPermissionAsync();
    if (alreadyGranted) {
      OneSignal.User.pushSubscription.optIn();
      return 'granted';
    }

    const granted = await OneSignal.Notifications.requestPermission(true);
    if (granted) {
      OneSignal.User.pushSubscription.optIn();
      return 'granted';
    }
  } catch {
    // Fall through to Android 13+ direct permission bridge
  }

  const grantedViaNative = await requestNativeAndroidNotificationPermission();
  if (grantedViaNative) {
    try {
      OneSignal.User.pushSubscription.optIn();
    } catch {
      // Ignore if OneSignal not initialized yet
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
  let timeoutId: number | null = null;

  const clearWaitTimeout = () => {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
      timeoutId = null;
    }
  };

  let onSubChange: ((event: PushSubscriptionChangedState) => void) | null = null;
  let onWillDisplay: ((event: NotificationWillDisplayEvent) => void) | null = null;
  let onClick: ((event: NotificationClickEvent) => void) | null = null;

  const cleanup = () => {
    disposed = true;
    clearWaitTimeout();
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

  const syncSubscriptionToFirestore = async (subId: string | null | undefined, token: string | null | undefined) => {
    const effectiveToken = (token && token.trim()) || (subId && subId.trim()) || '';
    if (!effectiveToken || !db) return false;

    resolved = true;
    clearWaitTimeout();

    try {
      await setDoc(doc(db, 'push_tokens', uid), {
        userId: uid,
        token: effectiveToken.slice(0, 512),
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
    ensureOneSignalInitialized(appId);

    OneSignal.login(uid);
    OneSignal.User.addTag('role', 'player');
    OneSignal.User.addTag('userId', uid);
    OneSignal.User.pushSubscription.optIn();

    onSubChange = (event: PushSubscriptionChangedState) => {
      if (disposed) return;
      const cur = event?.current;
      if (cur?.id || cur?.token) {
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

    // Request permission if not granted yet
    const hasPerm = await OneSignal.Notifications.getPermissionAsync();
    if (!hasPerm) {
      await OneSignal.Notifications.requestPermission(true);
    }

    // Check current subscription right away (it may already exist before listener fires)
    const [existingId, existingToken] = await Promise.all([
      OneSignal.User.pushSubscription.getIdAsync().catch(() => null),
      OneSignal.User.pushSubscription.getTokenAsync().catch(() => null),
    ]);

    if (existingId || existingToken) {
      await syncSubscriptionToFirestore(existingId, existingToken);
    } else if (!disposed) {
      timeoutId = window.setTimeout(async () => {
        if (disposed || resolved) return;
        const [retryId, retryToken] = await Promise.all([
          OneSignal.User.pushSubscription.getIdAsync().catch(() => null),
          OneSignal.User.pushSubscription.getTokenAsync().catch(() => null),
        ]);
        if (retryId || retryToken) {
          await syncSubscriptionToFirestore(retryId, retryToken);
        } else if (!disposed) {
          handlers.onStatusChange?.(
            'error',
            'OneSignal token pending — verify google-services.json & FCM JSON in OneSignal',
          );
        }
      }, 12000);
    }
  } catch (err) {
    clearWaitTimeout();
    if (!disposed) {
      const msg = err instanceof Error ? err.message : 'OneSignal init failed';
      handlers.onStatusChange?.('error', msg);
    }
  }

  return cleanup;
}
