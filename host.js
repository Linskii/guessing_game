import { change, endGame } from "./db.js";
import { list, potTotal, contenders, toCall, pots, payout, returnStake, revealed } from "./logic.js";
import { QUESTIONS as R } from "./questions.js";
import { esc, num } from "./util.js";

const N = R.length, LABELS = ["Hinweis 1", "Hinweis 2", "Lösung"];

export function hostView(root, session, leave) {
  const { key } = session;
  root.innerHTML = `<div class="host">
<header><h1>Duell um die Geld</h1><div class="prog" id="prog"></div></header>
<nav class="chips" id="chips" aria-label="Fragen"></nav>
<div class="cols">
  <div><main class="card" id="card"></main>
    <div class="nav"><button class="btn prev" id="prev">Zurück</button><button class="btn nxt" id="next">Nächste Frage</button></div></div>
  <aside><div class="card bank"><div id="players"></div>
    <div class="tools"><button class="lnk" data-a="leave">Verlassen</button><button class="lnk" data-a="end">Spiel beenden</button></div></div></aside>
</div>
<footer class="bar"><div><b id="pot"></b><span id="who"></span></div><button class="btn pay" data-a="pay" id="pay">Auszahlen</button></footer>
<dialog id="sheet"></dialog></div>`;
  const $ = x => root.querySelector("#" + x);

  let g, sheet = null;

  // ---- Questions
  let flipped = -1, drawn = "";

  function step(k, r, lv) {
    const open = lv > k, next = lv === k;
    const cls = ["step", k === 2 && "ans", !open && "hid", next && "next", open && flipped === k && "fx"].filter(Boolean).join(" ");
    const note = open && k === 2 && r.n ? `<span class="note">${esc(r.n)}</span>` : "";
    return `<button class="${cls}" data-k="${k}"${open || next ? "" : " disabled"}><span class="k">${LABELS[k]}</span>
<span class="t">${open ? esc([r.h1, r.h2, r.a][k]) : next ? LABELS[k] + " aufdecken" : "noch verdeckt"}</span>${note}</button>`;
  }
  const round = (n, lv) => `<div class="bet${lv === n - 1 ? " on" : ""}">Setzrunde ${n}</div>`;

  function drawQuestion() {
    const i = g.q || 0, r = R[i], lv = revealed(g), now = JSON.stringify([i, g.lv]);
    if (now === drawn) return;
    drawn = now;
    $("chips").innerHTML = R.map((_, j) => `<button class="chip${j === i ? " cur" : revealed(g, j) === 3 ? " done" : ""}" data-j="${j}" aria-label="Frage ${j + 1}">${j + 1}</button>`).join("");
    $("card").innerHTML = `<p class="q">${esc(r.q)}</p>${round(1, lv)}${step(0, r, lv)}${round(2, lv)}${step(1, r, lv)}${round(3, lv)}${step(2, r, lv)}${round(4, lv)}
<div class="tools"><button class="lnk" id="undo"${lv ? "" : " disabled"}>Letzten Schritt zudecken</button></div>`;
    $("prog").textContent = `${R.filter((_, j) => revealed(g, j) === 3).length} von ${N} gespielt`;
    $("prev").disabled = i === 0;
    $("next").disabled = i === N - 1;
    const nav = $("chips"), cur = nav.querySelector(".cur");
    nav.scrollLeft = cur.offsetLeft - nav.offsetLeft - nav.clientWidth / 2 + 22;
    flipped = -1;
  }
  const setStep = n => { const q = g.q || 0; change(key, s => { (s.lv ||= {})["q" + q] = n; }); };
  const reveal = () => { const n = revealed(g); if (n < 3) { flipped = n; setStep(n + 1); } };
  const go = j => { if (R[j]) { change(key, s => { s.q = j; }); scrollTo(0, 0); } };

  $("card").onclick = e => {
    const b = e.target.closest("button");
    if (b?.id === "undo") setStep(revealed(g) - 1);
    else if (b && +b.dataset.k === revealed(g)) reveal();
  };
  $("chips").onclick = e => { const b = e.target.closest(".chip"); if (b) go(+b.dataset.j); };
  $("prev").onclick = () => go((g.q || 0) - 1);
  $("next").onclick = () => go((g.q || 0) + 1);
  const keys = e => {
    if ($("sheet").open || e.target.closest?.("button,input")) return;
    if (e.key === " ") { e.preventDefault(); reveal(); }
    if (e.key === "ArrowRight") go((g.q || 0) + 1);
    if (e.key === "ArrowLeft") go((g.q || 0) - 1);
  };
  addEventListener("keydown", keys);

  // ---- Money
  function status(p) {
    if (p.folded) return "raus";
    if (!p.money) return p.in ? "all-in" : "pleite";
    const open = toCall(g, p.id);
    return open ? `${num(open)} offen` : p.in ? "dabei" : "";
  }

  function drawMoney() {
    const ps = list(g), c = contenders(g), total = potTotal(g);
    $("players").innerHTML = ps.map(p => `<button class="row${p.folded ? " out" : ""}" data-p="${p.id}">
<span>${esc(p.name)}</span><em>${status(p)}</em><b>${num(p.money)}</b></button>`).join("") || `<p class="empty">Noch niemand da. Das Spiel steht jetzt auf der Startseite.</p>`;
    $("pot").textContent = "Pott " + num(total);
    $("who").textContent = !total ? (g.last || "") : c.length === 2 ? `Duell: ${c[0].name} gegen ${c[1].name}` : c.length === 1 ? `Nur noch ${c[0].name}` : `${c.length} im Spiel`;
    $("pay").disabled = !total;
  }

  const name = x => esc(g.players[x].name);
  function drawSheet() {
    if (!sheet || (sheet.p && !g.players[sheet.p]) || (sheet.picks && !potTotal(g))) { sheet = null; return $("sheet").close(); }
    if (sheet.p) {
      const p = g.players[sheet.p], row = s => [5, 25, 100, 500].map(v => `<button data-m="${s * v}"${s < 0 && v > p.money ? " disabled" : ""}>${s < 0 ? "−" : "+"}${v}</button>`).join("");
      $("sheet").innerHTML = `<h2>${name(sheet.p)} <b>${num(p.money)}</b></h2><div class="grid">${row(1)}${row(-1)}</div>
${p.in ? `<button class="wide" data-a="back">Einsatz zurückgeben (${num(p.in)})</button>` : `<button class="wide" data-a="kick">Aus dem Spiel entfernen</button>`}
<button class="wide" data-a="fold">${p.folded ? "Wieder reinholen" : "Passen lassen"}</button>
<button class="wide main" data-a="close">Fertig</button>`;
    } else {
      const ps = pots(g), seen = JSON.stringify(ps);
      if (sheet.seen !== seen) sheet = { seen, picks: ps.map(p => p.ids.length === 1 ? p.ids : []) };
      const late = contenders(g).filter(p => toCall(g, p.id));
      $("sheet").innerHTML = `<h2>Wer gewinnt?</h2>
${late.length ? `<p class="warn">Noch nicht mitgegangen: ${late.map(p => `${esc(p.name)} (${num(toCall(g, p.id))})`).join(", ")}</p>` : ""}
${ps.map((p, i) => p.ids.length === 1 && i ? `<p class="backto">${num(p.amount)} zurück an ${name(p.ids[0])}</p>` :
        `<h3>${i ? "Side-Pot" : "Pott"} ${num(p.amount)}</h3><div class="picks">${p.ids.map(x => `<button data-i="${i}" data-w="${x}" aria-pressed="${sheet.picks[i].includes(x)}">${name(x)}</button>`).join("")}</div>`).join("")}
<button class="wide main" data-a="payout"${sheet.picks.every(x => x.length) ? "" : " disabled"}>Auszahlen</button>
<button class="wide" data-a="close">Abbrechen</button>`;
    }
    if (!$("sheet").open) $("sheet").showModal();
  }

  function pick(i, w) {
    const ps = JSON.parse(sheet.seen), cur = sheet.picks[i];
    sheet.picks[i] = cur.includes(w) ? cur.filter(x => x !== w) : [...cur, w];
    // The best guess also takes every later side pot it is part of.
    for (let j = i + 1; j < ps.length; j++) if (ps[j].ids.length > 1) sheet.picks[j] = sheet.picks[i].filter(x => ps[j].ids.includes(x));
  }

  $("sheet").onclose = () => sheet = null;
  root.querySelector(".host").onclick = e => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    const { a, p, m, w, i } = b.dataset, who = sheet?.p;
    if (p) sheet = { p };
    else if (w) pick(+i, w);
    else if (m) change(key, s => { const x = s.players[who]; x.money = Math.max(0, x.money + +m); });
    else if (a === "pay") sheet = { picks: [] };
    else if (a === "payout") { const { picks, seen } = sheet; sheet = null; change(key, s => payout(s, picks, seen)); }
    else if (a === "back") change(key, s => returnStake(s, who));
    else if (a === "fold") change(key, s => { s.players[who].folded = !s.players[who].folded; });
    else if (a === "kick") { if (confirm("Wirklich entfernen?")) change(key, s => s.players[who].in ? false : void delete s.players[who]); }
    else if (a === "close") sheet = null;
    else if (a === "leave") return leave();
    else if (a === "end") { if (confirm("Spiel für alle beenden und löschen?")) endGame(session); return; }
    else return;
    drawSheet();
  };

  const update = state => { g = state; drawQuestion(); drawMoney(); if (sheet) drawSheet(); };
  update.stop = () => removeEventListener("keydown", keys);
  return update;
}
