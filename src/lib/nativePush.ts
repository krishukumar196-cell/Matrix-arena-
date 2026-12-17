import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import {
  PushNotifications,
  type ActionPerformed,
  type PushNotificationSchema,
  type Token,
} from '@capacitor/push-notifications';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { requestNativeAndroidNotificationPermission } from './matrixVoice';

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

export function isNativeCapacitorApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function requestNativePushPermissionOnLaunch(): Promise<'granted' | 'denied' | 'default'> {
  if (!isNativeCapacitorApp()) {
    return 'default';
  }

  // Ensure default high-importance Android notification channel exists right away
  if (Capacitor.getPlatform() === 'android') {
    try {
      await PushNotifications.createChannel({
        id: 'default',
        name: 'Matrix Arena Alerts',
        description: 'Room IDs, tournament reminders, wallet updates, and admin announcements.',
        importance: 4,
        visibility: 1,
        vibration: true,
        lights: true,
      });
    } catch {
      // Non-fatal if channel already exists
    }
  }

  // First try Capacitor PushNotifications permission prompt
  try {
    let permStatus = await PushNotifications.checkPermissions();
    if (permStatus.receive === 'granted') {
      return 'granted';
    }
    permStatus = await PushNotifications.requestPermissions();
    if (permStatus.receive === 'granted') {
      return 'granted';
    }
  } catch {
    // Fall through to direct Android 13+ runtime permission bridge
  }

  // Backup direct Android 13+ POST_NOTIFICATIONS runtime request via MatrixVoice plugin
  const grantedViaNative = await requestNativeAndroidNotificationPermission();
  return grantedViaNative ? 'granted' : 'denied';
}

function resolveNotificationLink(data?: Record<string, unknown>): string {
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

  // Never invoke FirebaseMessaging.getInstance() when the APK was built without a matching google-services.json
  if (import.meta.env.VITE_NATIVE_PUSH_ENABLED === 'false') {
    handlers.onStatusChange?.('error');
    return () => {};
  }

  const listenerHandles: PluginListenerHandle[] = [];
  let disposed = false;

  const cleanup = () => {
    disposed = true;
    listenerHandles.forEach((handle) => {
      void handle.remove().catch(() => {});
    });
    listenerHandles.length = 0;
  };

  try {
    // Ensure high-importance Android notification channel "default" exists for lock-screen sound + vibration
    // Use importance: 4 (IMPORTANCE_HIGH) and omit custom sound string so Android uses the system default ringtone
    if (Capacitor.getPlatform() === 'android') {
      try {
        await PushNotifications.createChannel({
          id: 'default',
          name: 'Matrix Arena Alerts',
          description: 'Room IDs, tournament reminders, wallet updates, and admin announcements.',
          importance: 4,
          visibility: 1,
          vibration: true,
          lights: true,
        });
      } catch {
        // Non-fatal if channel already exists or unsupported on older Android versions
      }
    }

    let permStatus = await PushNotifications.checkPermissions();
    let granted = permStatus.receive === 'granted';
    if (!granted && (permStatus.receive === 'prompt' || permStatus.receive === 'prompt-with-rationale')) {
      permStatus = await PushNotifications.requestPermissions();
      granted = permStatus.receive === 'granted';
    }
    if (!granted) {
      granted = await requestNativeAndroidNotificationPermission();
    }

    if (disposed) return cleanup;

    handlers.onStatusChange?.(granted ? 'syncing' : 'denied');

    const regHandle = await PushNotifications.addListener('registration', async (token: Token) => {
      if (!db || !token?.value) return;
      try {
        await setDoc(doc(db, 'push_tokens', uid), {
          userId: uid,
          token: token.value,
          role: 'player',
          platform: 'android-apk',
          updatedAt: serverTimestamp(),
        });
        if (!disposed) {
          handlers.onStatusChange?.('synced', 'Device token saved');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed saving push_tokens';
        if (!disposed) {
          handlers.onStatusChange?.('error', msg);
        }
      }
    });
    listenerHandles.push(regHandle);

    const errHandle = await PushNotifications.addListener('registrationError', (err) => {
      if (!disposed) {
        const msg = typeof err?.error === 'string' && err.error ? err.error : 'FCM registration error';
        handlers.onStatusChange?.('error', msg);
      }
    });
    listenerHandles.push(errHandle);

    const recvHandle = await PushNotifications.addListener(
      'pushNotificationReceived',
      (notification: PushNotificationSchema) => {
        if (disposed) return;
        const data = (notification.data || {}) as Record<string, unknown>;
        const title =
          notification.title ||
          (typeof data.title === 'string' ? data.title : '') ||
          'Matrix Arena Alert';
        const body =
          notification.body ||
          (typeof data.body === 'string' ? data.body : '') ||
          'Tap to view your latest update.';
        const link = resolveNotificationLink(data);

        handlers.onReceived({
          id: notification.id || `native-push-${Date.now()}`,
          title,
          body,
          link,
        });
      },
    );
    listenerHandles.push(recvHandle);

    const actionHandle = await PushNotifications.addListener(
      'pushNotificationActionPerformed',
      (action: ActionPerformed) => {
        if (disposed) return;
        const data = (action.notification?.data || {}) as Record<string, unknown>;
        const link = resolveNotificationLink(data);
        handlers.onActionPerformed(link);
      },
    );
    listenerHandles.push(actionHandle);

    await PushNotifications.register();
  } catch (err) {
    if (!disposed) {
      const msg = err instanceof Error ? err.message : 'Native push init failed';
      handlers.onStatusChange?.('error', msg);
    }
  }

  return cleanup;
}
