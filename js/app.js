{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt() + ";");
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem("busdaari-" + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem("busdaari-" + k, JSON.stringify(v)); } catch {} } };

// ---- time (always India time). Trips count minutes from midnight of the chosen day. ----
const indiaNow = () => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };
const parts = v => { const [d, h] = v.split("T"), [y, m, dd] = d.split("-").map(Number), [H, M] = h.split(":").map(Number); return { day: Date.UTC(y, m - 1, dd) / 864e5, min: H * 60 + M }; };
const wday = day => ((day + 3) % 7 + 7) % 7; // Monday is 0
const shift = (v, add) => { const p = parts(v), t = p.min + add; return new Date((p.day * 1440 + t) * 6e4).toISOString().slice(0, 16); };
const clock = t => { t = ((Math.round(t) % 1440) + 1440) % 1440; const h = Math.floor(t / 60); return (h % 12 || 12) + ":" + String(t % 60).padStart(2, "0") + (h < 12 ? " am" : " pm"); };
const dayName = (day, t) => { const d = day + Math.floor(Math.round(t) / 1440), diff = d - parts(indiaNow()).day; return diff === 0 ? "" : diff === 1 ? "tomorrow" : diff === -1 ? "yesterday" : new Date(d * 864e5).toLocaleDateString("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }); };
const dur = m => { m = Math.max(1, Math.round(m)); return m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + m % 60 + " min" : ""); };
const dist = k => k < 1 ? Math.max(50, Math.round(k * 20) * 50) + " m" : (k < 20 ? k.toFixed(1) : Math.round(k)) + " km";
const NAME = { bike: "Bike taxi", auto: "Auto", cab: "Cab", local: "Local auto", road: "Local bus or taxi", walk: "Walk" };
const modeOf = c => c === 9 ? "metro" : c === 12 ? "ferry" : [6, 7, 8, 11].includes(c) ? "train" : "bus";

// ---- engine: a worker when possible ----
let ask; const bar = p => { $("bar").style.width = Math.max(4, p * 100) + "%"; $("loadtext").textContent = p < 1 ? `Loading timetables, ${Math.round(p * 100)}%` : "Getting ready…"; };
async function start() {
  const base = new URL("data/", location.href.split(/[?#]/)[0]).href;
  try {
    const w = new Worker("js/worker.js"), wait = new Map(); let id = 0;
    const call = (fn, args) => new Promise((ok, no) => { wait.set(++id, { ok, no }); w.postMessage({ id, fn, args }); });
    w.onmessage = e => { const m = e.data; if ("progress" in m) return bar(m.progress); const p = wait.get(m.id); wait.delete(m.id); m.err ? p.no(Error(m.err)) : p.ok(m.ok); };
    w.onerror = e => { for (const p of wait.values()) p.no(Error(e.message || "worker")); wait.clear(); };
    let alive = false; w.addEventListener("message", () => alive = true); const dead = new Promise((_, no) => setTimeout(() => alive || (w.terminate(), no(Error("worker silent"))), 12000));
    const r = await Promise.race([call("init", [base]), dead]); ask = (fn, ...args) => call(fn, args); return r;
  } catch (err) {
    console.warn("Worker unavailable, planning on the page instead.", err);
    for (const f of ["js/planner.js", "js/engine.js"]) await new Promise((ok, no) => { const s = document.createElement("script"); s.src = f; s.onload = ok; s.onerror = no; document.body.append(s); });
    const r = await Engine.init(base, bar); ask = async (fn, ...args) => { await new Promise(r => setTimeout(r, 20)); return Engine[fn](...args); }; return r;
  }
}
if ("serviceWorker" in navigator && self === top && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});

// ---- places ----
const LANDMARKS = [["KL University, Vaddeswaram", "College", 16.4422, 80.6225, "klu koneru lakshmaiah"], ["PVP Square Mall, Vijayawada", "Mall", 16.5024, 80.6427, "cinepolis labbipet"], ["Vijayawada Airport", "Airport", 16.5289, 80.7958, "gannavaram flight"],
  ["Hyderabad Airport (RGIA)", "Airport", 17.2403, 78.4294, "shamshabad rajiv gandhi flight"], ["Kanaka Durga Temple, Vijayawada", "Temple", 16.5152, 80.6060, "indrakeeladri"], ["Prakasam Barrage, Vijayawada", "Landmark", 16.5065, 80.6050, ""], ["Undavalli Caves", "Landmark", 16.4969, 80.5819, ""],
  ["AIIMS Mangalagiri", "Hospital", 16.4330, 80.5530, ""], ["VIT-AP University", "College", 16.4947, 80.4992, "amaravati"], ["SRM University AP", "College", 16.4631, 80.5067, "neerukonda"], ["Acharya Nagarjuna University", "College", 16.3753, 80.5286, "anu"],
  ["Charminar, Hyderabad", "Landmark", 17.3616, 78.4747, "old city"], ["Golconda Fort, Hyderabad", "Landmark", 17.3833, 78.4011, ""], ["Hussain Sagar, Tank Bund", "Landmark", 17.4239, 78.4738, "buddha statue"], ["RK Beach, Visakhapatnam", "Beach", 17.7142, 83.3237, "ramakrishna vizag"]];
let S = [], TOWNS = [], BIG = [], META = null, LOADED = [], EPOCH = 0, PLACES = LANDMARKS.map(([name, kind, lat, lon, x]) => ({ name, kind, lat, lon, key: (name + " " + x).toLowerCase(), w: 4e3 }));
const KIND = ["Bus stop", "Station", "Metro"];
function addPlaces(r) {
  META = r; TOWNS = r.towns.map(([name, also, lat, lon, state], i) => ({ name, kind: "Town", state, lat, lon, key: (name + " " + also + " " + state).toLowerCase(), w: r.pops[i] })); BIG = TOWNS.filter(t => t.w >= 45000);
}
// ---- which timetables a trip needs ----
const around = p => { const o = []; for (const [a, b] of [[0, 0], [.1, 0], [-.1, 0], [0, .1], [0, -.1]]) for (const k of META.cover[`${Math.floor((p.lat + a) * 4)},${Math.floor((p.lon + b) * 4)}`] || []) if (!o.includes(k)) o.push(k);
  for (let r = 1; r <= 5 && !o.length; r++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (Math.max(Math.abs(x), Math.abs(y)) === r) for (const k of META.cover[`${Math.floor(p.lat * 4) + y},${Math.floor(p.lon * 4) + x}`] || []) if (!o.includes(k)) o.push(k); // no stop close by: the state around it
  return o; };
const packsFor = (a, b) => { const A = around(a), B = b ? around(b) : []; return ["rail", ...new Set([...A.slice(0, 1), ...B.slice(0, 1), ...A.filter(x => B.includes(x))])]; };
let queue = Promise.resolve();
const need = ids => queue = queue.catch(() => {}).then(async () => { // makes sure these packs are loaded. Stop numbers stay valid while packs are only added.
  if (ids.every(i => LOADED.includes(i))) return; let want = [...new Set([...LOADED, ...ids])]; if (want.length > 6) want = ids;
  const wait = setTimeout(() => { $("load").hidden = false; }, 250);
  try { const r = await ask("ensure", want); if (r) { if (want.length <= LOADED.length || !LOADED.every((x, i) => want[i] === x)) EPOCH++; S = r.stops; LOADED = want; store.set("packs", want); try { mapNetwork(r.lines); } catch (e) { console.warn("map", e); } } } finally { clearTimeout(wait); $("load").hidden = true; }
});
// ---- search: towns are all here; stops come from data/find/, split by the first two letters ----
const shards = new Map(), BASE = new URL("data/", location.href.split(/[?#]/)[0]).href;
const shard = k => { if (!shards.has(k)) shards.set(k, fetch(`${BASE}find/${k}.json?v=${META.v}`).then(r => r.ok ? r.json() : []).then(l => l.map(([name, lat, lon, kind, act]) => ({ name, lat, lon, k: kind, kind: KIND[kind], stop: true, key: name.toLowerCase(), w: act * (kind ? 8 : 1) }))).catch(() => { shards.delete(k); return []; })); return shards.get(k); };
const DULL = /^(bus|stop|road|station|stand|nagar|the|and|near|opp|gate|cross|junction|colony|village|temple|school|street|main|metro|circle|chowk|to|from)$/;
async function stopsFor(q) { const w = q.toLowerCase().split(/[^a-z0-9]+/).filter(x => x.length > 1), one = w.filter(x => !DULL.test(x)).sort((a, b) => b.length - a.length)[0] || w[0]; if (!one) return []; const ks = new Set([fold(one).slice(0, 2), fold(w.join("")).slice(0, 2)]); return [...new Set((await Promise.all([...ks].filter(k => k.length === 2).map(shard))).flat())]; }
function search(q, only, stops) {
  const w = q.toLowerCase().split(/[\s,]+/).filter(Boolean), out = [], f = fold(q); if (!w.length) return only ? [] : TOWNS.slice(0, 7);
  const town = p => p.kind === "Town" ? (p.w > 1e5 ? 12 : p.w > 3e4 ? 7 : 4) : 0;
  for (const p of only ? stops : [...TOWNS, ...PLACES, ...stops]) {
    let ok = w.every(x => p.key.includes(x)); if (!ok && w.length > 1 && p.stop && p.key.includes(w[0])) { const n = near(p).toLowerCase(); ok = w.every(x => p.key.includes(x) || n.includes(x)); }
    if (ok) { const start = p.key.startsWith(w[0]) ? 2 : p.key.includes(" " + w[0]) ? 1 : 0; out.push([start * 5 + Math.log10(p.w + 1) + (p.name.toLowerCase() === w.join(" ") ? 6 : 0) + (start ? town(p) || (p.k ? 1 : 0) : 0), p]); }
    else if (f.length > 3) { p.f ??= fold(p.name); const i = p.f.indexOf(f); if (i >= 0) out.push([(i ? -6 : -1) + Math.log10(p.w + 1) + (p.f === f ? 12 : 0) + (i ? 0 : town(p) / 2), p]); }
  }
  const seen = new Set(), res = []; for (const [, p] of out.sort((a, b) => b[0] - a[0])) { const k = p.name + Math.round(p.lat * 20); if (seen.has(k)) continue; seen.add(k); res.push(p); if (res.length > 8) break; } return res;
}
// Spelling of place names varies, so a second pass compares them with spaces, doubled letters and common swaps removed. tools/build_data.py uses the same rules.
const fold = s => s.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/iah/g, "ya").replace(/ee/g, "i").replace(/oo/g, "u").replace(/w/g, "v").replace(/([tdksbgcp])h/g, "$1").replace(/iy/g, "y").replace(/ai?y+a?/g, "ay").replace(/(.)\1+/g, "$1");
const near = p => { if (p.kind === "Town") return p.state; if (p.near !== undefined) return p.near; let b = null, m = 1e9, city = false; for (const t of BIG) { const d = Math.hypot(t.lat - p.lat, (t.lon - p.lon) * .93) * 111, c = t.w > 6e5 && d < 16; if (c && !city || c === city && d < m) { m = d; b = t; city = c; } } return p.near = b ? (m < 16 ? `${b.name}, ${b.state}` : `${Math.round(m)} km from ${b.name}, ${b.state}`) : ""; };
const inArea = p => p.lat > 6 && p.lat < 37.5 && p.lon > 67.5 && p.lon < 98;

const saved = store.get("form", {}), ok = p => p && typeof p.name === "string" && isFinite(p.lat) && isFinite(p.lon) && inArea(p), find = n => TOWNS.find(p => p.name === n);
const st = { from: null, to: null, sort: "best", open: null, res: null, day: 0 };
const say = t => { $("msg").textContent = t || ""; };
const slim = p => ({ name: p.name, lat: p.lat, lon: p.lon });
function setEnd(k, p) { if (!inArea(p)) return say("Busdaari covers India. That place is outside it."); st[k] = slim(p); $(k).value = p.name; say(""); run(); }

function combo(k, get, set, only) {
  const tellEnd = only || k.startsWith("s-"); const inp = $(k), list = $(k + "-list"); let items = [], at = -1;
  const close = () => { list.hidden = true; inp.setAttribute("aria-expanded", "false"); inp.removeAttribute("aria-activedescendant"); };
  const paint = () => { list.innerHTML = items.map((p, i) => `<li role="option" id="${k}-o${i}" data-i="${i}" aria-selected="${i === at}">${p.remote ? `Search the map for "${esc(p.remote)}"` : `<span>${esc(p.name)}</span><small>${esc([p.kind, near(p)].filter(Boolean).join(", "))}</small>`}</li>`).join(""); list.hidden = !items.length; inp.setAttribute("aria-expanded", String(!list.hidden)); if (at >= 0) { inp.setAttribute("aria-activedescendant", k + "-o" + at); $(k + "-o" + at).scrollIntoView({ block: "nearest" }); } };
  let tick = 0; const refresh = async () => { if (!META) return; const me = ++tick, q = inp.value.trim(), same = q === get(), put = s => { items = search(same ? "" : q, only, s); if (!tellEnd && q.length > 2 && !same) items.push({ remote: q }); paint(); }; put([]); if (!same && q.length > 1) { const s = await stopsFor(q); if (me === tick && document.activeElement === inp) put(s); } };
  const settled = () => refresh();
  const pick = async i => {
    const p = items[i]; if (!p) return; if (!p.remote) { close(); return set(p); }
    say("Searching…");
    try {
      const r = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=in&q=" + encodeURIComponent(p.remote)); if (!r.ok) throw 0; const j = await r.json();
      say(j.length ? "" : "No match. Try another spelling, or tap the spot on the map."); items = j.map(x => ({ name: x.display_name.split(",").slice(0, 2).join(","), kind: "Place", lat: +x.lat, lon: +x.lon })); at = -1; paint();
    } catch { close(); say("Wider search isn't available here. Pick a nearby stop, or tap the spot on the map."); }
  };
  inp.addEventListener("focus", () => { inp.select(); at = -1; refresh(); }); inp.addEventListener("input", () => { at = -1; refresh(); });
  inp.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (list.hidden) refresh(); if (items.length) at = (at + (e.key === "ArrowDown" ? 1 : at < 0 ? 0 : -1) + items.length) % items.length; paint(); }
    else if (e.key === "Enter") { e.preventDefault(); if (!list.hidden) settled().then(() => pick(Math.max(0, at))); } else if (e.key === "Escape") { close(); inp.value = get(); } });
  list.addEventListener("pointerdown", e => e.preventDefault()); list.addEventListener("click", e => { const li = e.target.closest("li"); if (li) pick(+li.dataset.i); });
  inp.addEventListener("blur", () => { close(); inp.value = get(); });
}
// ---- saved places and trips, on this device; account.js syncs them ----
const clean = p => ok(p) ? slim(p) : null, keep = s => { s = s || {}; return { home: clean(s.home), work: clean(s.work), trips: (Array.isArray(s.trips) ? s.trips : []).filter(t => t && ok(t.from) && ok(t.to)).slice(0, 20).map(t => ({ from: slim(t.from), to: slim(t.to) })) }; };
let box = keep(store.get("saved", null));
const savedBox = { onchange: null, get: () => box, replace(s) { box = keep(s); store.set("saved", box); drawRecent(); this.onchange && this.onchange(); }, set(k, p) { this.replace({ ...box, [k]: p && slim(p) }); }, dropTrip(i) { this.replace({ ...box, trips: box.trips.filter((_, n) => n !== i) }); }, addTrip(f, t) { this.replace({ ...box, trips: [{ from: f, to: t }, ...box.trips.filter(x => !(x.from.name === f.name && x.to.name === t.name))] }); } };
self.BusApp = { enter() { store.set("seen", 1); if (document.body.classList.contains("first")) show(); }, saved: savedBox, report: null, open(t) { st.from = t.from; st.to = t.to; fill(); location.hash = "plan"; run(); } };
for (const k of ["home", "work"]) combo("s-" + k, () => box[k] ? box[k].name : "", p => savedBox.set(k, p));
const nameOf = p => p ? p.name : "";
combo("from", () => nameOf(st.from), p => setEnd("from", p)); combo("to", () => nameOf(st.to), p => setEnd("to", p));
const fill = () => { $("from").value = nameOf(st.from); $("to").value = nameOf(st.to); };
$("swap").onclick = () => { [st.from, st.to] = [st.to, st.from]; fill(); run(); };
$("locate").onclick = () => { const fail = () => say("Couldn't get your location. Tap your spot on the map and choose Start here."); if (!navigator.geolocation) return fail(); say("Finding you…");
  try { navigator.geolocation.getCurrentPosition(p => setEnd("from", { name: "My location", lat: p.coords.latitude, lon: p.coords.longitude }), fail, { enableHighAccuracy: true, timeout: 10000 }); } catch { fail(); } };
$("form").addEventListener("submit", e => e.preventDefault());
$("when").onchange = () => { const n = $("when").value === "now"; $("time").hidden = n; if (!n) $("time").value = shift(indiaNow(), $("when").value === "arrive" ? 120 : 15); run(); };
$("time").onchange = $("only").onchange = $("stree").onchange = () => run();
const gap = () => document.querySelector("[name=gap]:checked").value; document.querySelectorAll("[name=gap]").forEach(r => r.onchange = () => run());

const SUGGEST = [["Hyderabad", "Vijayawada"], ["Delhi", "Agra"], ["Chennai", "Madurai"], ["Mumbai", "Pune"], ["Bengaluru", "Mysuru"]];
function drawRecent() {
  const same = (a, b) => a[0].name === b[0].name && a[1].name === b[1].name, rec = store.get("recent", []).filter(t => ok(t[0]) && ok(t[1]) && !(st.from && st.to && same(t, [st.from, st.to])));
  const all = [...rec, ...SUGGEST.map(t => t.map(find)).filter(t => t[0] && t[1])].filter((t, i, A) => A.findIndex(u => same(u, t)) === i).slice(0, 5);
  const homes = [["home", "Home"], ["work", "College or work"]].filter(([k]) => box[k] && box[k].name !== nameOf(st.from) && box[k].name !== nameOf(st.to));
  $("recent").innerHTML = homes.map(([k, n]) => `<button type="button" class="pin" data-k="${k}">To ${n}</button>`).join("") + all.map((t, i) => `<button type="button" data-i="${i}">${esc(t[0].name.split(",")[0])} to ${esc(t[1].name.split(",")[0])}</button>`).join("");
  $("recent").onclick = e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.k) return setEnd("to", box[b.dataset.k]); [st.from, st.to] = all[b.dataset.i].map(slim); fill(); run(); };
}

// ---- run ----
function welcome() { $("results").innerHTML = `<div class="ask"><h2>${st.to ? "Where are you starting from?" : st.from ? "Where do you want to go?" : "Where are you going today?"}</h2><p>${st.to ? "Type a place in From, or use your location." : st.from ? "Type a place in To, or tap it on the map." : "Fill in From and To, and you'll see every way to get there."}</p></div>`; }
let turn = 0;
async function run() {
  if (!ask || !META) return; const me = ++turn;
  store.set("form", { gap: gap(), stree: $("stree").checked });
  if (!st.from || !st.to) { st.res = null; $("results").classList.remove("busy"); slimForm(false); welcome(); drawRecent(); return drawMap(true); }
  if (Math.hypot(st.from.lat - st.to.lat, st.from.lon - st.to.lon) < 0.0004) { st.res = null; $("results").innerHTML = `<p class="alert">Start and destination are the same place. Choose a different one.</p>`; return; }
  const w = $("when").value, at = parts(w === "now" || !$("time").value ? indiaNow() : $("time").value); st.arrive = w === "arrive";
  $("results").classList.add("busy"); if (!st.res) $("results").innerHTML = `<div class="wait"></div><p class="note">Checking buses, trains and metro…</p>`;
  let r; try { await need(packsFor(st.from, st.to)); if (me !== turn) return; st.epoch = EPOCH; r = await ask("plan", st.from, st.to, at.min, wday(at.day), { gap: gap(), free: $("stree").checked, only: $("only").value }, st.arrive); } catch (e) { if (me === turn) { $("results").classList.remove("busy"); $("results").innerHTML = `<p class="alert">Something went wrong while planning. Try again.</p>`; } console.error(e); return; }
  if (me !== turn) return; $("results").classList.remove("busy");
  st.day = at.day; st.res = r; if (!r.best) { $("results").innerHTML = `<p class="alert">${r.sea ? "Buses and trains can't reach these islands. You need a flight or a ship for this trip." : "No trip found in the next day for this pair. Try all transport, another time, or a bigger stop nearby."}</p>`; drawMap(true); return; }
  r.options.forEach((o, i) => o.id = i); st.open = r.best.id;
  store.set("recent", [[st.from, st.to], ...store.get("recent", []).filter(x => ok(x[0]) && ok(x[1]) && !(x[0].name === st.from.name && x[1].name === st.to.name))].slice(0, 5));
  drawRecent(); draw(); $("ed-from").textContent = st.from.name; $("ed-to").textContent = st.to.name; const a = document.activeElement, typing = a && a.closest("#form") && a.getAttribute("aria-expanded") === "true"; if (!typing) { if (a && a.closest("#form")) a.blur(); slimForm(true); } drawMap(true);
}
// On a phone the form folds into one line once there's an answer, so the trip is on screen straight away.
const phone = matchMedia("(max-width:860px)");
function slimForm(on) { document.body.classList.toggle("got", on); if (on && phone.matches && !$("view-plan").hidden) scrollTo(0, 0); if (map) map.invalidateSize(); }
$("edit").onclick = () => { slimForm(false); scrollTo(0, 0); $("to").focus({ preventScroll: true }); };

const label = l => l.mode === "metro" ? l.no : l.mode === "train" ? (l.c === 8 ? "MMTS " + l.no : /^Local/.test(l.no) ? l.no : "Train " + l.no) : l.mode === "ferry" ? "Ferry" : l.no ? "Bus " + l.no : l.cls;
const publicNames = o => { const n = o.legs.filter(l => l.pat).map(label); return n.length > 3 ? n.slice(0, 2).join(", then ") + ` and ${n.length - 2} more` : n.join(", then "); };
const when = t => clock(t) + (dayName(st.day, t) ? " " + dayName(st.day, t) : "");
function card(o) {
  const R = st.res, best = o === R.best, pub = o.legs.some(l => l.pat), pool = R.options, tags = [];
  if (best) tags.push(pub ? "Best way, by public transport" : o.direct === "walk" ? "Best way, just walk" : "Best available");
  if (o.min === Math.min(...pool.map(x => x.min))) tags.push("Fastest"); if (o.fare === Math.min(...pool.map(x => x.fare)) && o.direct !== "walk") tags.push("Cheapest");
  if (pub && !o.rideKm && !o.roadKm) tags.push("No ride needed"); if (pub && o.roadKm) tags.splice(1, 0, "Part by road"); if (tags.length > 2) tags.length = 2;
  const total = o.legs.reduce((s, l) => s + Math.sqrt(l.min + 4), 0), title = pub ? publicNames(o) : o.direct === "walk" ? "Walk all the way" : NAME[o.direct] + " all the way";
  return `<article class="opt${best ? " best" : ""}${st.open === o.id ? " open" : ""}"><button type="button" data-open="${o.id}" aria-expanded="${st.open === o.id}">
    ${tags.map((t, i) => `<span class="tag${best && !i ? "" : " t2"}">${t}</span>`).join("")}
    <div class="top"><b>${dur(o.min)}</b><span class="rs">${o.fare ? "about ₹" + o.fare.toLocaleString("en-IN") : "Free"}</span></div><div class="sub">${esc(title)}</div>
    <div class="sub">Leave ${when(o.start)}, reach ${when(o.arr)}${o.changes ? `, ${o.changes} change${o.changes > 1 ? "s" : ""}` : ""}</div>
    <div class="strip">${o.legs.map(l => `<i class="${l.mode}" style="flex:${Math.sqrt(l.min + 4) / total}">${Math.sqrt(l.min + 4) / total < .115 ? "" : { bus: "Bus", train: "Train", metro: "Metro", ferry: "Ferry", bike: "Bike", auto: "Auto", local: "Auto", cab: "Cab", road: "Road", walk: "Walk" }[l.mode] + (l.min < 60 ? " " + Math.max(1, Math.round(l.min)) : "")}</i>`).join("")}</div></button>${st.open === o.id ? detail(o) : ""}</article>`;
}
const ext = (href, text, cls = "") => `<a${cls ? ` class="${cls}"` : ""} href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}</a>`;
const gmaps = (a, b, mode) => "https://www.google.com/maps/dir/?" + new URLSearchParams({ api: 1, origin: a.join(","), destination: b.join(","), travelmode: mode });
function rideLinks(l) {
  const [a, b] = [l.a, l.b], q = o => new URLSearchParams(o).toString();
  const drop = `<button type="button" class="alt" data-copy="${esc(`${l.to} (${b[0].toFixed(5)}, ${b[1].toFixed(5)})`)}">Copy drop point</button>`, way = ext(gmaps(a, b, "driving"), "Show the way", "alt");
  if (!l.apps) return `<div class="street"><b>Ride apps don't usually run here</b><p>${l.mode === "cab" ? "Ask for a taxi at the bus stand, and agree on the fare first." : "Take a local auto from the stop or the main road. Agree on the fare first, or ask for a share auto, which costs less."}</p>${l.bus && l.bus.length ? `<p>A direct bus also runs: ${esc(l.bus.map(x => (x.no ? x.no + " at " : "") + clock(x.dep)).join(", "))}</p>` : ""}</div><div class="book">${way}${drop}</div>`;
  const uber = "https://m.uber.com/ul/?" + q({ action: "setPickup", "pickup[latitude]": a[0], "pickup[longitude]": a[1], "pickup[nickname]": l.from, "dropoff[latitude]": b[0], "dropoff[longitude]": b[1], "dropoff[nickname]": l.to });
  const ola = "https://book.olacabs.com/?" + q({ lat: a[0], lng: a[1], pickup_name: l.from, drop_lat: b[0], drop_lng: b[1], drop_name: l.to, category: { bike: "bike", auto: "auto", cab: "compact" }[l.mode], utm_source: "busdaari", dsw: "yes" });
  const play = "https://play.google.com/store/apps/details?id=com.rapido.passenger", rapido = !/Android/i.test(navigator.userAgent) ? "https://www.rapido.bike/" : window.self !== window.top ? play : "intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=com.rapido.passenger;S.browser_fallback_url=" + encodeURIComponent(play) + ";end";
  const has = c => l.apps.includes(c);
  return `<div class="book">${has("r") ? ext(rapido, "Rapido") : ""}${has("o") ? ext(ola, "Ola") : ""}${has("u") ? ext(uber, "Uber") : ""}${drop}</div>${has("u") ? "" : `<p>Drivers can be few in this town. If the app finds none, take a local auto.</p>`}`;
}
const BOOK = { ap: ["APSRTC", "https://www.apsrtconline.in/"], ts: ["TGSRTC", "https://www.tgsrtcbus.in/"], ka: ["KSRTC", "https://www.ksrtc.in/"], tn: ["TNSTC", "https://www.tnstc.in/"], kl: ["Kerala RTC", "https://www.keralartc.com/"], mh: ["MSRTC", "https://msrtc.maharashtra.gov.in/"], gj: ["GSRTC", "https://gsrtc.in/"], rj: ["RSRTC", "https://rsrtc.rajasthan.gov.in/"], up: ["UPSRTC", "https://www.upsrtc.com/"], br: ["BSRTC", "https://bsrtc.bihar.gov.in/"] };
const LIVE = { ap: "apsrtc", ts: "tgsrtc", ka: "bengaluru", dl: "delhi", gj: "ahmedabad", pb: "hr" };
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function detail(o) {
  const li = o.legs.map((l, n) => {
    let body;
    if (l.mode === "walk") body = `<h3>Walk ${dist(l.km)} to ${esc(l.to)}</h3><p>${dur(l.min)}. ${ext(gmaps(l.a, l.b, "walking"), "Walking directions")}</p>`;
    else if (l.mode === "road") { const h = ((l.dep % 1440) + 1440) % 1440, inr = x => "₹" + x.toLocaleString("en-IN"); body = `<h3>${NAME.road} to ${esc(l.to)}</h3><p>${dist(l.km)}, ${dur(l.min)}.</p><p>By bus: about ${inr(l.fare)}. By taxi: about ${inr(l.taxi)}.</p><div class="street"><b>We don't have timings for this part</b><p>Ask at the station or bus stand for the next bus or shared jeep. If none is running, take a taxi and agree on the fare first.</p>${h > 1260 || h < 330 ? `<p>Buses may not run at this hour, so plan for a taxi or wait until morning.</p>` : ""}</div><div class="book">${ext("https://www.google.com/search?" + new URLSearchParams({ q: `${l.from.replace(/ station$/, "")} to ${l.to} bus timings` }), "Find a bus", "alt")}${ext(gmaps(l.a, l.b, "driving"), "Show the way", "alt")}</div>`; }
    else if (!l.pat) body = `<h3>${NAME[l.mode]} to ${esc(l.to)}</h3><p>${dist(l.km)}, ${dur(l.min)}, about ₹${l.fare}. ${l.apps ? `${n ? "Book when you get down" : "Book at this time"} and allow ${Math.round(l.wait)} min for pickup.` : `Allow ${Math.round(l.wait)} min to find one.`}</p>${rideLinks(l)}`;
    else {
      const mid = l.path.length - 2, fare = l.sameToken ? "same token" : !l.fare ? "free on this bus type" : l.mode === "metro" ? "₹" + l.fare + " token" : "about ₹" + l.fare, live = [];
      if (l.mode === "bus") { const b = BOOK[l.pack], v = LIVE[l.pack]; if (b && ![0, 1, 10, 15].includes(l.c)) live.push(ext(b[1], b[0])); if (v) live.push(ext(`https://maps.reclaim.city/${v}/`, "Live buses")); }
      if (l.mode === "train") { live.push(ext("https://enquiry.indianrail.gov.in/mntes/", "Check running status")); if (l.c === 7) live.push(ext("https://www.irctc.co.in/", "Book on IRCTC")); }
      body = `<h3>Board at ${esc(S[l.from][0])}</h3><div class="nos"><span class="no ${l.mode}">${esc(l.no || l.cls)}</span>${l.no ? `<span class="no gh">${esc(l.cls)}</span>` : ""}</div>
        <p>Towards ${esc(l.to)}. Leaves ${when(l.dep)}, ${dur(l.min)}${mid > 0 ? `, ${mid} stop${mid > 1 ? "s" : ""} between` : ""}, ${fare}.</p><p class="off"><strong>Get down at ${esc(S[l.end][0])}</strong> <span>${when(l.arr)}</span></p>
        ${l.days !== 127 && l.mode === "train" ? `<p>Runs on ${DAYS.filter((_, i) => l.days >> i & 1).join(", ")}.</p>` : ""}${l.wait > 20 && n ? `<p>You wait about ${dur(l.wait)} here.</p>` : ""}
        ${(l.also && l.also.length) || live.length ? `<details class="extra"><summary>${l.also && l.also.length ? "Later ones and links" : "Links"}</summary>${l.also && l.also.length ? `<ul class="later">${l.also.map(x => `<li><b>${clock(x.dep)}</b>${x.no && l.mode !== "metro" ? " " + esc(x.no.split(" ")[0]) : ""}</li>`).join("")}</ul>` : ""}${live.length ? `<p class="links">${live.join("")}</p>` : ""}</details>` : ""}`;
    }
    return `<li><time>${clock(l.pat ? l.dep : l.ready)}</time><span class="dot k-${l.mode}"></span><div class="step">${body}</div></li>`;
  }).join("");
  return `<ol class="steps">${li}<li><time>${clock(o.arr)}</time><span class="dot k-end"></span><div class="step" style="padding:0"><h3>${esc(st.to.name)}</h3></div></li></ol><div class="acts">${o.legs.some(l => l.pat) ? ext(gmaps([st.from.lat, st.from.lon], [st.to.lat, st.to.lon], "transit"), "Compare on Google Maps", "act") : ""}<button type="button" class="act" data-share="${o.id}">Copy this plan</button><button type="button" class="act" data-keep="1">Save trip</button>${o.legs.some(l => l.pat) ? `<button type="button" class="act" data-report="${o.id}">Report a problem</button>` : ""}</div>`;
}
function tips() {
  const R = st.res, b = R.best, t = [], pub = b.legs.filter(l => l.pat), cab = R.options.find(o => o.direct === "cab"), d = ((b.start % 1440) + 1440) % 1440, money = n => "₹" + Math.round(n).toLocaleString("en-IN");
  if (!pub.length) return "";
  if (cab && cab.fare > b.fare) t.push(`You save about ${money(cab.fare - b.fare)} against a cab for the full trip.`);
  const rd = b.legs.filter(l => l.mode === "road"); if (rd.length) t.push(`The total counts a bus for the road part. A taxi there costs about ${money(rd.reduce((x, l) => x + l.taxi - l.fare, 0))} more.`);
  if (b.rideKm > 0) t.push(`Only ${dist(b.rideKm)} needs ${b.legs.some(l => l.mode === "local") ? "an auto" : "a booked ride"}. Public transport covers ${dist(b.pubKm)}.`);
  const alt = R.options.filter(o => o !== b && o.legs.some(l => l.pat) && o.fare < b.fare - Math.max(10, b.fare * .15)).sort((x, y) => x.fare - y.fare)[0]; if (alt) t.push(`Cheaper: ${publicNames(alt)} costs about ${money(b.fare - alt.fare)} less.`);
  const quick = R.options.filter(o => o !== b && o.legs.some(l => l.pat) && o.min < b.min - Math.max(8, b.min * .08)).sort((x, y) => x.min - y.min)[0]; if (quick) t.push(`Quicker once you start: ${publicNames(quick)} takes ${dur(b.min - quick.min)} less, leaving at ${when(quick.start)}.`);
  if (pub.some(l => l.c === 7)) t.push("For a reserved seat on an express train, book early. General tickets are sold on the UTS app and at the station.");
  if (b.changes && b.pubKm > 60) t.push("Long-distance buses and trains can run late. If a change is tight, note the next one listed at that stop.");
  if (pub.some(l => l.c < 2) && ((d > 465 && d < 615) || (d > 990 && d < 1170))) t.push("City buses are usually crowded around this time. Leave 10 to 15 minutes of slack.");
  if (pub.some(l => l.mode === "bus" && ["ap", "ts", "ka", "tn", "dl"].includes(l.pack) && ![4, 5].includes(l.c)) && !$("stree").checked) t.push("Some states let resident women travel free on ordinary state buses, with valid ID. Tick the box for free state buses to see it.");
  if (pub.some(l => l.c < 2) && b.pubKm < 40) t.push("Same trip every day? Ask for a monthly or student bus pass.");
  return `<div class="tips"><h2>Tips for this trip</h2><ul>${t.slice(0, 5).map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>`;
}
function draw() {
  const now = parts(indiaNow()), R = st.res, key = { best: "score", fast: "min", cheap: "fare", walk: "walkKm", early: "arr" }[st.sort], list = st.sort === "best" ? [R.best, ...R.options.filter(o => o !== R.best)] : [...R.options].sort((a, b) => a[key] - b[key]);
  $("results").innerHTML = `<div class="head"><h2>${list.length} way${list.length > 1 ? "s" : ""} to go</h2><label><span class="sr">Sort by</span><select id="sort"><option value="best">Best first</option><option value="early">Earliest arrival</option><option value="fast">Shortest trip</option><option value="cheap">Cheapest</option><option value="walk">Least walking</option></select></label></div>
    ${R.late ? `<p class="alert">Nothing arrives by that time. These are the closest options.</p>` : ""}${!R.transit && R.best.direct !== "walk" ? `<p class="alert">No bus, train or metro in our timetables fits this trip at this time, so these are ${R.best.direct === "road" ? "ways by road" : "autos and cabs"}.</p>` : ""}${st.arrive && !R.late && st.day * 1440 + R.best.start < now.day * 1440 + now.min - 2 ? `<p class="alert">To arrive by then you would have had to leave at ${when(R.best.start)}. Choose a later time.</p>` : ""}${R.transit && R.best.start - R.t > 90 && !st.arrive ? `<p class="alert">The best public transport leaves ${when(R.best.start)}, so there's a wait.</p>` : ""}
    ${list.map(card).join("")}${tips()}`; $("sort").value = st.sort;
}
const copy = async (btn, text) => { const was = btn.textContent; try { await navigator.clipboard.writeText(text); btn.textContent = "Copied"; } catch { btn.textContent = "Couldn't copy"; } setTimeout(() => btn.textContent = was, 1800); };
$("results").addEventListener("change", e => { if (e.target.id === "sort") { st.sort = e.target.value; draw(); $("sort").focus(); } });
$("results").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.open) { const i = +b.dataset.open; st.open = st.open === i ? null : i; draw(); drawMap(true); document.querySelector(`[data-open="${i}"]`)?.focus({ preventScroll: true }); }
  else if (b.dataset.copy) copy(b, b.dataset.copy);
  else if (b.dataset.keep) { savedBox.addTrip(st.from, st.to); b.textContent = "Saved"; }
  else if (b.dataset.report) BusApp.report && BusApp.report(planText(st.res.options[b.dataset.report]));
  else if (b.dataset.share) copy(b, planText(st.res.options[b.dataset.share])); });
const planText = o => `${st.from.name} to ${st.to.name}\n` + o.legs.map(l => `${when(l.pat ? l.dep : l.ready)}  ` + (l.pat ? `${label(l)}: ${S[l.from][0]} to ${S[l.end][0]}` : `${NAME[l.mode]} to ${l.to}, ${dist(l.km)}`)).join("\n") + `\n${when(o.arr)}  Arrive. ${dur(o.min)}, about ₹${o.fare}\nPlanned with Busdaari from published timetables, not live.`;

// ---- map ----
let map, layer, stopsLayer, netLayer; const COL = { walk: "#7f9aa0", bus: "#007c9c", train: "#6a3fd1", metro: "#c22260", ferry: "#0b8f6f", bike: "#f29a00", auto: "#f29a00", local: "#f29a00", road: "#f29a00", cab: "#f29a00" }, P = i => [S[i][1], S[i][2]];
function initMap() {
  if (!window.L) { document.querySelector(".mapwrap").innerHTML = `<p class="note" style="padding:20px">The map couldn't load. Trip planning still works.</p>`; return; }
  map = L.map("map", { zoomControl: false, preferCanvas: true, minZoom: 4 }).setView([22.3, 80.2], innerWidth < 600 ? 4 : 5); L.control.zoom({ position: "bottomright" }).addTo(map);
  const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, opacity: .55, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }); let good = false; tiles.on("tileload", () => good = true).on("tileerror", () => { if (!good) map.removeLayer(tiles); }); tiles.addTo(map);
  map.on("click", e => menu([e.latlng.lat, e.latlng.lng], "Point on map")); new ResizeObserver(() => map.invalidateSize()).observe($("map"));
}
function mapNetwork(net) {
  if (!map) return; if (!netLayer) { netLayer = L.layerGroup().addTo(map); netView(); } netLayer.clearLayers(); const seg = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([P(a[i]), P(a[i + 1])]); return o; }, line = (a, color, weight, opacity) => L.polyline(seg(a), { color, weight, opacity, interactive: false }).addTo(netLayer);
  line(net.roads, "#8fd6d3", 1.5, .75); line(net.rail, "#a48be0", 2, .7); for (const [k, a] of Object.entries(net.metro)) line(a, { "Red Line": "#e31e24", "Blue Line": "#0077ba", "Green Line": "#1a9c4b", "Yellow Line": "#e0b000", "Purple Line": "#7d3fa0", "Orange Line": "#f07c1d", "Pink Line": "#e86aa6", "Violet Line": "#5b3f99" }[k] || "#c22260", 3, .8); if (layer) layer.bringToFront(); if (stopsLayer) stopView();
}
let stopView = () => {};
function netView() {
  const lab = t => L.marker([t.lat, t.lon], { icon: L.divIcon({ className: "lab", html: esc(t.name), iconSize: null, iconAnchor: [-5, 7] }), interactive: false, keyboard: false }), tiers = [[0, 14], [6, 60], [8, 330], [10, 1200]].map(([z, n], i, a) => [z, L.layerGroup(), i ? a[i - 1][1] : 0, n]), far = []; let at = 0;
  for (const t of BIG) { if (at >= 1200) break; const z = at < 14 ? 0 : at < 60 ? 1 : at < 330 ? 2 : 3, gap = [2.2, 1.1, .4, .12][z]; if (far.some(q => Math.abs(q.lat - t.lat) < gap * .6 && Math.abs(q.lon - t.lon) < gap)) continue; far.push(t); at++; tiers[z][1].addLayer(lab(t)); }
  stopsLayer = L.layerGroup().addTo(map); layer = L.featureGroup().addTo(map);
  const view = stopView = () => { for (const [z, g] of tiers) map.getZoom() >= z ? g.addTo(map) : g.remove(); stopsLayer.clearLayers(); if (map.getZoom() < 13) return; const b = map.getBounds(); let n = 0;
    for (let i = 0; i < S.length && n < 700; i++) if (b.contains(P(i))) { n++; const m = modeOf([0, 6, 9][S[i][3]]); L.circleMarker(P(i), { radius: S[i][3] ? 7 : 4, color: COL[m], weight: 2, fillColor: "#fff", fillOpacity: 1, bubblingMouseEvents: false }).bindTooltip(esc(S[i][0])).on("click", () => menu(P(i), S[i][0], i)).addTo(stopsLayer); } layer.bringToFront(); };
  map.on("moveend", view); view();
}
function menu(p, name, id) {
  const d = document.createElement("div"); d.className = "menu"; d.innerHTML = `<b>${esc(name)}</b><button type="button">Start here</button><button type="button">Go here</button>${id === undefined ? "" : `<button type="button">Timings</button>`}`; const set = k => () => { map.closePopup(); setEnd(k, { name, lat: p[0], lon: p[1] }); }, b = d.querySelectorAll("button");
  b[0].onclick = set("from"); b[1].onclick = set("to"); if (b[2]) b[2].onclick = () => { map.closePopup(); setStop({ name, lat: p[0], lon: p[1] }); location.hash = "timings"; }; L.popup().setLatLng(p).setContent(d).openOn(map); $("maphint").hidden = true;
}
function drawMap(fit) {
  if (!map || !layer) return; layer.clearLayers(); const R = st.res, o = R && R.best && (R.options.find(x => x.id === st.open) || R.best);
  for (const l of o ? o.legs : []) { const pts = l.pat ? l.path.map(P) : [l.a, l.b]; if (l.pat) L.polyline(pts, { color: "#fff", weight: 10, interactive: false }).addTo(layer);
    L.polyline(pts, { color: COL[l.mode], weight: l.pat ? 6 : 5, dashArray: l.pat ? null : l.mode === "walk" ? "2 9" : "10 9", interactive: false }).addTo(layer);
    if (l.pat) for (const id of [l.from, l.end]) L.circleMarker(P(id), { radius: 6, color: "#063b48", weight: 3, fillColor: "#fff", fillOpacity: 1 }).bindTooltip(esc(S[id][0])).addTo(layer); }
  for (const p of [st.from, st.to].filter(Boolean)) L.circleMarker([p.lat, p.lon], { radius: 9, color: "#fff", weight: 3, fillColor: "#063b48", fillOpacity: 1 }).bindTooltip(esc(p.name.split(",")[0]), { permanent: true, direction: "top", className: "lab big", offset: [0, -9] }).addTo(layer);
  if (!fit) return; const b = layer.getBounds(); if (b.isValid()) map.fitBounds(b, { padding: [48, 48], maxZoom: st.from && st.to ? 15 : 13, animate: false }); else map.setView([22.3, 80.2], innerWidth < 600 ? 4 : 5, { animate: false });
}

// ---- timings ----
let stopId = -1, stopAt = null, more = 30, bturn = 0; combo("stop", () => stopAt ? stopAt.name : "", p => { setStop(p); drawBoard(); }, true);
function setStop(p) { stopAt = slim(p); more = 30; $("stop").value = p.name; store.set("stop3", stopAt); }
const findStop = p => { let b = -1, m = 1e9; for (let i = 0; i < S.length; i++) { const d = Math.hypot(S[i][1] - p.lat, S[i][2] - p.lon) + (S[i][0] === p.name ? 0 : .01); if (d < m) { m = d; b = i; } } return m < .03 ? b : -1; };
async function drawBoard() {
  if (!ask || !META) return; if (!stopAt) { $("b-note").textContent = "Pick a stop or station to see what leaves next."; return; } const me = ++bturn; await need(["rail", ...around(stopAt)].slice(0, 4)); if (me !== bturn) return; stopId = findStop(stopAt); if (stopId < 0) { $("b-note").textContent = "Nothing in our timetables leaves here in the next 24 hours for this choice."; $("b-list").innerHTML = $("b-near").innerHTML = ""; return; } if (!$("btime").value) $("btime").value = indiaNow(); const at = parts($("btime").value), list = await ask("board", stopId, at.min, wday(at.day), $("bmode").value, more); if (me !== bturn) return;
  $("b-note").textContent = list.length ? "Timetable times, not live. Buses often reach stops along the way a few minutes off." : "Nothing in our timetables leaves here in the next 24 hours for this choice.";
  $("b-list").innerHTML = list.slice(0, more).map(x => { const m = modeOf(x.c), w = x.dep - at.min, day = dayName(at.day, x.dep); return `<div class="dep"><b>${clock(x.dep)}</b><span>${esc(x.to)}<small><span class="no ${m}" style="font-size:14px">${esc(x.no || x.cls)}</span> ${x.no ? esc(x.cls) : ""}</small></span><span class="r">${w < 60 ? w < 1 ? "now" : "in " + Math.round(w) + " min" : esc(day)}</span></div>`; }).join("");
  const c = S.map((s, i) => [i, Math.hypot(s[1] - S[stopId][1], (s[2] - S[stopId][2]) * .96) * 111]).filter(x => x[0] !== stopId && x[1] < 1.2).sort((a, b) => (S[b[0]][3] > 0) - (S[a[0]][3] > 0) || a[1] - b[1]).slice(0, 6);
  $("b-near").innerHTML = (list.length > more ? `<button type="button" class="act" id="b-more">Show more</button>` : "") + (c.length ? `<span>Nearby:</span>` + c.map(x => `<button type="button" class="mini" data-s="${x[0]}">${esc(S[x[0]][0])}</button>`).join("") : "");
}
$("btime").onchange = $("bmode").onchange = () => { more = 30; drawBoard(); };
$("b-near").onclick = e => { if (e.target.id === "b-more") { more += 60; drawBoard(); } else if (e.target.dataset.s) { const s = S[+e.target.dataset.s]; setStop({ name: s[0], lat: s[1], lon: s[2] }); drawBoard(); } };

// ---- routes ----
let rturn = 0, rtimer;
async function drawRoutes() {
  if (!ask || !META) return; const me = ++rturn, q = $("rq").value.trim(), pk = $("rstate").value; await need([pk]); if (me !== rturn) return; const r = await ask("routes", q, 60, pk); if (me !== rturn) return; const lo = q.toLowerCase(), m = s => q.length > 2 && s.toLowerCase().includes(lo) ? `<mark>${esc(s)}</mark>` : esc(s);
  $("r-count").textContent = r.total ? `${r.total.toLocaleString("en-IN")} routes${r.total > 60 ? ", first 60 shown" : ""}. Open one for its stops and times.` : "No route matches that. Try a number or a bigger place nearby.";
  $("r-list").innerHTML = r.list.map(g => `<details class="rt"><summary><span class="no ${modeOf(g.c)}">${esc(g.no.split(" ")[0] === g.no || g.c === 9 ? g.no : g.no.split(" ")[0])}</span><span>${m(g.a)} to ${m(g.b)}</span><small>${g.trips} a day</small></summary><p class="times">From ${esc(g.stops[0])}: ${g.dep.slice(0, 24).map(clock).join(", ")}${g.dep.length > 24 ? " and more" : ""}</p><ol>${g.stops.map((s, i) => `<li>${m(s)}${i ? ` <small>+${g.mins[i]} min</small>` : ""}</li>`).join("")}</ol></details>`).join("");
}
$("rstate").onchange = () => { store.set("rstate", $("rstate").value); drawRoutes(); };
$("rq").oninput = () => { clearTimeout(rtimer); rtimer = setTimeout(drawRoutes, 200); };

// ---- views ----
function show() {
  const h = location.hash.slice(1), first = !h && self.BUSDAARI && BUSDAARI.firebase && !store.get("seen", 0), v = first ? "account" : ["timings", "routes", "account", "privacy"].includes(h) ? h : "plan"; document.body.classList.toggle("first", !!first); for (const x of ["plan", "timings", "routes", "account", "privacy"]) $("view-" + x).hidden = x !== v;
  document.querySelectorAll("nav a").forEach(a => { const on = a.hash === "#" + v; a.classList.toggle("on", on); on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); });
  if (v === "timings") drawBoard(); if (v === "routes") drawRoutes(); if (v === "plan" && st.res && st.epoch !== EPOCH) run(); else if (v === "plan" && map) { map.invalidateSize(); drawMap(true); } scrollTo(0, 0);
}
addEventListener("hashchange", show);
if (["bike", "auto", "cab"].includes(saved.gap)) $("gap-" + saved.gap).checked = true; $("stree").checked = !!saved.stree;
$("btime").value = indiaNow(); welcome();
try { initMap(); } catch (e) { console.warn("map", e); map = null; }
show();
start().then(r => {
  addPlaces(r); $("load").hidden = true; const b = r.built; $("feed").textContent = new Date(`${b.slice(0, 4)}-${b.slice(4, 6)}-${b.slice(6)}T00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  try { netLayer = map && L.layerGroup().addTo(map); if (map) netView(); } catch (e) { console.warn("map", e); }
  stopAt = clean(store.get("stop3", null)); if (stopAt) $("stop").value = stopAt.name;
  const names = Object.entries(r.packs).sort((a, b) => a[1][0].localeCompare(b[1][0])); $("rstate").innerHTML = names.map(([k, v]) => `<option value="${k}">${esc(v[0])}</option>`).join(""); const last = store.get("rstate", null) || store.get("packs", []).filter(x => x !== "rail")[0]; $("rstate").value = r.packs[last] ? last : "rail";
  // Have the likely timetables ready before they're asked for.
  if (!(navigator.connection && navigator.connection.saveData)) setTimeout(() => { if (!LOADED.length) need(["rail", ...store.get("packs", []).filter(x => x !== "rail" && r.packs[x]).slice(0, 2)]).catch(() => {}); }, 600);
  drawRecent(); run(); show();
}).catch(e => { console.error(e); $("loadtext").textContent = "The timetables couldn't load. Check your connection and reload the page."; $("results").innerHTML = ""; });
}
