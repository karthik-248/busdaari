// Loads timetables and answers questions. Runs inside the worker, or on the page if workers aren't available.
// data/p/<state>.json holds one state's buses and metros, data/p/rail.json every train. Only what a trip needs is loaded.
self.Engine = {
  packs: new Map(), order: [], meta: null, base: "", cache: null, progress: () => {},
  async init(base, progress) {
    this.base = base; this.progress = progress; try { this.cache = await caches.open("busdaari-data-2"); caches.delete("busdaari-data"); } catch { this.cache = null; }
    let m = await fetch(base + "meta.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null).catch(() => null);
    if (m) { if (this.cache) try { await this.cache.put(base + "meta.json", new Response(JSON.stringify(m))); } catch {} } else { const r = this.cache && await this.cache.match(base + "meta.json"); if (!r) throw Error("offline"); m = await r.json(); }
    this.meta = m; const t = await this.file("towns.json", m.tv); return { towns: t.towns, pops: t.pops, packs: m.packs, cover: m.cover, counts: m.counts, built: m.built, v: m.v };
  },
  // One file, from this device if it's the current version. Older copies are kept until the new one has arrived, and are used offline.
  async file(f, v, tick) {
    const url = this.base + f, now = url + "?v=" + v, c = this.cache; let r = c && await c.match(now).catch(() => null); if (r) { const j = await r.json(); tick && tick(null); return j; }
    try {
      r = await fetch(now); if (!r.ok) throw Error(f + " " + r.status); const parts = [];
      if (r.body && tick) { const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); tick(value.length); } } else parts.push(await r.arrayBuffer());
      const b = new Blob(parts, { type: "application/json" }), j = JSON.parse(await b.text());
      if (c) try { for (const k of await c.keys(url, { ignoreSearch: true })) await c.delete(k); await c.put(now, new Response(b)); } catch {}
      return j;
    } catch (e) { r = c && await c.match(url, { ignoreSearch: true }).catch(() => null); if (r) return r.json(); throw e; }
  },
  async ensure(ids) { // ids: the packs to have loaded, in order
    if (ids.join() === this.order.join()) return null;
    const miss = ids.filter(i => !this.packs.has(i)), size = miss.reduce((s, i) => s + this.meta.packs[i][2], 0); let got = 0;
    await Promise.all(miss.map(async i => { let mine = 0; const d = await this.file(`p/${i}.json`, this.meta.packs[i][1], n => { const add = n === null ? this.meta.packs[i][2] : n; mine += add; got += add; this.progress(Math.min(1, got / size)); }); d.id = i; this.packs.set(i, d); }));
    this.progress(1); Planner.load(ids.map(i => this.packs.get(i)), this.meta); this.order = ids;
    for (const k of this.packs.keys()) if (this.packs.size > 8 && !ids.includes(k)) this.packs.delete(k);
    const stops = []; ids.forEach((i, n) => { for (const s of this.packs.get(i).s) stops.push(s); }); return { stops, lines: Planner.network() };
  },
  plan(o, d, t, wd, opt, arrive) {
    const r = arrive ? Planner.planArrive(o, d, t, wd, opt) : Planner.plan(o, d, t, wd, opt);
    r.options.forEach(x => x.legs.forEach(l => { if (l.pat) l.pat = true; })); return r;
  },
  board: (...a) => Planner.board(...a),
  routes(q, limit, pack) {
    q = q.trim().toLowerCase(); const pk = this.order.indexOf(pack), all = Planner.routes().filter(g => g.p.pk === pk); if (!q) return { total: all.length, list: all.slice(0, limit).map(pack1) };
    const hit = new Set(); if (q.length > 2) for (let i = 0; i < Planner.N; i++) if (Planner.name(i).toLowerCase().includes(q)) hit.add(i);
    const out = []; for (const g of all) { const n = g.no.toLowerCase(), s = n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : hit.size && (hit.has(g.a) || hit.has(g.b)) ? 3 : hit.size && g.p.s.some(x => hit.has(x)) ? 4 : 9; if (s < 9) out.push([s, g]); }
    out.sort((a, b) => a[0] - b[0]); return { total: out.length, list: out.slice(0, limit).map(x => pack1(x[1])) };
    function pack1(g) { return { no: g.no, c: g.c, a: Planner.name(g.a), b: Planner.name(g.b), trips: g.trips, first: g.first, last: g.last, stops: Array.from(g.p.s, Planner.name), mins: Array.from(g.p.a), dep: Array.from(g.p.dep) }; }
  }
};
