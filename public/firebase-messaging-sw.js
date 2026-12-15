/* eslint-disable no-undef */
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js');

const firebaseConfig = {
  apiKey: 'AIzaSyCc-SJWzjOQTxRqG-vH8uXBRIsZmDyHs1Q',
  authDomain: 'nifty-summit-kxq1s.firebaseapp.com',
  projectId: 'nifty-summit-kxq1s',
  storageBucket: 'nifty-summit-kxq1s.firebasestorage.app',
  messagingSenderId: '56443809002',
  appId: '1:56443809002:web:7d23144fed13a9577cbb93',
};

if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const notif = payload.notification || {};
  const data = payload.data || {};

  const title = notif.title || data.title || 'Matrix Arena';
  const body = notif.body || data.body || 'Tap to view your latest update.';
  const targetUrl = data.url || data.link || '/notifications';
  const tag = data.tag || data.notificationId || `matrix-fcm-${Date.now()}`;

  return self.registration.showNotification(title, {
    body,
    icon: notif.icon || '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag,
    vibrate: [150, 80, 150],
    renotify: true,
    data: { url: targetUrl },
  });
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = (event.notification.data && event.notification.data.url) || '/notifications';
  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            if ('navigate' in client) {
              return client.navigate(targetUrl).then((navigated) => (navigated || client).focus());
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});
