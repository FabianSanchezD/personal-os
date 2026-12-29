// Keeps the app shell available offline and shows push notifications. Data lives in IndexedDB, not here.
const CACHE = "shell";
const SHELL = ["/", "/app.js", "/app.css", "/theme.js", "/geist.woff2", "/geist-mono.woff2", "/icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  const key = e.request.mode === "navigate" ? "/" : url.pathname;
  if (!SHELL.includes(key)) return;
  // Network first with a short leash: a new version shows up at once, a bad signal falls back to the cache.
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const fresh = fetch(key, { cache: "no-cache" }).then((r) => {
        if (r.ok) e.waitUntil(cache.put(key, r.clone()));
        return r;
      });
      fresh.catch(() => {});
      const saved = await cache.match(key);
      if (!saved) return fresh;
      const late = new Promise((done) => setTimeout(done, 1200, saved));
      return Promise.race([fresh, late]).then((r) => (r.ok ? r : saved), () => saved);
    })(),
  );
});

self.addEventListener("push", (e) => {
  let m = {};
  try {
    m = e.data.json();
  } catch {}
  e.waitUntil(
    self.registration.showNotification(m.title || "Personal OS", {
      body: m.body || "",
      tag: m.tag,
      icon: "/icon-192.png",
      data: { url: m.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "/", location.origin);
  if (url.origin !== location.origin) return;
  e.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (!open) return self.clients.openWindow(url.href);
      await open.focus();
      open.postMessage({ type: "go", path: url.pathname });
    })(),
  );
});
