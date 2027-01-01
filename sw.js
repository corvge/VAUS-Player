// Rede primeiro: atualizações aparecem na hora; o cache só serve sem internet.
const CACHE = "vaus-v6";
const SHELL = ["./", "index.html", "offline.js", "entrar.js", "curtidas.js", "app.js", "perfil.js", "pasta.svg", "s.html", "deck.js", "vaus.css", "manifest.webmanifest", "termos.html", "privacidade.html", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];
const CDN = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll([...SHELL, CDN]))); });
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  // músicas, capas e dados do Supabase não passam pelo cache
  if (r.method !== "GET" || (u.origin !== location.origin && r.url !== CDN)) return;
  e.respondWith(fetch(r).then(res => {
    if (res.ok || res.type === "opaque") { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(r, copy))); }
    return res;
  }).catch(() => caches.match(r, { ignoreSearch: true }).then(hit => hit || Response.error())));
});
