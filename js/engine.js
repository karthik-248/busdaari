// Loads the data and answers questions. Runs inside the worker, or on the page if workers aren't available.
self.Engine = {
  async init(base, progress) {
    // Timetables are kept on the device. A new set replaces the old one only after all of it has arrived.
    const FILES = ["stops.json", "services-1.json", "services-2.json", "services-3.json", "services-4.json"]; let cache = null, old = null, got = 0;
    try { cache = await caches.open("busdaari-data"); const m = await cache.match(base + "meta.json"); old = m && await m.json(); } catch { cache = null; }
    const fresh = await fetch(base + "meta.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null).catch(() => null);
    const fromCache = async m => { const all = await Promise.all(FILES.map(async f => { const r = await cache.match(base + f + "?v=" + m.v); if (!r) throw Error("not saved"); return r.json(); })); progress(1); return [m, all]; };
    const get = async f => {
      const r = await fetch(base + f + "?v=" + fresh.v); if (!r.ok) throw Error(f + " " + r.status);
      if (!r.body) return r.json();
      const rd = r.body.getReader(), parts = []; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; progress(Math.min(1, got / fresh.bytes)); }
      const b = new Blob(parts, { type: "application/json" }); held.push([f, b]); return JSON.parse(await b.text());
    };
    const held = []; let meta, all;
    const download = async () => { const d = await Promise.all(FILES.map(get));
      if (cache && held.length === FILES.length) try { for (const [f, b] of held) await cache.put(base + f + "?v=" + fresh.v, new Response(b)); await cache.put(base + "meta.json", new Response(JSON.stringify(fresh))); for (const k of await cache.keys()) if (k.url.includes("?v=") && !k.url.endsWith("?v=" + fresh.v)) await cache.delete(k); } catch {}
      return [fresh, d]; };
    if (old && (!fresh || fresh.v === old.v)) { try { [meta, all] = await fromCache(old); } catch { if (!fresh) throw Error("offline"); [meta, all] = await download(); } }
    else if (fresh) { try { [meta, all] = await download(); } catch (e) { if (!old) throw e; [meta, all] = await fromCache(old); } }
    else throw Error("offline");
    const [stops, ...sv] = all;
    Planner.load(stops, sv.flat(), meta);
    return { stops, meta: { towns: meta.towns, counts: meta.counts, built: meta.built }, busy: stops.map((_, i) => Planner.busy(i)), lines: Planner.network() };
  },
  plan(o, d, t, wd, opt, arrive) {
    const r = arrive ? Planner.planArrive(o, d, t, wd, opt) : Planner.plan(o, d, t, wd, opt);
    r.options.forEach(x => x.legs.forEach(l => { if (l.pat) l.pat = true; })); return r;
  },
  board: (...a) => Planner.board(...a),
  routes(q, limit) {
    q = q.trim().toLowerCase(); const all = Planner.routes(); if (!q) return { total: all.length, list: all.slice(0, limit).map(pack) };
    const hit = new Set(); if (q.length > 2) for (let i = 0; i < Planner.N; i++) if (Planner.name(i).toLowerCase().includes(q)) hit.add(i);
    const out = []; for (const g of all) { const n = g.no.toLowerCase(), s = n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : hit.size && (hit.has(g.a) || hit.has(g.b)) ? 3 : hit.size && g.p.s.some(x => hit.has(x)) ? 4 : 9; if (s < 9) out.push([s, g]); }
    out.sort((a, b) => a[0] - b[0]); return { total: out.length, list: out.slice(0, limit).map(x => pack(x[1])) };
    function pack(g) { return { no: g.no, c: g.c, a: Planner.name(g.a), b: Planner.name(g.b), trips: g.trips, first: g.first, last: g.last, stops: Array.from(g.p.s, Planner.name), mins: Array.from(g.p.a), dep: Array.from(g.p.dep) }; }
  }
};
