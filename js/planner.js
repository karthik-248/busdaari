// Busdaari trip planner. Finds connections over every bus, train and metro trip in data/, with no network calls.
// The search is RAPTOR: round k finds the earliest arrival at every stop using k vehicles.
(function (root) {
  let T, ROUTES, N, name, lat, lon, kind, pats, spStart, spPat, spIdx, nearStart, nearStop, nearKm, meta, grid, packs = [];
  const RAD = Math.PI / 180, CELL = 100, INF = 1e9;
  const crow = (a, b) => 6371 * Math.hypot((b[1] - a[1]) * RAD * Math.cos((a[0] + b[0]) / 2 * RAD), (b[0] - a[0]) * RAD);
  const pos = s => [lat[s], lon[s]];

  // The Krishna at Vijayawada can only be crossed at two bridges.
  const RIVER = [[80.40, 16.60], [80.45, 16.60], [80.52, 16.572], [80.57, 16.53], [80.605, 16.5065], [80.626, 16.4935], [80.66, 16.47], [80.70, 16.415], [80.76, 16.36]];
  const BRIDGES = [[16.5065, 80.6050], [16.4935, 80.6262]];
  const local = p => p[0] > 16.3 && p[0] < 16.65 && p[1] > 80.4 && p[1] < 80.76;
  function north(p) { let i = 1; while (i < RIVER.length - 1 && p[1] > RIVER[i][0]) i++; const [x0, y0] = RIVER[i - 1], [x1, y1] = RIVER[i]; return p[0] > y0 + (y1 - y0) * (p[1] - x0) / (x1 - x0); }
  const road = (a, b, k = 1.3) => k * (local(a) && local(b) && north(a) !== north(b) ? Math.min(...BRIDGES.map(m => crow(a, m) + crow(m, b))) : crow(a, b));

  // Where ride apps run: lat, lon, radius in km, apps (r Rapido, o Ola, u Uber). Built from tools/rides.json.
  let ZONES = [];
  // Apps need a driver near the pickup, and rarely accept a drop far outside the town.
  const apps = (a, b) => { let s = ""; for (const [y, x, r, k] of ZONES) if (crow(a, [y, x]) <= r && crow(b, [y, x]) <= r * 1.5) for (const c of k) if (!s.includes(c)) s += c; return s; };

  const CITY = [0, 1, 10, 15], TRAIN = [6, 7, 8, 11], METRO = 9;
  const mode = c => c === METRO ? "metro" : TRAIN.includes(c) ? "train" : c === 12 ? "ferry" : "bus";
  const buffer = c => c === 7 ? 10 : c === 6 || c === 8 ? 6 : c === 11 ? 4 : c === 12 ? 5 : c >= 13 && c <= 14 ? 5 : c === METRO ? 3 : c === 2 ? 3 : c >= 3 && c <= 5 ? 6 : 2; // minutes to be there before it leaves

  // list: packs of { id, s: stops, v: services, z: metro zones, f: metro fares, free: classes free under the state's scheme }, joined in order.
  function load(list, m) {
    meta = m; ZONES = m.rides; ROUTES = null; T = null; packs = []; const stops = [], services = []; let at0 = 0;
    for (const k of list) { packs.push({ id: k.id, at: at0, z: k.z, f: k.f, free: k.free }); for (const s of k.s) stops.push(s); for (const v of k.v) services.push([v, at0, packs.length - 1]); at0 += k.s.length; }
    N = stops.length; name = stops.map(s => s[0]); lat = Float64Array.from(stops, s => s[1]); lon = Float64Array.from(stops, s => s[2]); kind = Uint8Array.from(stops, s => s[3]);
    const undo = (a, x = 0) => { const o = new Int32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = x += a[i]; return o; };
    const cnt = new Int32Array(N + 1);
    pats = services.map(([[no, c, dest, days, st, arr, dw, dep], off, pk]) => {
      const s = undo(st, off), a = undo(arr), d = dw ? a.map((x, i) => x + dw[i]) : a; for (const x of s) cnt[x + 1]++;
      return { no, c, dest, days, s, a, d, dep: undo(dep), pk };
    });
    for (let i = 0; i < N; i++) cnt[i + 1] += cnt[i];
    spStart = cnt; const at = cnt.slice(); spPat = new Int32Array(cnt[N]); spIdx = new Int16Array(cnt[N]);
    pats.forEach((p, k) => p.s.forEach((s, i) => { spPat[at[s]] = k; spIdx[at[s]++] = i; }));
    grid = new Map(); for (let i = 0; i < N; i++) { const k = Math.floor(lat[i] * CELL) * 1e5 + Math.floor(lon[i] * CELL); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
    const ns = [0], nn = [], nk = [];
    for (let i = 0; i < N; i++) { for (const [j, km] of around(pos(i), 0.9)) { if (i !== j && km <= (kind[i] || kind[j] ? 0.9 : 0.5)) { nn.push(j); nk.push(km); } } ns.push(nn.length); }
    nearStart = Int32Array.from(ns); nearStop = Int32Array.from(nn); nearKm = Float32Array.from(nk);
  }
  function around(p, r) { // [stop, road km] within r
    const out = [], n = Math.ceil(r / 1.05), y = Math.floor(p[0] * CELL), x = Math.floor(p[1] * CELL);
    for (let i = y - n; i <= y + n; i++) for (let j = x - n; j <= x + n; j++) for (const s of grid.get(i * 1e5 + j) || []) { const km = road(p, pos(s)); if (km <= r) out.push([s, km]); }
    return out;
  }

  // Earliest start (minutes from midnight of day 0) of pattern p that is not before x. wd = weekday of day 0, Monday 0.
  function next(p, x, wd) {
    const k0 = Math.floor(x / 1440);
    for (let k = k0; k <= k0 + 1; k++) {
      if (!(p.days >> (((wd + k) % 7 + 7) % 7) & 1)) continue;
      const v = x - k * 1440, D = p.dep; if (D[D.length - 1] < v) continue;
      let lo = 0, hi = D.length - 1; while (lo < hi) { const m = lo + hi >> 1; D[m] < v ? lo = m + 1 : hi = m; }
      return D[lo] + k * 1440;
    }
    return INF;
  }
  function prev(p, x, wd) { // latest start not after x
    const k0 = Math.floor(x / 1440);
    for (let k = k0; k >= k0 - 1; k--) {
      if (!(p.days >> (((wd + k) % 7 + 7) % 7) & 1)) continue;
      const v = x - k * 1440, D = p.dep; if (D[0] > v) continue;
      let lo = 0, hi = D.length - 1; while (lo < hi) { const m = lo + hi + 1 >> 1; D[m] > v ? hi = m - 1 : lo = m; }
      return D[lo] + k * 1440;
    }
    return -INF;
  }

  const ROUNDS = 5; let best, how, mark;
  function raptor(acc, egr, t, wd, allow) {
    if (!T || T[0].length !== N) { T = Array.from({ length: ROUNDS + 1 }, () => new Float64Array(N)); how = Array.from({ length: ROUNDS + 1 }, () => new Array(N)); best = new Float64Array(N); mark = new Uint8Array(N); }
    for (let k = 0; k <= ROUNDS; k++) { T[k].fill(INF); how[k].fill(undefined); } best.fill(INF); mark.fill(0);
    let marked = []; for (const [s, a] of acc) { T[0][s] = best[s] = t + a.cost; how[0][s] = { a }; if (!mark[s]) { mark[s] = 1; marked.push(s); } }
    let goal = INF; const found = [];
    for (let k = 1; k <= ROUNDS && marked.length; k++) {
      const Q = new Map();
      for (const s of marked) { mark[s] = 0; for (let e = spStart[s]; e < spStart[s + 1]; e++) { const p = spPat[e]; if (!allow[pats[p].c]) continue; const i = Q.get(p); if (i === undefined || spIdx[e] < i) Q.set(p, spIdx[e]); } }
      const now = [], prevT = T[k - 1], cur = T[k]; let hit = null;
      for (const [pi, i0] of Q) {
        const p = pats[pi], buf = buffer(p.c); let base = INF, bi = -1;
        for (let i = i0; i < p.s.length; i++) {
          const s = p.s[i];
          if (base < INF) { const a = base + p.a[i]; if (a < best[s] && a < goal) { cur[s] = best[s] = a; how[k][s] = { p: pi, base, bi, ai: i }; if (!mark[s]) { mark[s] = 1; now.push(s); }
            const e = egr.get(s); if (e && a + e.cost < goal) { goal = a + e.cost; hit = s; } } }
          if (prevT[s] < INF && i < p.s.length - 1 && (base === INF || prevT[s] + buf <= base + p.d[i])) { const b = next(p, Math.ceil(prevT[s] + buf - p.d[i]), wd); if (b < base) { base = b; bi = i; } }
        }
      }
      for (const s of now.slice()) for (let e = nearStart[s]; e < nearStart[s + 1]; e++) { // walk between nearby stops
        const q = nearStop[e], a = cur[s] + nearKm[e] / 4.6 * 60 + 1; if (how[k][s].w !== undefined) continue;
        if (a < best[q] && a < goal) { cur[q] = best[q] = a; how[k][q] = { w: s, km: nearKm[e] }; if (!mark[q]) { mark[q] = 1; now.push(q); } }
      }
      if (hit !== null) { const legs = trace(k, hit); if (legs) found.push({ legs, end: hit }); }
      marked = now;
    }
    return found;
  }
  function trace(k, s) {
    const out = []; let g = 0;
    while (g++ < 20) { const h = how[k][s]; if (!h) return null; if (h.a) { out.unshift({ a: h.a, s }); return out; }
      if (h.w !== undefined) { out.unshift({ w: 1, from: h.w, to: s, km: h.km }); s = h.w; } else { const p = pats[h.p]; out.unshift({ p, base: h.base, bi: h.bi, ai: h.ai }); s = p.s[h.bi]; k--; } }
    return null;
  }

  // ---- fares (estimates, except metro which uses the published token fares) ----
  const RATE = [[1.5, 10], [1.8, 15], [1.3, 10], [1.6, 20], [2, 30], [2.7, 50], [0.35, 10], [0.55, 30], [0.3, 10], [0, 11], [1.8, 15], [0.3, 5], [1.5, 10], [1.2, 10], [1.5, 15], [1, 10]];
  const RIDE = { bike: [20, 8, 30, 2.4], auto: [30, 14, 40, 2.9], cab: [60, 17, 100, 2.6], local: [30, 15, 40, 2.9] }; // [base, per km, least, min per km]. local is an auto found on the street
  const fareOf = (c, km) => Math.max(RATE[c][1], 5 * Math.ceil(RATE[c][0] * km / 5));
  function hop(m, a, b, from, to, km = road(a, b)) {
    if (m === "walk") return { mode: m, km, min: km / 4.6 * 60, wait: 0, fare: 0, a, b, from, to };
    if (m === "road") return { mode: m, km, min: km * 1.8 + 5, wait: 20, fare: fareOf(14, km), taxi: 5 * Math.round((60 + 17 * km) / 5), a, b, from, to }; // a local bus, shared jeep or taxi our timetables don't have
    const by = apps(a, b); if (!by && m !== "cab") m = "local"; const [x, y, z, w] = RIDE[m]; return { mode: m, apps: by, km, min: km * w * (km > 15 ? 0.75 : 1) + 1, wait: by ? 4 : 8, fare: Math.max(z, 5 * Math.round((x + y * km) / 5)), a, b, from, to };
  }

  function build(f, o, d, t, wd, egr, opt) {
    const O = [o.lat, o.lon], D = [d.lat, d.lon], raw = f.legs, L = raw.filter(x => x.p);
    // Leave as late as possible without missing a connection, so waiting is short.
    let limit = INF;
    for (let i = raw.length - 1; i > 0; i--) { const x = raw[i];
      if (x.w) { limit -= x.km / 4.6 * 60 + 1; continue; }
      if (limit < INF) { const b = prev(x.p, Math.floor(limit - x.p.a[x.ai]), wd); if (b > x.base) x.base = b; }
      limit = x.base + x.p.d[x.bi] - buffer(x.p.c);
    }
    const ac = raw[0].a, first = L[0], h1 = hop(ac.m, O, pos(raw[0].s), o.name, name[raw[0].s], ac.km), start = Math.floor(first.base + first.p.d[first.bi] - buffer(first.p.c) - h1.min - h1.wait);
    if (start < t - 1) return null;
    const legs = []; let clock = start; const push = l => { l.ready = clock; l.dep = clock + l.wait; l.arr = clock = l.dep + l.min; legs.push(l); };
    push(h1);
    raw.slice(1).forEach((x, i) => {
      if (x.w) return push(hop("walk", pos(x.from), pos(x.to), name[x.from], name[x.to], x.km));
      const p = x.p, dep = x.base + p.d[x.bi], arr = x.base + p.a[x.ai], path = Array.from(p.s.slice(x.bi, x.ai + 1)); let km = 0; for (let j = 1; j < path.length; j++) km += crow(pos(path[j - 1]), pos(path[j])) * 1.2;
      push({ mode: mode(p.c), c: p.c, no: p.no, cls: meta.classes[p.c], to: p.dest || name[p.s[p.s.length - 1]], days: turn(p, x.bi), pack: packs[p.pk].id, km, path, from: path[0], end: path[path.length - 1], wait: Math.max(0, dep - clock), min: arr - dep, pat: p,
        fare: opt.free && packs[p.pk].free.includes(p.c) ? 0 : p.c === METRO ? metroFare(path[0], path[path.length - 1]) : fareOf(p.c, km) });
    });
    // One token covers a metro trip with a change of line.
    let run = null; for (const l of legs) { if (l.mode === "metro") { if (run) { run.fare = metroFare(run.from, l.end); l.fare = 0; l.sameToken = true; } else run = l; } else if (l.pat) run = null; }
    const e = egr.get(f.end); push(hop(e.m, pos(f.end), D, name[f.end], d.name, e.km));
    return finish(legs, start, t);
  }
  const metroFare = (a, b) => { const k = packs.findLast(k => k.at <= a), x = k.z[a - k.at], y = k.z[b - k.at], f = x && y && x[0] === y[0] && k.f[x[0]][x[1]][y[1]]; return f || Math.min(60, 10 + 5 * Math.round(crow(pos(a), pos(b)) * 1.2 / 2.5)); };
  // Days a train passes a stop, when it left its first station a day or more before.
  const turn = (p, i) => { const n = Math.floor((p.dep[0] + p.d[i]) / 1440) % 7; return n ? ((p.days << n) | (p.days >> (7 - n))) & 127 : p.days; };
  const isRide = l => !!RIDE[l.mode];
  function finish(legs, start, t) {
    legs = legs.filter((l, i) => l.pat || l.km > 0.05 || legs.length === 1); const sum = (f, k) => legs.filter(f).reduce((s, l) => s + l[k], 0), pub = legs.filter(l => l.pat), rides = legs.filter(isRide).length, arr = legs[legs.length - 1].arr;
    const r = { legs, start, arr, min: arr - start, fare: sum(() => 1, "fare"), rideKm: sum(isRide, "km"), roadKm: sum(l => l.mode === "road", "km"), walkKm: sum(l => l.mode === "walk", "km"), pubKm: sum(l => l.pat, "km"), changes: Math.max(0, pub.length - 1) };
    // Lower is better. Every km by bike taxi, auto or cab counts against a trip, so public transport wins when it is reasonable.
    r.score = r.min + 0.6 * (start - t) + 5 * r.rideKm + 1.5 * r.roadKm + 9 * rides + (rides > 1 ? 16 : 0) + (14 + Math.min(76, r.pubKm * 0.06)) * r.changes + 5 * r.walkKm + 0.12 * r.fare;
    return r;
  }

  const set = a => { const x = new Uint8Array(16); a.forEach(c => x[c] = 1); return x; };
  const ALL = set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]), BUS = set([0, 1, 2, 3, 4, 5, 10, 12, 13, 14, 15]), RAIL = set([6, 7, 8, 9, 11]), CHEAP = set([0, 1, 2, 3, 6, 8, 9, 10, 11, 12, 13, 14, 15]);
  const WALK = 1.2;
  function reach(P, radius, m, back) { // how to get between a place and the stops around it. cost adds a penalty for booked rides.
    const out = new Map(); for (const [s, km] of around(P, Math.max(WALK, radius))) {
      if (km <= WALK) out.set(s, { m: "walk", km, cost: km / 4.6 * 60 });
      else if (km <= radius) { const q = pos(s), h = back ? hop(m, q, P, "", "", km) : hop(m, P, q, "", "", km); out.set(s, { m, km, cost: h.min + h.wait + 8 + 3 * km }); } }
    return out;
  }

  // Many towns have no stop in the timetables. For those, the busiest stations and bus stands around, reached by road.
  function farReach(P, near, m, back) {
    const out = new Map(near);
    for (const [k, most] of [[1, 8], [0, 6]]) { // stations, then bus stands: each looks as far as it has to
      let all = []; for (const r of [40, 80, 160, 400]) if ((all = around(P, r).filter(x => (kind[x[0]] ? 1 : 0) === k)).length) break; if (!all.length) continue;
      const lim = Math.max(35, all.reduce((x, s) => Math.min(x, s[1]), INF) * 1.7 + 25), got = [];
      const pool = around(P, lim).filter(x => (kind[x[0]] ? 1 : 0) === k && !near.has(x[0])).map(([s, km]) => [s, km, busy(s) / (1 + km / 25)]).sort((a, b) => b[2] - a[2]);
      for (const [s, km] of pool) { if (got.some(g => crow(pos(g), pos(s)) < 2)) continue; got.push(s); const h = back ? hop("road", pos(s), P, "", "", km) : hop("road", P, pos(s), "", "", km); out.set(s, { m: "road", km, cost: h.min + h.wait + 8 + 0.8 * km }); if (got.length >= most) break; }
    }
    return out;
  }
  const isle = p => p[1] < 74 && p[0] < 12.6 ? 1 : p[1] > 91.5 && p[0] < 14.5 ? 2 : 0; // Lakshadweep, Andaman and Nicobar

  function plan(o, d, t, wd, opt) {
    opt = Object.assign({ gap: "bike", free: false, only: "any" }, opt);
    const cut = a => a.map((x, c) => x && (opt.only === "any" || (opt.only === "bus") === (BUS[c] === 1)) ? 1 : 0);
    const O = [o.lat, o.lon], D = [d.lat, d.lon], total = road(O, D), R = Math.min(12, Math.max(3, total * 0.45)), list = [];
    const go = (r, allow, r2 = r) => { allow = cut(allow); if (!allow.some(x => x)) return; const A = reach(O, r, opt.gap), E = reach(D, r2, opt.gap, true); if (!A.size || !E.size) return; for (const f of raptor(A, E, t, wd, allow)) { const j = build(f, o, d, t, wd, E, opt); if (j) list.push(j); } };
    if (total > 250) { go(0, ALL); go(R, ALL); if (total < 900) go(R, BUS); go(20, RAIL); }
    else if (total > WALK * 0.6) { go(0, ALL); go(0, BUS); go(R, ALL); go(R, BUS); go(0, ALL, R); go(R, ALL, 0); go(Math.min(20, Math.max(R, 6)), RAIL); if (total > 40) go(R, CHEAP); }
    const fits = f => f.rideKm + f.roadKm < total * 0.8 && f.pubKm > 0.3 && f.pubKm < total * 2.2 + 12 && f.start - t < 1440 && f.min < Math.max(1800, total * 3), sea = isle(O) !== isle(D);
    let ok = list.filter(fits);
    if (!ok.length && total > 15 && !sea) { // nothing close enough: allow a longer way by road at the ends that need it
      const A = reach(O, R, opt.gap), E = reach(D, R, opt.gap, true), fa = farReach(O, A, opt.gap), fe = farReach(D, E, opt.gap, true), tryIt = (x, y) => { if (x.size && y.size) for (const al of [ALL, RAIL, BUS]) { const c = cut(al); if (c.some(q => q)) for (const f of raptor(x, y, t, wd, c)) { const j = build(f, o, d, t, wd, y, opt); if (j && fits(j)) ok.push(j); } } };
      if (A.size) tryIt(A, fe); if (E.size) tryIt(fa, E); if (!ok.length) tryIt(fa, fe);
    }
    ok.sort((a, b) => a.score - b.score); const keep = [];
    for (const f of ok) {
      if (keep.length >= 7) break; const v = f.legs.filter(l => l.pat);
      const twin = keep.some(k => { const w = k.legs.filter(l => l.pat); if (w[0].pat === v[0].pat && w[0].dep === v[0].dep && Math.abs(k.arr - f.arr) < Math.max(12, k.min * 0.06) && Math.abs(f.rideKm - k.rideKm) < 2.5 && w.length <= v.length + 1) return true; return w.length === v.length && w.every((l, i) => l.mode === v[i].mode && (l.pat === v[i].pat || l.no && l.no === v[i].no || (crow(pos(l.from), pos(v[i].from)) < 0.6 && crow(pos(l.end), pos(v[i].end)) < 0.6 && l.c === v[i].c))) && Math.abs(f.rideKm - k.rideKm) < 2.5; });
      const kindOf = x => [...new Set(x.legs.filter(l => l.pat && !(l.mode === 'bus' && l.km < 12 && x.pubKm > 40)).map(l => l.mode))].sort().join(), worse = keep.some(k => kindOf(k) === kindOf(f) && k.arr <= f.arr + 2 && k.start >= f.start - 5 && k.fare <= f.fare + 5 && k.rideKm <= f.rideKm + 0.3 && k.roadKm <= f.roadKm + 5 && k.walkKm <= f.walkKm + 0.4) || keep.length && (f.score > keep[0].score * 2.2 + 90 || f.min > keep[0].min * 2 + 60);
      if (!twin && !worse) keep.push(f);
    }
    for (const f of keep) for (const l of f.legs) if (l.pat) l.also = also(l, wd);
    for (const f of keep) for (const l of f.legs) if (l.mode === "local" && l.km > 1.2) l.bus = links(l.a, l.b, l.ready, wd);
    const direct = (total > 90 ? [] : total > 40 ? ["cab"] : apps(O, D) ? ["bike", "auto", "cab"] : ["local"]).map(m => Object.assign(finish([time(hop(m, O, D, o.name, d.name), t)], t, t), { direct: m }));
    const byRoad = !keep.length && total > 15 && total < 700 && !sea; if (byRoad) direct.unshift(Object.assign(finish([time(hop("road", O, D, o.name, d.name), t)], t, t), { direct: "road" }));
    if (sea) direct.length = 0;
    if (total <= 3.5) direct.unshift(Object.assign(finish([time(hop("walk", O, D, o.name, d.name), t)], t, t), { direct: "walk" }));
    return { options: [...keep, ...direct], sea, best: total <= WALK || byRoad ? direct[0] : keep[0] || direct.find(x => x.direct === opt.gap || x.direct === "local") || direct[0], transit: keep.length, km: total, t, wd };
  }
  const time = (l, t) => (l.ready = t, l.dep = t + l.wait, l.arr = l.dep + l.min, l);

  function planArrive(o, d, by, wd, opt) { // the latest set of trips that still arrives by a time
    let t = by - 60 - road([o.lat, o.lon], [d.lat, d.lon]) * 1.6, good = null, r;
    for (let i = 0; i < 6; i++) { r = plan(o, d, Math.round(t), wd, opt); if (!r.best) return r;
      const late = r.best.arr - by; if (late <= 0) { if (!good || r.best.start > good.best.start) good = r; if (late > -12) break; t = Math.max(t + 5, r.best.start + Math.min(-late * 0.8, 90)); } else { if (good) break; t -= late + 15; } }
    if (good) good.options = good.options.filter(x => x === good.best || x.arr <= by + 1);
    return good || Object.assign(r, { late: true });
  }

  function links(a, b, t, wd) { // buses that run straight between two places, for gaps where only a local auto is left
    const B = new Set(around(b, 0.8).map(x => x[0])), seen = new Set(), out = [];
    for (const [s] of around(a, 0.8)) for (let e = spStart[s]; e < spStart[s + 1]; e++) { const p = pats[spPat[e]], i = spIdx[e]; if (mode(p.c) !== "bus" && p.c !== 12) continue; let j = i + 1; while (j < p.s.length && !B.has(p.s[j])) j++; if (j >= p.s.length) continue;
      const x = next(p, Math.ceil(t - p.d[i]), wd); if (x === INF || x + p.d[i] > t + 720) continue; const dep = x + p.d[i], k = p.no + dep; if (!seen.has(k)) { seen.add(k); out.push({ no: p.no, dep }); } }
    return out.sort((x, y) => x.dep - y.dep).slice(0, 3);
  }
  function also(l, wd) { // other departures that make the same hop
    const A = new Set([l.from]), B = new Set([l.end]), add = (S, s) => { for (let e = nearStart[s]; e < nearStart[s + 1]; e++) if (nearKm[e] < 0.2 && kind[nearStop[e]] === kind[s]) S.add(nearStop[e]); }; add(A, l.from); add(B, l.end);
    const out = new Map();
    for (const s of A) for (let e = spStart[s]; e < spStart[s + 1]; e++) { const p = pats[spPat[e]], i = spIdx[e]; let j = -1; for (let q = i + 1; q < p.s.length; q++) if (B.has(p.s[q])) { j = q; break; } if (j < 0 || p.a[j] - p.d[i] > l.min * 1.6 + 10) continue;
      let x = l.dep + 1 - p.d[i]; for (let n = 0; n < 3; n++) { const b = next(p, Math.ceil(x), wd); if (b === INF) break; const dep = b + p.d[i]; if (dep > l.dep + 720) break; const k = p.no + "|" + dep; if (!out.has(k)) out.set(k, { no: p.no, c: p.c, dep }); x = b + 1; } }
    return [...out.values()].sort((a, b) => a.dep - b.dep).slice(0, 6);
  }

  function board(s, t, wd, filter, limit) { // departures from one stop and its twin across the road
    const S = new Set([s]), out = []; for (let e = nearStart[s]; e < nearStart[s + 1]; e++) if (nearKm[e] < 0.15 && kind[nearStop[e]] === kind[s]) S.add(nearStop[e]);
    for (const q of S) for (let e = spStart[q]; e < spStart[q + 1]; e++) { const p = pats[spPat[e]], i = spIdx[e]; if (i === p.s.length - 1 || filter && filter !== mode(p.c)) continue;
      let x = t - p.d[i]; for (let n = 0; n < 40; n++) { const b = next(p, Math.ceil(x), wd); if (b === INF || b + p.d[i] >= t + 1440) break; out.push({ no: p.no, c: p.c, cls: meta.classes[p.c], to: p.dest || name[p.s[p.s.length - 1]], dep: b + p.d[i] }); x = b + 1; } }
    out.sort((a, b) => a.dep - b.dep); const seen = new Set(), res = []; for (const x of out) { const k = x.no + x.to + x.dep; if (seen.has(k)) continue; seen.add(k); res.push(x); if (res.length > limit) break; } return res;
  }

  function routes() { // every numbered service, grouped
    if (ROUTES) return ROUTES; const m = new Map();
    for (const p of pats) { if (!p.no) continue; const a = p.s[0], b = p.s[p.s.length - 1], k = p.no + "|" + (a < b ? a + "|" + b : b + "|" + a), g = m.get(k); if (!g) m.set(k, { no: p.no, c: p.c, p, a, b, trips: p.dep.length, first: p.dep[0], last: p.dep[p.dep.length - 1] }); else { g.trips += p.dep.length; if (p.s.length > g.p.s.length) { g.p = p; g.a = p.s[0]; g.b = p.s[p.s.length - 1]; } g.first = Math.min(g.first, p.dep[0]); g.last = Math.max(g.last, p.dep[p.dep.length - 1]); } }
    return ROUTES = [...m.values()].sort((x, y) => y.trips - x.trips);
  }
  function network() { // straight pieces between neighbouring stops, for the overview map: [rail, metro lines, main roads]
    const rail = new Map(), roads = new Map(), metro = {};
    for (const p of pats) { const m = p.c === METRO ? metro[p.no] = metro[p.no] || new Map() : mode(p.c) === "train" ? rail : p.c > 1 ? roads : null; if (!m) continue;
      for (let i = 1; i < p.s.length; i++) { const a = Math.min(p.s[i - 1], p.s[i]), b = Math.max(p.s[i - 1], p.s[i]), k = a * 1e5 + b; if (!m.has(k)) { const d = crow(pos(a), pos(b)); if (m === roads ? [2, 3, 13, 14].includes(p.c) && d < 14 : m === rail ? d < 22 && p.c !== 7 : true) m.set(k, p.dep.length); else if (m === roads || m === rail) m.set(k, -1e9); } else m.set(k, m.get(k) + p.dep.length); } }
    const out = (m, min) => [...m].filter(x => x[1] >= min).flatMap(([k]) => [Math.floor(k / 1e5), k % 1e5]);
    return { rail: out(rail, 1), roads: out(roads, 12), metro: Object.fromEntries(Object.entries(metro).map(([k, m]) => [k, out(m, 1)])) };
  }
  const busy = s => spStart[s + 1] - spStart[s];
  root.Planner = { load, plan, planArrive, board, routes, network, road, crow, pos, mode, around, busy, get N() { return N; }, name: s => name[s], kind: s => kind[s], CITY };
})(typeof self === "undefined" ? globalThis : self);
