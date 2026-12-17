import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface NativeVoiceStateEvent {
  state: 'idle' | 'listening' | 'speaking' | 'rms' | 'partial' | 'processing';
  transcript?: string;
  level?: number;
}

export interface MatrixVoicePlugin {
  requestNotificationPermission(): Promise<{ granted: boolean }>;
  showLocalNotification(options: {
    title: string;
    body: string;
    link?: string;
    id?: string;
  }): Promise<{ shown: boolean }>;
  getFcmToken(): Promise<{ token: string }>;
  startVoiceRecognition(options: {
    lang: string;
    prompt?: string;
  }): Promise<{ transcript: string; cancelled?: boolean; errorCode?: number }>;
  stopVoiceRecognition(): Promise<void>;
  cancelVoiceRecognition(): Promise<void>;
  speak(options: { text: string; lang: string }): Promise<void>;
  stopSpeaking(): Promise<void>;
  addListener(
    eventName: 'voiceState',
    listenerFunc: (event: NativeVoiceStateEvent) => void,
  ): Promise<PluginListenerHandle>;
}

const MatrixVoice = registerPlugin<MatrixVoicePlugin>('MatrixVoice');

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function requestNativeAndroidNotificationPermission(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await MatrixVoice.requestNotificationPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function getNativeAndroidFcmToken(): Promise<string | null> {
  if (!isNativeAndroid()) return null;
  try {
    const res = await MatrixVoice.getFcmToken();
    const clean = typeof res?.token === 'string' ? res.token.trim() : '';
    return clean.length >= 10 ? clean : null;
  } catch {
    return null;
  }
}

export async function showNativeAndroidNotification(options: {
  title: string;
  body: string;
  link?: string;
  id?: string;
}): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await MatrixVoice.showLocalNotification({
      title: options.title,
      body: options.body,
      link: options.link ?? '/notifications',
      id: options.id ?? `matrix-${Date.now()}`,
    });
    return Boolean(res?.shown);
  } catch {
    return false;
  }
}

export async function startNativeAndroidVoiceRecognition(
  lang: 'hi' | 'en',
): Promise<{ transcript: string; cancelled?: boolean; errorCode?: number } | null> {
  if (!isNativeAndroid()) return null;
  const locale = lang === 'hi' ? 'hi-IN' : 'en-IN';
  const prompt =
    lang === 'hi'
      ? 'Matrix Assistant sun raha hai... boliye'
      : 'Matrix Assistant is listening... speak now';
  return MatrixVoice.startVoiceRecognition({ lang: locale, prompt });
}

export async function stopNativeAndroidVoiceRecognition(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await MatrixVoice.stopVoiceRecognition();
  } catch {
    // Ignore when plugin not present
  }
}

export async function cancelNativeAndroidVoiceRecognition(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await MatrixVoice.cancelVoiceRecognition();
  } catch {
    // Ignore when plugin not present
  }
}

export async function addNativeVoiceStateListener(
  onEvent: (event: NativeVoiceStateEvent) => void,
): Promise<() => void> {
  if (!isNativeAndroid()) return () => {};
  try {
    const handle = await MatrixVoice.addListener('voiceState', onEvent);
    return () => {
      void handle.remove().catch(() => {});
    };
  } catch {
    return () => {};
  }
}

export async function speakNativeAndroid(text: string, lang: 'hi' | 'en'): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    await MatrixVoice.speak({
      text,
      lang: lang === 'hi' ? 'hi-IN' : 'en-IN',
    });
    return true;
  } catch {
    return false;
  }
}

export async function stopNativeAndroidSpeaking(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await MatrixVoice.stopSpeaking();
  } catch {
    // Ignore when plugin not present
  }
}
