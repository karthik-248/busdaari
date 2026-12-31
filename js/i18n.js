// The interface in other Indian languages. Text is matched after it is drawn, so the rest of the code stays in English. Place names stay as published.
// js/lang/<code>.js holds t: whole phrases, and p: sentences with gaps, in the order used below.
{
const FONT = { hi: "Devanagari", mr: "Devanagari", ta: "Tamil", kn: "Kannada", ml: "Malayalam", bn: "Bangla", gu: "Gujarati" };
let code = "en"; try { code = JSON.parse(localStorage.getItem("busdaari-lang") || '"en"'); } catch { code = localStorage.getItem("busdaari-lang"); } if (code !== "te" && !FONT[code]) code = "en";
const pick = document.getElementById("lang"); pick.value = code; pick.onchange = () => { try { localStorage.setItem("busdaari-lang", JSON.stringify(pick.value)); } catch {} location.reload(); };
if (code !== "en") {
  document.documentElement.lang = code; document.documentElement.classList.add("wait-lang");
  if (FONT[code]) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = `https://fonts.googleapis.com/css2?family=Anek+${FONT[code]}:wght@400;500;600;700;800&display=swap`; document.head.append(l); document.documentElement.style.setProperty("--script", `"Anek ${FONT[code]}"`); }
  const s = document.createElement("script"); s.src = `js/lang/${code}.js`; s.onload = () => { try { go(self.LANG); } finally { document.documentElement.classList.remove("wait-lang"); } }; s.onerror = () => document.documentElement.classList.remove("wait-lang"); document.head.append(s);
}
function rules(T, P) {
  const f = (i, ...a) => P[i].replace(/\{(\d)\}/g, (_, n) => a[n - 1]), t = x => T[x] || x, dash = x => x.replace(/ at /g, " – ");
  const D = s => s.replace(/(\d+) h\b/g, "$1 " + P[20]).replace(/(\d+) min\b/g, "$1 " + P[21]).replace(/\btomorrow\b/g, P[22]);
  return [
    [/^(\d+) ways? to go$/, m => f(0, m[1])], [/^Leave (.+), reach (.+?)(?:, (\d+) changes?)?$/, m => f(1, D(m[1]), D(m[2])) + (m[3] ? ", " + f(2, m[3]) : "")], [/^about (₹[\d,]+)$/, m => f(3, m[1])],
    [/^(?:\d+ h)?(?: ?\d+ min)?\.?$/, m => D(m[0])], [/^(Bus|Train|Metro|Walk|Bike|Auto|Cab|Ferry) (\d+)$/, m => t(m[1]) + " " + m[2]], [/^Walk (.+?) to (.+)$/, m => f(4, m[1], m[2])],
    [/^(Bike taxi|Local auto|Local bus or taxi|Auto|Cab) all the way$/, m => f(6, t(m[1]))], [/^(Bike taxi|Local auto|Local bus or taxi|Auto|Cab) to (.+)$/, m => f(5, t(m[1]), m[2])], [/^Board at (.+)$/, m => f(7, m[1])], [/^Get down at (.+)$/, m => f(8, m[1])],
    [/^Towards (.+)\. Leaves (.+?), (\d.*?(?:h|min))(?:, (\d+) stops? between)?, (?:about )?(.+)\.$/, m => f(9, m[1], D(m[2]), D(m[3])) + (m[4] ? ", " + f(10, m[4]) : "") + ", " + m[5].replace("free on this bus type", "₹0").replace(" token", "")],
    [/^(.+), (.*(?:min|h)), about (₹[\d,]+)\. Allow (\d+) min to find one\.$/, m => `${m[1]}, ${D(m[2])}, ${f(3, m[3])}. ${f(11, m[4])}.`], [/^(.+), (.*(?:min|h)), about (₹[\d,]+)\. (?:Book at this time|Book when you get down) and allow (\d+) min for pickup\.$/, m => `${m[1]}, ${D(m[2])}, ${f(3, m[3])}. ${f(12, m[4])}.`],
    [/^You wait about (.+) here\.$/, m => f(13, D(m[1]))], [/^in (\d+) min$/, m => f(14, m[1])], [/^(\d+) a day$/, m => f(15, m[1])], [/^You save about (₹[\d,]+) against a cab for the full trip\.$/, m => f(16, m[1])], [/^Only (.+) needs (?:an auto|a booked ride)\. Public transport covers (.+)\.$/, m => f(17, m[1], m[2])],
    [/^Loading timetables, (\d+)%$/, m => f(18, m[1])], [/^A direct bus also runs: (.+)$/, m => f(19, dash(m[1]))], [/^(Town|Station|Metro|Bus stop), (.+)$/, m => m[0]], [/^To (Home|College or work)$/, m => "→ " + t(m[1])]
  ];
}
function go({ t: T, p, r }) {
  const U = { te: ["గం", "నిమి"] }[code] || [p && p[20], p && p[21]], H = s => s.replace(/(\d+) h\b/g, "$1 " + U[0]).replace(/(\d+) min\b/g, "$1 " + U[1]), tt = x => T[x] || x;
  const R = [[/^By bus: about (₹[\d,]+)\. By taxi: about (₹[\d,]+)\.$/, m => `${tt("By bus")}: ~${m[1]}. ${tt("By taxi")}: ~${m[2]}.`], [/^([\d.]+ k?m), (\d[\dhmin ]*)\.$/, m => `${m[1]}, ${H(m[2])}.`], [/^The total counts a bus for the road part\. A taxi there costs about (₹[\d,]+) more\.$/, m => tt("The total counts a bus for the road part. A taxi there costs about {1} more.").replace("{1}", m[1])], [/^(Local bus or taxi|Bike taxi|Local auto|Auto|Cab) to (.+)$/, m => p ? p[5].replace("{1}", tt(m[1])).replace("{2}", m[2]) : `${m[2]} వరకు ${tt(m[1])}`], ...(r || rules(T, p))], conv = s => { const k = s.trim(); if (!k) return null; let v = T[k]; if (!v) for (const [x, f] of R) { const m = x.exec(k); if (m) { v = f(m); break; } } return v && v !== k ? s.replace(k, () => v) : null; };
  const skip = "#from-list,#to-list,#stop-list,#s-home-list,#s-work-list,#lang,#rstate,pre,.leaflet-container .lab";
  const walk = n => {
    if (n.nodeType === 3) { if (n.parentElement && !n.parentElement.closest(skip)) { const v = conv(n.data); if (v !== null) n.data = v; } return; }
    if (n.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(n.tagName)) return; if (n.placeholder && T[n.placeholder]) n.placeholder = T[n.placeholder]; for (const c of n.childNodes) walk(c);
  };
  walk(document.body); new MutationObserver(ms => { for (const m of ms) { if (m.type === "characterData") walk(m.target); else m.addedNodes.forEach(walk); } }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
}
