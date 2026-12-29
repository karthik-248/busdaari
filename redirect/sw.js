// Removes the offline copy of the old address, so people reach the new one.
addEventListener("install", () => skipWaiting());
addEventListener("activate", e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith("busdaari-")) await caches.delete(k); await registration.unregister(); for (const c of await clients.matchAll()) c.navigate(c.url).catch(() => {}); })()));
