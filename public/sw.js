/* Comunl service worker — push notifications only (no offline caching yet). */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = { title: "Comunl", body: "Something's happening", url: "/" };
  try {
    payload = { ...payload, ...event.data.json() };
  } catch {
    // keep defaults on a malformed payload
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: payload.url },
      tag: payload.tag || undefined,
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if ("focus" in client) {
          // navigate() rejects (or resolves null) for clients this worker doesn't
          // control, so fall back to opening a fresh window.
          return client
            .focus()
            .then((focused) => (focused && "navigate" in focused ? focused.navigate(url) : null))
            .then((navigated) => navigated || self.clients.openWindow(url))
            .catch(() => self.clients.openWindow(url));
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
