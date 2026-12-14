import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectDevicePlatform,
  shouldGateAndroidBrowserLogin,
  validateApkUrl,
} from './distribution';

test('detectDevicePlatform distinguishes iOS, Android, and desktop user agents', () => {
  assert.equal(
    detectDevicePlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'),
    'ios',
  );
  assert.equal(
    detectDevicePlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36'),
    'android',
  );
  assert.equal(
    detectDevicePlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0'),
    'desktop',
  );
  assert.equal(detectDevicePlatform('Mozilla/5.0 (Macintosh)', 'MacIntel', 5), 'ios');
});

test('validateApkUrl allows empty or valid https links and rejects unsafe schemes', () => {
  assert.equal(validateApkUrl(''), null);
  assert.equal(validateApkUrl('https://github.com/org/repo/releases/download/v1.0/MatrixArena.apk'), null);
  assert.notEqual(validateApkUrl('http://insecure.example.com/app.apk'), null);
  assert.notEqual(validateApkUrl('javascript:alert(1)'), null);
  assert.notEqual(validateApkUrl('not-a-url'), null);
});

test('shouldGateAndroidBrowserLogin triggers only for Android browser when enabled with valid APK URL', () => {
  const apkUrl = 'https://cdn.example.com/MatrixArena-v1.0.apk';
  assert.equal(
    shouldGateAndroidBrowserLogin({
      platform: 'android',
      isStandalone: false,
      apkUrl,
      requireApkOnAndroid: true,
    }),
    true,
  );
  // Already inside installed APK / TWA standalone mode -> no gate
  assert.equal(
    shouldGateAndroidBrowserLogin({
      platform: 'android',
      isStandalone: true,
      apkUrl,
      requireApkOnAndroid: true,
    }),
    false,
  );
  // iPhone uses Add to Home Screen, never gated by Android APK
  assert.equal(
    shouldGateAndroidBrowserLogin({
      platform: 'ios',
      isStandalone: false,
      apkUrl,
      requireApkOnAndroid: true,
    }),
    false,
  );
  // Disabled or missing APK URL -> no gate
  assert.equal(
    shouldGateAndroidBrowserLogin({
      platform: 'android',
      isStandalone: false,
      apkUrl: '',
      requireApkOnAndroid: true,
    }),
    false,
  );
});
