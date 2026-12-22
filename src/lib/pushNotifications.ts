import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';
import { app, db } from './firebase';
import { fetchPushSettingsCached } from './firestoreCache';
import { sanitizeAdminNote } from './validation';

export interface OuterNotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export type FcmSyncStatus = 'idle' | 'syncing' | 'synced' | 'no-vapid' | 'unsupported' | 'error';

let appSwRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;
let foregroundUnsubscribe: (() => void) | null = null;

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function detectDevicePlatform(): string {
  if (typeof window === 'undefined') return 'web';
  const ua = window.navigator.userAgent.toLowerCase();
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  if (ua.includes('matrixarenaapk')) return 'android-apk';
  if (/android/.test(ua)) return isStandalone ? 'android-pwa' : 'android-web';
  if (/iphone|ipad|ipod/.test(ua)) return isStandalone ? 'ios-pwa' : 'ios-web';
  return isStandalone ? 'desktop-pwa' : 'desktop-web';
}

export async function registerAppServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  if (!appSwRegistrationPromise) {
    appSwRegistrationPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then(async (reg) => {
        try {
          await reg.update();
        } catch {
          // Non-fatal update check
        }
        return reg;
      })
      .catch(() => {
        appSwRegistrationPromise = null;
        return null;
      });
  }
  return appSwRegistrationPromise;
}

export async function showOuterSystemNotification(
  payload: OuterNotificationPayload,
): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    window.Notification.permission !== 'granted'
  ) {
    return false;
  }

  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/notif-badge.png',
    tag: payload.tag || `matrix-arena-${Date.now()}`,
    renotify: true,
    vibrate: [150, 80, 150],
    data: { url: payload.url || '/notifications' },
  };

  try {
    if ('serviceWorker' in navigator) {
      let reg = await registerAppServiceWorker();
      if (!reg) {
        reg = (await navigator.serviceWorker.getRegistration('/')) ?? null;
      }
      if (!reg) {
        reg = await navigator.serviceWorker.ready;
      }
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(payload.title, options);
        return true;
      }
    }
  } catch {
    // Fall through to window.Notification fallback
  }

  try {
    new window.Notification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      tag: options.tag,
    });
    return true;
  } catch {
    return false;
  }
}

export async function syncFcmPushToken(
  uid: string,
  onForegroundPush?: (payload: OuterNotificationPayload) => void,
): Promise<{ status: FcmSyncStatus; token?: string }> {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    window.Notification.permission !== 'granted'
  ) {
    return { status: 'unsupported' };
  }

  await registerAppServiceWorker();

  if (!app || !db) {
    return { status: 'unsupported' };
  }

  try {
    const pushSettings = await fetchPushSettingsCached();
    const vapidKey = typeof pushSettings?.vapidKey === 'string' ? pushSettings.vapidKey.trim() : '';

    if (!vapidKey || pushSettings?.enabled === false) {
      return { status: 'no-vapid' };
    }

    const supported = await isSupported().catch(() => false);
    if (!supported || !('serviceWorker' in navigator)) {
      return { status: 'unsupported' };
    }

    // Register Firebase Messaging SW under its dedicated scope so it never conflicts with root /sw.js
    const fcmSwReg = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/firebase-cloud-messaging-push-scope',
    });

    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: fcmSwReg,
    });

    if (!token) {
      return { status: 'error' };
    }

    await setDoc(doc(db, 'push_tokens', uid), {
      userId: uid,
      token,
      role: 'player',
      platform: 'web',
      updatedAt: serverTimestamp(),
    });

    if (foregroundUnsubscribe) {
      foregroundUnsubscribe();
      foregroundUnsubscribe = null;
    }

    foregroundUnsubscribe = onMessage(messaging, (fcmPayload) => {
      const rawTitle =
        fcmPayload.notification?.title ||
        fcmPayload.data?.title ||
        'Matrix Arena Alert';
      const rawBody =
        fcmPayload.notification?.body ||
        fcmPayload.data?.body ||
        'You have a new Matrix Arena update.';
      const title = sanitizeAdminNote(rawTitle) || 'Matrix Arena Alert';
      const body = sanitizeAdminNote(rawBody) || 'You have a new Matrix Arena update.';
      const url = fcmPayload.data?.url || fcmPayload.data?.link || '/notifications';
      const tag = fcmPayload.data?.tag || `matrix-fcm-fg-${Date.now()}`;

      void showOuterSystemNotification({ title, body, url, tag });
      onForegroundPush?.({ title, body, url, tag });
    });

    return { status: 'synced', token };
  } catch {
    return { status: 'error' };
  }
}
