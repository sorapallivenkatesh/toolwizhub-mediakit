// sw.js — MediaKit service worker. Precaches the app shell + JS modules + the
// small audio encoder so image/audio tools work offline. The FFmpeg core
// (~24 MB, local) is NOT precached — it is fetched on first video use, then
// runtime-cached by the fetch handler below.
const CACHE = "mediakit-v3";
const CORE = [
  "./", "index.html", "css/styles.css",
  "js/main.js", "js/util.js", "js/audio.js", "js/video.js",
  "js/img-core.js", "js/image.js", "js/img-transform.js", "js/img-format.js",
  "js/img-adjust.js", "js/img-compose.js", "js/img-generate.js",
  "js/ffcore.js", "js/ops.js", "js/pipeline.js",
  "lib/lame.min.js", "lib/ffmpeg.min.js",
  "manifest.webmanifest",
  "assets/logo-icon.webp", "assets/logo-full.webp", "assets/logo-horizontal.webp", "assets/favicon.webp",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return; // never touch CDN (ffmpeg core) or fonts
  if (request.mode === "navigate") { e.respondWith(fetch(request).catch(() => caches.match("index.html"))); return; }
  e.respondWith(caches.match(request).then((cached) => {
    const network = fetch(request).then((res) => { if (res && res.status === 200) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(request, copy)); } return res; }).catch(() => cached);
    return cached || network;
  }));
});
