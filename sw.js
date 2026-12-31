// Keeps the site itself available offline. Timetables are saved separately by js/engine.js.
const SHELL = "busdaari-shell-3", LIBS = "busdaari-libs-1", FILES = ["./", "index.html", "logo.svg", "manifest.webmanifest", "css/style.css", "js/app.js", "js/planner.js", "js/engine.js", "js/worker.js", "js/config.js", "js/i18n.js", "js/lang/hi.js", "js/lang/te.js", "js/lang/ta.js", "js/lang/kn.js", "js/lang/ml.js", "js/lang/mr.js", "js/lang/bn.js", "js/lang/gu.js", "js/account.js", "icons/icon-192.png",
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js", "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css"];
addEventListener("install", e => { skipWaiting(); e.waitUntil((async () => { const s = await caches.open(SHELL), l = await caches.open(LIBS); await Promise.all(FILES.map(f => f.startsWith("http") ? l.add(f).catch(() => {}) : s.add(new Request(f, { cache: "reload" })))); })()); });
addEventListener("activate", e => e.waitUntil((async () => { for (const k of await caches.keys()) if (/^busdaari-(shell|libs)-/.test(k) && k !== SHELL && k !== LIBS) await caches.delete(k); await clients.claim(); })()));
addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url); if (r.method !== "GET") return;
  if (u.origin === location.origin) { if (u.pathname.includes("/data/find/")) { e.respondWith((async () => { const c = await caches.open("busdaari-find"), m = await c.match(r); if (m) return m; const n = await fetch(r); if (n.ok) { for (const k of await c.keys(r, { ignoreSearch: true })) await c.delete(k); c.put(r, n.clone()); } return n; })()); return; }
    if (u.pathname.includes("/data/")) return;
    e.respondWith((async () => { const c = await caches.open(SHELL); try { const n = await fetch(r); if (n.ok) c.put(r, n.clone()); return n; } catch (err) { const m = await c.match(r, { ignoreSearch: true }) || (r.mode === "navigate" && await c.match("index.html")); if (m) return m; throw err; } })()); return; }
  if (/^(cdnjs\.cloudflare\.com|fonts\.(googleapis|gstatic)\.com)$/.test(u.host) || u.host === "www.gstatic.com" && u.pathname.startsWith("/firebasejs/"))
    e.respondWith((async () => { const c = await caches.open(LIBS), m = await c.match(r); if (m) return m; const n = await fetch(r); if (n.ok || n.type === "opaque") c.put(r, n.clone()); return n; })());
});
