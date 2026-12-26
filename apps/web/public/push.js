/* global self */
// Shows the notices the API sends with web push. Only registered when a member turns them on.
self.addEventListener('push', (e) => {
  const { title, body, url } = e.data.json();
  // one tag: a new notice replaces the last one instead of piling up
  e.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag: 'community',
      icon: '/icon.svg',
      data: url,
    }),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow(e.notification.data));
});
