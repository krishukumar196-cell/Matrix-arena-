import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../lib/firebase';
import { detectDevicePlatform, type DevicePlatform } from '../lib/distribution';
import { usePWAInstall } from './usePWAInstall';
import type { AndroidApkConfig } from '../types/models';

const DEFAULT_APK_CONFIG: AndroidApkConfig = {
  apkUrl: '',
  versionName: '1.0.0',
  fileSizeMb: '',
  releaseNotes: '',
  requireApkOnAndroid: true,
  updatedAt: null,
};

export function useAppDistribution() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [platform] = useState<DevicePlatform>(() => {
    if (typeof navigator === 'undefined') return 'desktop';
    return detectDevicePlatform(
      navigator.userAgent || '',
      navigator.platform || '',
      navigator.maxTouchPoints || 0,
    );
  });
  const [apkConfig, setApkConfig] = useState<AndroidApkConfig>(DEFAULT_APK_CONFIG);
  const [loading, setLoading] = useState(isFirebaseConfigured);

  useEffect(() => {
    if (!db || !isFirebaseConfigured) {
      setLoading(false);
      return;
    }

    const ref = doc(db, 'app_config', 'android_apk');
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setApkConfig({
            apkUrl: String(data.apkUrl ?? ''),
            versionName: String(data.versionName ?? '1.0.0'),
            fileSizeMb: String(data.fileSizeMb ?? ''),
            releaseNotes: String(data.releaseNotes ?? ''),
            requireApkOnAndroid: Boolean(data.requireApkOnAndroid),
            updatedAt: data.updatedAt ?? null,
          });
        } else {
          setApkConfig(DEFAULT_APK_CONFIG);
        }
        setLoading(false);
      },
      () => {
        setLoading(false);
      },
    );

    return unsub;
  }, []);

  const hasApkUrl = apkConfig.apkUrl.trim().startsWith('https://');

  return {
    platform,
    isIOS: isIOS || platform === 'ios',
    isAndroid: platform === 'android',
    isInstalled,
    isInstallable,
    installPWA: install,
    apkConfig,
    hasApkUrl,
    loading,
  };
}
