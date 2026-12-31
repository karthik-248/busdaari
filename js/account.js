// Sign-in, saved places and trips, and problem reports. Works on this device alone until someone signs in.
const $ = id => document.getElementById(id), C = self.BUSDAARI, V = "https://www.gstatic.com/firebasejs/13.5.1/";
let A, F, auth, db, user = null, mode = "in", pushing;
const App = self.BusApp, tell = (t, bad) => { $("a-msg").textContent = t || ""; $("a-msg").classList.toggle("bad", !!bad); };
const WHY = { "auth/invalid-credential": "That email and password don't match.", "auth/wrong-password": "That email and password don't match.", "auth/user-not-found": "That email and password don't match.", "auth/email-already-in-use": "There's already an account with this email. Sign in instead.", "auth/weak-password": "Use at least 8 characters for the password.", "auth/password-does-not-meet-requirements": "That password is too simple. Make it longer or mix in numbers.", "auth/invalid-email": "Check the email address.", "auth/too-many-requests": "Too many tries. Wait a few minutes and try again.", "auth/network-request-failed": "No connection. Check your internet and try again.", "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups and try again.", "auth/requires-recent-login": "For safety, sign out, sign in again, then delete the account.", "auth/unauthorized-domain": "This sign-in isn't set up for this web address yet.", "auth/invalid-phone-number": "Check the mobile number. It should have 10 digits.", "auth/invalid-verification-code": "That code isn't right. Check the SMS and try again.", "auth/code-expired": "That code has expired. Send a new one.", "auth/account-exists-with-different-credential": "You already have an account with this email. Sign in the way you did before.", "auth/operation-not-allowed": "This way to sign in isn't switched on yet." };
const fail = e => { if (["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(e.code)) return tell(""); console.error(e); tell(WHY[e.code] || "That didn't work. Try again.", true); };
const busy = async (btn, f) => { btn.disabled = true; try { await f(); } catch (e) { fail(e); } finally { btn.disabled = false; } };

function setMode(m) {
  mode = m; const t = { in: ["Sign in", "Sign in"], up: ["Create your account", "Create account"], reset: ["Reset your password", "Send reset link"] }[m];
  $("a-title").textContent = t[0]; $("a-go").textContent = t[1]; $("a-pass-row").hidden = m === "reset"; $("a-pass").required = m !== "reset"; $("a-pass").autocomplete = m === "up" ? "new-password" : "current-password"; $("a-hint").hidden = m !== "up";
  $("a-ways").hidden = $("a-or").hidden = m === "reset"; $("a-swap").textContent = m === "in" ? "Create an account" : "I already have an account"; $("a-forgot").hidden = m !== "in"; tell("");
}
$("a-swap").onclick = () => setMode(mode === "in" ? "up" : "in"); $("a-forgot").onclick = () => setMode("reset");
$("a-show").onclick = () => { const on = $("a-pass").type === "password"; $("a-pass").type = on ? "text" : "password"; $("a-show").textContent = on ? "Hide" : "Show"; };
$("a-form").onsubmit = e => { e.preventDefault(); if (!auth) return; const mail = $("a-mail").value.trim(), pass = $("a-pass").value;
  busy($("a-go"), async () => {
    if (mode === "reset") { try { await A.sendPasswordResetEmail(auth, mail); } catch (e) { if (e.code !== "auth/user-not-found") throw e; } return tell("If that email has an account, a reset link is on its way. Check spam too."); }
    if (mode === "up") { if (pass.length < 8) return tell(WHY["auth/weak-password"], true); const r = await A.createUserWithEmailAndPassword(auth, mail, pass); A.sendEmailVerification(r.user).catch(() => {}); } else await A.signInWithEmailAndPassword(auth, mail, pass);
    $("a-pass").value = ""; }); };
$("a-google").onclick = () => auth && busy($("a-google"), () => A.signInWithPopup(auth, new A.GoogleAuthProvider()));
// Phone and Apple need paid accounts (see README). They appear once switched on in config.js.
const L = C.login || {}; $("a-apple").hidden = !L.apple; $("a-phone").hidden = !L.phone;
$("a-apple").onclick = () => auth && busy($("a-apple"), () => { const p = new A.OAuthProvider("apple.com"); p.addScope("email"); p.addScope("name"); return A.signInWithPopup(auth, p); });
let sent = null, robot = null; const phoneForm = on => { $("p-form").hidden = !on; for (const k of ["a-ways", "a-or", "a-form"]) $(k).hidden = on; $("a-swap").parentElement.hidden = on; sent = null; $("p-num-row").hidden = false; $("p-code-row").hidden = true; $("p-code").value = ""; $("p-go").textContent = "Send code"; tell(""); if (on) $("p-num").focus(); };
$("a-phone").onclick = () => phoneForm(true); $("p-back").onclick = () => phoneForm(false);
$("p-form").onsubmit = e => { e.preventDefault(); if (!auth) return; busy($("p-go"), async () => {
  if (sent) { await sent.confirm($("p-code").value.trim()); return phoneForm(false); }
  const n = $("p-num").value.replace(/\D/g, "").replace(/^(0|91)(?=\d{10}$)/, ""); if (!/^[6-9]\d{9}$/.test(n)) return tell(WHY["auth/invalid-phone-number"], true);
  robot ??= new A.RecaptchaVerifier(auth, "p-go", { size: "invisible" });
  try { sent = await A.signInWithPhoneNumber(auth, "+91" + n, robot); } catch (x) { robot.clear(); robot = null; throw x; }
  $("p-num-row").hidden = true; $("p-code-row").hidden = false; $("p-go").textContent = "Sign in"; $("p-code").focus(); tell("We sent a 6-digit code to +91 " + n + "."); }); };
$("a-skip").onclick = () => App.enter();
// ---- keep it on the phone ----
let ask = null; const app = matchMedia("(display-mode: standalone)").matches || navigator.standalone || document.referrer.startsWith("android-app://"), ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
if (!app && ios) { $("a-get").hidden = $("get-ios").hidden = false; }
addEventListener("beforeinstallprompt", e => { e.preventDefault(); ask = e; if (!app) $("a-get").hidden = $("get-go").hidden = false; }); addEventListener("appinstalled", () => $("a-get").hidden = true);
$("get-go").onclick = async () => { if (!ask) return; ask.prompt(); await ask.userChoice; ask = null; $("get-go").hidden = true; };
$("a-out").onclick = () => busy($("a-out"), async () => { clearTimeout(pushing); if (dirty) await push(); await A.signOut(auth); App.saved.replace({ home: null, work: null, trips: [] }); });
$("a-del").onclick = () => { $("a-sure").hidden = false; $("a-yes").focus(); }; $("a-no").onclick = () => $("a-sure").hidden = true;
$("a-yes").onclick = () => busy($("a-yes"), async () => { const last = Date.parse(user.metadata.lastSignInTime); if (Date.now() - last > 4 * 6e4) throw { code: "auth/requires-recent-login" };
  clearTimeout(pushing); dirty = false; await F.deleteDoc(F.doc(db, "users", user.uid)); await A.deleteUser(user); App.saved.replace({ home: null, work: null, trips: [] }); $("a-sure").hidden = true; tell("Your account and saved data are deleted."); });

// ---- saved places and trips ----
let dirty = false;
const same = (a, b) => a.from.name === b.from.name && a.to.name === b.to.name;
async function push() { if (!user) return; const s = App.saved.get(); await F.setDoc(F.doc(db, "users", user.uid), { home: s.home || null, work: s.work || null, trips: s.trips.slice(0, 20), updated: F.serverTimestamp() }); dirty = false; }
App.saved.onchange = () => { list(); if (!user) return; dirty = true; clearTimeout(pushing); pushing = setTimeout(() => push().catch(() => tell("Saved on this device. It will sync when you're back online.")), 800); };
async function pull() {
  const snap = await F.getDoc(F.doc(db, "users", user.uid)), c = snap.exists() ? snap.data() : {}, l = App.saved.get(), trips = [...(c.trips || []), ...l.trips].filter((t, i, a) => a.findIndex(u => same(u, t)) === i).slice(0, 20);
  App.saved.replace({ home: c.home || l.home || null, work: c.work || l.work || null, trips }); await push();
}
function list() {
  const s = App.saved.get(); for (const k of ["home", "work"]) { $("s-" + k).value = s[k] ? s[k].name : ""; $("s-" + k + "-x").hidden = !s[k]; }
  const ul = $("s-trips"); ul.textContent = ""; $("s-none").hidden = s.trips.length > 0;
  s.trips.forEach((t, i) => { const li = document.createElement("li"), go = document.createElement("button"), x = document.createElement("button"); go.type = x.type = "button"; go.className = "trip"; go.textContent = `${t.from.name} → ${t.to.name}`; go.onclick = () => App.open(t); x.className = "mini"; x.textContent = "Remove"; x.onclick = () => App.saved.dropTrip(i); li.append(go, x); ul.append(li); });
}
for (const k of ["home", "work"]) $("s-" + k + "-x").onclick = () => App.saved.set(k, null);

function show() {
  $("a-in").hidden = !!user || !C.firebase; $("a-off").hidden = !!C.firebase; $("a-user").hidden = !user; $("nav-account").textContent = user ? "Account" : C.firebase ? "Sign in" : "Saved";
  if (user) $("a-who").textContent = [user.displayName, user.email || user.phoneNumber].filter(Boolean).join(", ") || "your account"; list();
}

// ---- reports ----
const dlg = $("report"); let trip = "";
App.report = text => { trip = text.slice(0, 1500); $("rp-trip").textContent = trip; $("rp-text").value = ""; $("rp-msg").textContent = ""; $("rp-send").hidden = !user; $("rp-sign").hidden = !!user || !C.firebase; dlg.showModal(); };
$("rp-close").onclick = () => dlg.close(); $("rp-sign").onclick = () => { dlg.close(); location.hash = "account"; };
$("rp-git").onclick = () => { const k = $("rp-kind"), q = new URLSearchParams({ title: k.selectedOptions[0].dataset.en, body: `${$("rp-text").value}\n\nTrip:\n${trip}` }); $("rp-git").href = `https://github.com/${C.repo}/issues/new?${q}`; };
$("rp-form").onsubmit = async e => { e.preventDefault(); if (!user) return; $("rp-send").disabled = true;
  try { await F.addDoc(F.collection(db, "reports"), { kind: $("rp-kind").value, text: $("rp-text").value.trim().slice(0, 600), trip, created: F.serverTimestamp() }); $("rp-msg").textContent = "Thank you. Your report was sent."; $("rp-send").hidden = true; } catch (err) { console.error(err); $("rp-msg").textContent = "Couldn't send it. Check your internet and try again."; } $("rp-send").disabled = false; };

setMode("in"); show();
if (C.firebase) {
  try {
    const [a, b, c] = await Promise.all(["firebase-app.js", "firebase-auth.js", "firebase-firestore.js"].map(f => import(V + f))); A = b; F = c;
    const app = a.initializeApp(C.firebase); auth = A.getAuth(app); db = F.getFirestore(app); auth.useDeviceLanguage();
    A.onAuthStateChanged(auth, async u => { user = u; show(); if (u) { App.enter(); tell(""); try { await pull(); } catch (e) { console.error(e); tell("Signed in. Your saved trips will sync when the connection is back."); } } });
  } catch (e) { console.warn("Accounts unavailable", e); tell("Sign-in needs an internet connection. Everything else still works.", true); }
}
