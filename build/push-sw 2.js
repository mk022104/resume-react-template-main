self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (error) {
    data = { title: 'Portfolio notification', body: event.data?.text?.() || '' };
  }

  event.waitUntil(
    self.registration.showNotification(data.title || 'Portfolio notification', {
      body: data.body || '',
      tag: data.tag || 'portfolio-notification',
      icon: '/favicon.ico',
      data: { url: '/contact' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow(event.notification.data?.url || '/contact'));
});
