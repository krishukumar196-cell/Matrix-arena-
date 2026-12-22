import { Capacitor } from '@capacitor/core';
import * as OneSignalModule from 'onesignal-cordova-plugin';
import type {
  NotificationClickEvent,
  NotificationWillDisplayEvent,
  PushSubscriptionChangedState,
} from 'onesignal-cordova-plugin';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { fetchPushSettingsCached } from './firestoreCache';
import { sanitizeAdminNote } from './validation';
import {
  getNativeAndroidFcmToken,
  requestNativeAndroidNotificationPermission,
} from './matrixVoice';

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

interface OneSignalPushSubscriptionLike {
  optIn?: () => void;
  getIdAsync?: () => Promise<string | null>;
  getTokenAsync?: () => Promise<string | null>;
  getOptedInAsync?: () => Promise<boolean>;
  addEventListener?: (
    event: 'change',
    listener: (event: PushSubscriptionChangedState) => void,
  ) => void;
  removeEventListener?: (
    event: 'change',
    listener: (event: PushSubscriptionChangedState) => void,
  ) => void;
}

interface OneSignalNotificationsLike {
  getPermissionAsync?: () => Promise<boolean>;
  requestPermission?: (fallbackToSettings?: boolean) => Promise<boolean>;
  addEventListener?: {
    (
      event: 'foregroundWillDisplay',
      listener: (event: NotificationWillDisplayEvent) => void,
    ): void;
    (event: 'click', listener: (event: NotificationClickEvent) => void): void;
  };
  removeEventListener?: {
    (
      event: 'foregroundWillDisplay',
      listener: (event: NotificationWillDisplayEvent) => void,
    ): void;
    (event: 'click', listener: (event: NotificationClickEvent) => void): void;
  };
}

interface OneSignalUserLike {
  addTag?: (key: string, value: string) => void;
  pushSubscription?: OneSignalPushSubscriptionLike;
}

interface OneSignalSdkLike {
  initialize: (appId: string) => void;
  login?: (externalId: string) => void;
  User?: OneSignalUserLike;
  Notifications?: OneSignalNotificationsLike;
}

interface CapacitorPushTokenEvent {
  value?: string;
}

interface CapacitorPushNotificationLike {
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
}

interface CapacitorPushActionLike {
  notification?: CapacitorPushNotificationLike;
}

interface CapacitorPushPluginLike {
  checkPermissions?: () => Promise<{ receive?: string }>;
  requestPermissions?: () => Promise<{ receive?: string }>;
  register?: () => Promise<void>;
  addListener?: (
    event: string,
    listener: (payload: unknown) => void,
  ) => Promise<{ remove?: () => Promise<void> | void }> | { remove?: () => Promise<void> | void };
}

interface NativeBridgeGlobals {
  cordova?: {
    exec?: (...args: unknown[]) => void;
  };
  plugins?: {
    OneSignal?: unknown;
  };
  OneSignal?: unknown;
  Capacitor?: {
    Plugins?: {
      PushNotifications?: CapacitorPushPluginLike;
    };
  };
}

export function isNativeCapacitorApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function getBridgeGlobals(): NativeBridgeGlobals | undefined {
  if (typeof window === 'undefined') return undefined;
  return window as unknown as NativeBridgeGlobals;
}

function hasCordovaExec(): boolean {
  return typeof getBridgeGlobals()?.cordova?.exec === 'function';
}

function resolveOneSignalSdk(): OneSignalSdkLike | null {
  const win = getBridgeGlobals();
  const mod = OneSignalModule as unknown as {
    default?: unknown;
    OneSignalPlugin?: new () => OneSignalSdkLike;
  };
  const nestedDefault =
    mod?.default && typeof mod.default === 'object'
      ? (mod.default as { default?: unknown; OneSignalPlugin?: new () => OneSignalSdkLike })
      : undefined;

  const candidates: unknown[] = [
    win?.plugins?.OneSignal,
    win?.OneSignal,
    nestedDefault?.default,
    mod?.default,
    mod,
  ];

  for (const candidate of candidates) {
    if (candidate && typeof (candidate as OneSignalSdkLike).initialize === 'function') {
      return candidate as OneSignalSdkLike;
    }
  }

  const PluginCtor = mod?.OneSignalPlugin ?? nestedDefault?.OneSignalPlugin;
  if (typeof PluginCtor === 'function') {
    try {
      const instance = new PluginCtor();
      if (instance && typeof instance.initialize === 'function') {
        return instance;
      }
    } catch {
      // Ignore fallback constructor error
    }
  }

  return null;
}

function getCapacitorPushNotificationsPlugin(): CapacitorPushPluginLike | null {
  const win = getBridgeGlobals();
  if (!win) return null;
  const capPlugins = (Capacitor as unknown as { Plugins?: { PushNotifications?: CapacitorPushPluginLike } })
    ?.Plugins;
  const plugin = win.Capacitor?.Plugins?.PushNotifications ?? capPlugins?.PushNotifications;
  if (plugin && typeof plugin.register === 'function') {
    return plugin;
  }
  return null;
}

async function waitForCordovaReady(timeoutMs = 4500): Promise<boolean> {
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
      const data = await withTimeout(fetchPushSettingsCached(), 3000, null);
      if (data && typeof data.oneSignalAppId === 'string' && data.oneSignalAppId.trim()) {
        return data.oneSignalAppId.trim();
      }
    } catch {
      // Ignore optional config lookup error
    }
  }
  return envId || DEFAULT_ONESIGNAL_APP_ID;
}

async function ensureOneSignalInitialized(
  appId: string,
): Promise<{ sdk: OneSignalSdkLike | null; ready: boolean }> {
  if (!appId) return { sdk: null, ready: false };
  const cordovaReady = await waitForCordovaReady(4500);
  const sdk = resolveOneSignalSdk();
  if (!cordovaReady || !sdk || typeof sdk.initialize !== 'function') {
    return { sdk: null, ready: false };
  }

  if (oneSignalInitializedAppId !== appId) {
    try {
      sdk.initialize(appId);
      oneSignalInitializedAppId = appId;
      // Give Capacitor's Cordova HandlerThread a short tick to finish OneSignalPush.init()
      await new Promise((resolve) => window.setTimeout(resolve, 250));
    } catch {
      return { sdk: null, ready: false };
    }
  }

  return { sdk, ready: true };
}

async function writePushTokenRecord(uid: string, token: string): Promise<boolean> {
  const cleanToken = token.trim().slice(0, 512);
  if (cleanToken.length < 10 || !db) return false;

  await setDoc(doc(db, 'push_tokens', uid), {
    userId: uid,
    token: cleanToken,
    role: 'player',
    platform: 'android-apk',
    updatedAt: serverTimestamp(),
  });
  return true;
}

export async function requestNativePushPermissionOnLaunch(): Promise<'granted' | 'denied' | 'default'> {
  if (!isNativeCapacitorApp()) {
    return 'default';
  }

  let initializedSdk: OneSignalSdkLike | null = null;
  try {
    const appId = await resolveOneSignalAppId();
    const { sdk, ready } = await ensureOneSignalInitialized(appId);
    if (ready && sdk) {
      initializedSdk = sdk;
      const alreadyGranted =
        typeof sdk.Notifications?.getPermissionAsync === 'function'
          ? await withTimeout(
              sdk.Notifications.getPermissionAsync().catch(() => false),
              3000,
              false,
            )
          : false;

      if (alreadyGranted) {
        if (typeof sdk.User?.pushSubscription?.optIn === 'function') {
          sdk.User.pushSubscription.optIn();
        }
        return 'granted';
      }

      if (typeof sdk.Notifications?.requestPermission === 'function') {
        const granted = await withTimeout(
          sdk.Notifications.requestPermission(true).catch(() => null),
          12000,
          null,
        );
        if (granted === true) {
          if (typeof sdk.User?.pushSubscription?.optIn === 'function') {
            sdk.User.pushSubscription.optIn();
          }
          return 'granted';
        }
        if (granted === false) {
          return 'denied';
        }
      }
    }
  } catch {
    // Fall through to Capacitor / Android 13+ direct permission bridge
  }

  const capPush = getCapacitorPushNotificationsPlugin();
  if (capPush && typeof capPush.requestPermissions === 'function') {
    try {
      const perm = await withTimeout(
        capPush.requestPermissions().catch(() => ({ receive: 'prompt' })),
        10000,
        { receive: 'prompt' },
      );
      if (perm?.receive === 'granted') {
        return 'granted';
      }
      if (perm?.receive === 'denied') {
        return 'denied';
      }
    } catch {
      // Fall through to MatrixVoice native prompt
    }
  }

  const grantedViaNative = await requestNativeAndroidNotificationPermission();
  if (grantedViaNative) {
    if (initializedSdk && typeof initializedSdk.User?.pushSubscription?.optIn === 'function') {
      try {
        initializedSdk.User.pushSubscription.optIn();
      } catch {
        // Ignore if OneSignal opt-in fails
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
  let activeSdk: OneSignalSdkLike | null = null;
  const timerIds: number[] = [];
  const capListenerHandles: Array<{ remove?: () => Promise<void> | void }> = [];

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
      if (
        onSubChange &&
        typeof activeSdk?.User?.pushSubscription?.removeEventListener === 'function'
      ) {
        activeSdk.User.pushSubscription.removeEventListener('change', onSubChange);
      }
      if (
        onWillDisplay &&
        typeof activeSdk?.Notifications?.removeEventListener === 'function'
      ) {
        activeSdk.Notifications.removeEventListener('foregroundWillDisplay', onWillDisplay);
      }
      if (onClick && typeof activeSdk?.Notifications?.removeEventListener === 'function') {
        activeSdk.Notifications.removeEventListener('click', onClick);
      }
      while (capListenerHandles.length > 0) {
        const handle = capListenerHandles.pop();
        void handle?.remove?.();
      }
    } catch {
      // Ignore cleanup errors
    }
  };

  handlers.onStatusChange?.('syncing', 'Connecting Android push...');

  const syncTokenToFirestore = async (
    token: string | null | undefined,
    successDetail = 'Active (OneSignal Registered)',
  ) => {
    const cleanToken = token?.trim() || '';
    if (cleanToken.length < 10 || !db) return false;

    resolved = true;
    clearTimers();

    try {
      await writePushTokenRecord(uid, cleanToken);
      if (!disposed) {
        handlers.onStatusChange?.('synced', successDetail);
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

  const tryNativeFcmOrCapacitorFallback = async (): Promise<boolean> => {
    // 1. Try native FirebaseMessaging.getToken() via MatrixVoice bridge
    const directFcmToken = await withTimeout(getNativeAndroidFcmToken(), 5000, null);
    if (directFcmToken) {
      return syncTokenToFirestore(directFcmToken, 'Active (FCM Registered)');
    }

    // 2. Try runtime @capacitor/push-notifications plugin if compiled into APK
    const capPush = getCapacitorPushNotificationsPlugin();
    if (!capPush) return false;

    try {
      if (typeof capPush.checkPermissions === 'function' && typeof capPush.requestPermissions === 'function') {
        const current = await withTimeout(
          capPush.checkPermissions().catch(() => ({ receive: 'prompt' })),
          3000,
          { receive: 'prompt' },
        );
        if (current?.receive !== 'granted') {
          const requested = await withTimeout(
            capPush.requestPermissions().catch(() => ({ receive: 'denied' })),
            10000,
            { receive: 'denied' },
          );
          if (requested?.receive === 'denied') {
            if (!disposed) {
              handlers.onStatusChange?.('denied', 'Allow notification permission in Android settings');
            }
            return true;
          }
        }
      }

      if (typeof capPush.addListener === 'function') {
        const regHandle = await Promise.resolve(
          capPush.addListener('registration', (payload) => {
            if (disposed) return;
            const tok = (payload as CapacitorPushTokenEvent | null)?.value;
            if (tok) {
              void syncTokenToFirestore(tok, 'Active (FCM Registered)');
            }
          }),
        );
        if (regHandle) capListenerHandles.push(regHandle);

        const fgHandle = await Promise.resolve(
          capPush.addListener('pushNotificationReceived', (payload) => {
            if (disposed) return;
            const notif = payload as CapacitorPushNotificationLike | null;
            const data = (notif?.data || {}) as Record<string, unknown>;
            handlers.onReceived({
              id: `fcm-${Date.now()}`,
              title: sanitizeAdminNote(notif?.title) || 'Matrix Arena Alert',
              body: sanitizeAdminNote(notif?.body) || 'Tap to view your latest update.',
              link: resolveNotificationLink(data),
            });
          }),
        );
        if (fgHandle) capListenerHandles.push(fgHandle);

        const actionHandle = await Promise.resolve(
          capPush.addListener('pushNotificationActionPerformed', (payload) => {
            if (disposed) return;
            const action = payload as CapacitorPushActionLike | null;
            const data = (action?.notification?.data || {}) as Record<string, unknown>;
            handlers.onActionPerformed(resolveNotificationLink(data));
          }),
        );
        if (actionHandle) capListenerHandles.push(actionHandle);
      }

      await capPush.register?.();
      return true;
    } catch {
      return false;
    }
  };

  try {
    const appId = await resolveOneSignalAppId();
    const { sdk, ready } = await ensureOneSignalInitialized(appId);

    if (!ready || !sdk || typeof sdk.initialize !== 'function') {
      const handledFallback = await tryNativeFcmOrCapacitorFallback();
      if (!handledFallback && !disposed && !resolved) {
        const permGranted = await requestNativeAndroidNotificationPermission();
        if (!permGranted) {
          handlers.onStatusChange?.('denied', 'Allow notification permission in Android settings');
        } else {
          handlers.onStatusChange?.(
            'error',
            'Native push plugin missing in APK — install latest APK build & tap Sync Push Token',
          );
        }
      }
      return cleanup;
    }

    activeSdk = sdk;

    if (typeof sdk.login === 'function') {
      sdk.login(uid);
    }
    if (typeof sdk.User?.addTag === 'function') {
      sdk.User.addTag('role', 'player');
      sdk.User.addTag('userId', uid);
    }
    if (typeof sdk.User?.pushSubscription?.optIn === 'function') {
      sdk.User.pushSubscription.optIn();
    }

    onSubChange = (event: PushSubscriptionChangedState) => {
      if (disposed) return;
      const cur = event?.current;
      if (cur?.token) {
        void syncTokenToFirestore(cur.token, 'Active (OneSignal Registered)');
      }
    };
    if (typeof sdk.User?.pushSubscription?.addEventListener === 'function') {
      sdk.User.pushSubscription.addEventListener('change', onSubChange);
    }

    onWillDisplay = (event: NotificationWillDisplayEvent) => {
      if (disposed) return;
      const notif = event?.getNotification?.();
      if (!notif) return;
      const data = (notif.additionalData || {}) as Record<string, unknown>;
      const link = resolveNotificationLink(data, notif.launchURL);

      handlers.onReceived({
        id: notif.notificationId || `onesignal-${Date.now()}`,
        title: sanitizeAdminNote(notif.title) || 'Matrix Arena Alert',
        body: sanitizeAdminNote(notif.body) || 'Tap to view your latest update.',
        link,
      });

      // Let Android display the heads-up notification tray banner as well
      if (typeof notif.display === 'function') {
        notif.display();
      }
    };
    if (typeof sdk.Notifications?.addEventListener === 'function') {
      sdk.Notifications.addEventListener('foregroundWillDisplay', onWillDisplay);
    }

    onClick = (event: NotificationClickEvent) => {
      if (disposed) return;
      const notif = event?.notification;
      const data = (notif?.additionalData || {}) as Record<string, unknown>;
      const link = resolveNotificationLink(data, event?.result?.url || notif?.launchURL);
      handlers.onActionPerformed(link);
    };
    if (typeof sdk.Notifications?.addEventListener === 'function') {
      sdk.Notifications.addEventListener('click', onClick);
    }

    const hasPerm =
      typeof sdk.Notifications?.getPermissionAsync === 'function'
        ? await withTimeout(sdk.Notifications.getPermissionAsync().catch(() => false), 3000, false)
        : false;
    if (!hasPerm && typeof sdk.Notifications?.requestPermission === 'function') {
      const granted = await withTimeout(
        sdk.Notifications.requestPermission(true).catch(() => null),
        12000,
        null,
      );
      if (granted === false && !disposed) {
        handlers.onStatusChange?.('denied', 'Allow notification permission in Android settings');
        return cleanup;
      }
      if (typeof sdk.User?.pushSubscription?.optIn === 'function') {
        sdk.User.pushSubscription.optIn();
      }
    }

    const inspectSubscription = async () => {
      const sub = sdk.User?.pushSubscription;
      const [id, token, optedIn] = await Promise.all([
        typeof sub?.getIdAsync === 'function'
          ? withTimeout(sub.getIdAsync().catch(() => null), 2500, null)
          : Promise.resolve(null),
        typeof sub?.getTokenAsync === 'function'
          ? withTimeout(sub.getTokenAsync().catch(() => null), 2500, null)
          : Promise.resolve(null),
        typeof sub?.getOptedInAsync === 'function'
          ? withTimeout(sub.getOptedInAsync().catch(() => false), 2500, false)
          : Promise.resolve(false),
      ]);
      return { id, token, optedIn };
    };

    const initial = await inspectSubscription();
    if (initial.token) {
      await syncTokenToFirestore(initial.token, 'Active (OneSignal Registered)');
      return cleanup;
    }

    // Check native FirebaseMessaging token immediately if OneSignal is still syncing
    const directFcm = await withTimeout(getNativeAndroidFcmToken(), 3000, null);
    if (directFcm) {
      await syncTokenToFirestore(directFcm, 'Active (OneSignal + FCM Registered)');
      return cleanup;
    }

    // Re-check periodically while Firebase/OneSignal complete initial registration
    const checkDelays = [2000, 5000, 10000, 18000];
    checkDelays.forEach((delay, idx) => {
      const timerId = window.setTimeout(async () => {
        if (disposed || resolved) return;
        if (typeof sdk.User?.pushSubscription?.optIn === 'function') {
          sdk.User.pushSubscription.optIn();
        }
        const state = await inspectSubscription();
        if (state.token) {
          await syncTokenToFirestore(state.token, 'Active (OneSignal Registered)');
          return;
        }
        const fallbackToken = await withTimeout(getNativeAndroidFcmToken(), 3000, null);
        if (fallbackToken) {
          await syncTokenToFirestore(fallbackToken, 'Active (OneSignal + FCM Registered)');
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
    const recovered = await tryNativeFcmOrCapacitorFallback();
    if (!recovered && !disposed) {
      const msg = err instanceof Error ? err.message : 'Android push init failed';
      handlers.onStatusChange?.('error', msg);
    }
  }

  return cleanup;
}
