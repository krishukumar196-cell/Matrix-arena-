export type DevicePlatform = 'ios' | 'android' | 'desktop';

export function detectDevicePlatform(userAgent: string, platform = '', maxTouchPoints = 0): DevicePlatform {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/android/.test(ua)) {
    return 'android';
  }
  return 'desktop';
}

export function validateApkUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null; // Empty means not yet published
  if (trimmed.length > 500) return 'APK URL must be 500 characters or fewer.';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return 'APK download URL must start with https:// for secure Android downloads.';
    }
    return null;
  } catch {
    return 'Enter a valid https:// download link for your signed Android APK.';
  }
}

export function shouldGateAndroidBrowserLogin(params: {
  platform: DevicePlatform;
  isStandalone: boolean;
  apkUrl: string;
  requireApkOnAndroid: boolean;
}): boolean {
  return (
    params.platform === 'android' &&
    !params.isStandalone &&
    params.requireApkOnAndroid &&
    params.apkUrl.trim().startsWith('https://')
  );
}
