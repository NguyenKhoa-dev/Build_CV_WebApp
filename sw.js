// Service worker: lưu sẵn các file của app để chạy offline.
// File của app: lấy bản mới qua mạng, mất mạng thì dùng bản đã lưu (không cần đổi số phiên bản mỗi lần sửa).
// Font Google: lấy từ bộ nhớ trước, chỉ tải khi chưa có.
const APP = "cv-app-v1", FONTS = "cv-fonts-v1";
const SHELL = ["./", "index.html", "style.css", "data.js", "render.js", "editor.js", "app.js", "home.js", "pwa.js", "manifest.webmanifest",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== APP && k !== FONTS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(caches.open(FONTS).then(async c => (await c.match(req)) || fetch(req).then(res => {
      if (res.ok || res.type === "opaque") c.put(req, res.clone());
      return res;
    })));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(APP).then(c => c.put(req, copy)); }
    return res;
  }).catch(async () => (await caches.match(req, { ignoreSearch: true }))
    || (req.mode === "navigate" ? caches.match("index.html") : Response.error())));
});
