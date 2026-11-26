// Lovely Poison service worker v3: always fetch the NEWEST pages and scripts from the server first
// (so updates show up straight away on every device); the saved copy is only a fallback when offline.
const CACHE = "lp-shell-v3";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/uploads/")) return;
  const isPage = req.mode === "navigate";
  event.respondWith((async () => {
    try {
      const res = await fetch(req, { cache: "no-cache" });
      if (res.status === 200 && ((isPage && url.pathname === "/") || /\.(js|css|png|jpg|svg|webp|woff2?)$/.test(url.pathname))) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(isPage ? "/" : req, copy)).catch(() => {});
      }
      return res;
    } catch {
      const cached = await (await caches.open(CACHE)).match(isPage ? "/" : req);
      return cached || Response.error();
    }
  })());
});