import { change, endGame, now, watchTips } from "./db.js";
import * as L from "./logic.js";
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
  <aside><div class="card bank">
    <p class="hint">Sitzordnung: oben ist Small Blind. Tippe einen Namen zum Umsetzen.</p>
    <div id="players"></div>
    <div class="set">
      <label>Small <input id="small" type="number" inputmode="numeric" min="0" step="5"></label>
      <label>Big <input id="big" type="number" inputmode="numeric" min="0" step="5"></label>
      <label>Sek. <input id="secs" type="number" inputmode="numeric" min="5" step="5"></label>
    </div>
    <div class="tools"><button class="lnk" data-a="abort" id="abort">Runde abbrechen</button><button class="lnk" data-a="leave">Verlassen</button><button class="lnk" data-a="end">Spiel beenden</button></div>
  </div></aside>
</div>
<footer class="bar"><div><b id="title"></b><span id="sub"></span></div><div class="do" id="do"></div></footer>
<dialog id="sheet"></dialog></div>`;
  const $ = x => root.querySelector("#" + x);
  const edit = fn => change(key, fn);
  let g, tips = {}, sheet = null, sel = null, flipped = -1, drawn = "";
  const q = () => g.q || 0;
  const guessing = () => g.street === 0 && now() < g.until;
  const waiting = () => L.playing(g) && !g.turn && !guessing() && L.contenders(g).length > 1 && g.street < 3;
  const goNext = () => edit(s => L.nextStreet(s));

  // ---- Questions: steps open with the betting rounds
  function step(k, r, lv) {
    const open = lv > k, next = lv === k && waiting();
    const cls = ["step", k === 2 && "ans", !open && "hid", next && "next", open && flipped === k && "fx"].filter(Boolean).join(" ");
    const note = open && k === 2 && r.n ? `<span class="note">${esc(r.n)}</span>` : "";
    return `<button class="${cls}" data-k="${k}"${next ? "" : " disabled"}><span class="k">${LABELS[k]}</span>
<span class="t">${open ? esc([r.h1, r.h2, r.a][k]) : next ? `${LABELS[k]} aufdecken, Setzrunde ${k + 2} starten` : "noch verdeckt"}</span>${note}</button>`;
  }

  function drawQuestion() {
    const i = q(), r = R[i], lv = L.revealed(g), on = L.playing(g) ? g.street : -1, now = JSON.stringify([i, g.lv, on, waiting()]);
    if (now === drawn) return;
    drawn = now;
    const round = n => `<div class="bet${on === n - 1 ? " on" : ""}">Setzrunde ${n}</div>`;
    $("chips").innerHTML = R.map((_, j) => `<button class="chip${j === i ? " cur" : L.revealed(g, j) === 3 ? " done" : ""}" data-j="${j}" aria-label="Frage ${j + 1}"${on < 0 ? "" : " disabled"}>${j + 1}</button>`).join("");
    $("card").innerHTML = `<p class="q">${esc(r.q)}</p>${round(1)}${step(0, r, lv)}${round(2)}${step(1, r, lv)}${round(3)}${step(2, r, lv)}${round(4)}`;
    $("prog").textContent = `${R.filter((_, j) => L.revealed(g, j) === 3).length} von ${N} gespielt`;
    $("prev").disabled = i === 0 || on >= 0;
    $("next").disabled = i === N - 1 || on >= 0;
    const nav = $("chips"), cur = nav.querySelector(".cur");
    nav.scrollLeft = cur.offsetLeft - nav.offsetLeft - nav.clientWidth / 2 + 22;
    flipped = -1;
  }
  const go = j => { if (R[j] && !L.playing(g)) { edit(s => { s.q = j; }); scrollTo(0, 0); } };

  $("card").onclick = e => { if (e.target.closest(".step.next") && waiting()) { flipped = L.revealed(g); goNext(); } };
  $("chips").onclick = e => { const b = e.target.closest(".chip"); if (b) go(+b.dataset.j); };
  $("prev").onclick = () => go(q() - 1);
  $("next").onclick = () => go(q() + 1);
  const keys = e => {
    if (!g || $("sheet").open || e.target.closest?.("button,input")) return;
    if (e.key === " " && waiting()) { e.preventDefault(); flipped = L.revealed(g); goNext(); }
    if (e.key === "ArrowRight") go(q() + 1);
    if (e.key === "ArrowLeft") go(q() - 1);
  };
  addEventListener("keydown", keys);

  // ---- Players, seat order and money
  const tip = id => tips[id]?.round === g.round && tips[id].text ? `<small>${esc(tips[id].text)}</small>` : "";
  function status(p) {
    if (!L.playing(g)) return p.money ? "" : "pleite";
    if (p.folded) return p.money || p.in ? "raus" : "pleite";
    if (p.id === g.turn && !guessing()) return "ist dran";
    if (!p.money) return "all-in";
    const open = L.toCall(g, p.id);
    return open ? `${num(open)} offen` : "dabei";
  }

  function drawPlayers() {
    const ps = L.list(g), live = ps.filter(p => p.money > 0);
    const [sb, bb] = L.playing(g) ? [g.sb, g.bb] : [live[0]?.id, live[1]?.id];
    const at = ps.findIndex(p => p.id === sel);
    const gap = i => sel && i !== at && i !== at + 1 ? `<button class="gap" data-to="${i}">hierhin setzen</button>` : "";
    $("players").innerHTML = ps.map((p, i) => p.gone ? "" : `${gap(i)}<button class="row${p.folded && L.playing(g) ? " out" : ""}${p.id === sel ? " sel" : ""}" data-p="${p.id}">
<span>${esc(p.name)}${p.id === sb ? " <i>SB</i>" : p.id === bb ? " <i>BB</i>" : ""}</span><em>${status(p)}</em><b>${num(p.money)}</b>${tip(p.id)}</button>
${p.id === sel ? `<button class="wide" data-a="tools">Geld, passen, entfernen …</button>` : ""}`).join("") + gap(ps.length)
      || `<p class="empty">Noch niemand da. Das Spiel steht jetzt auf der Startseite.</p>`;
    for (const k of ["small", "big", "secs"]) if (document.activeElement !== $(k)) $(k).value = g[k];
    $("abort").hidden = !L.playing(g);
  }

  function drawBar() {
    const c = L.contenders(g), total = L.potTotal(g), turn = g.turn && g.players[g.turn];
    const duel = c.length === 2 ? `Duell: ${c[0].name} gegen ${c[1].name}` : `${c.length} im Spiel`;
    let title = "Pott " + num(total), sub = "", btns = "";
    if (!L.playing(g)) {
      const played = L.revealed(g) === 3 && q() < N - 1;
      sub = g.last || `Blinds ${g.small}/${g.big} · ${g.secs} s zum Tippen`;
      btns = played ? `<button class="btn" data-a="nextq">Nächste Frage</button>`
        : `<button class="btn" data-a="start"${L.list(g).filter(p => p.money > 0).length < 2 ? " disabled" : ""}>Runde starten</button>`;
    } else if (guessing()) {
      const s = Math.ceil((g.until - now()) / 1000);
      title = `Tippen: ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      sub = "Danach sind die Tipps fest";
      btns = `<button class="btn ghost" data-a="more">+30 s</button><button class="btn" data-a="lock">Jetzt sperren</button>`;
    } else if (turn) {
      const open = L.toCall(g, g.turn);
      sub = `${turn.name} ist dran${open ? ` · ${num(open)} offen` : ""}`;
      btns = `<button class="btn ghost" data-a="skip">Für ${esc(turn.name)} ${open ? "passen" : "checken"}</button>`;
    } else if (waiting()) {
      sub = `Alle sind dabei · ${duel}`;
      btns = `<button class="btn" data-a="street">${LABELS[g.street]} aufdecken</button>`;
    } else {
      sub = c.length === 1 ? `Nur noch ${c[0].name}` : "Alle Setzrunden sind vorbei";
      btns = `<button class="btn" data-a="pay">Auszahlen</button>`;
    }
    $("title").textContent = title;
    $("sub").textContent = sub;
    if ($("do").innerHTML !== btns) $("do").innerHTML = btns;
  }

  const name = x => esc(g.players[x].name);
  function drawSheet() {
    if (!sheet || (sheet.p && !g.players[sheet.p]) || (sheet.picks && (!L.playing(g) || g.turn))) { sheet = null; return $("sheet").close(); }
    if (sheet.p) {
      const p = g.players[sheet.p], row = s => [5, 25, 100, 500].map(v => `<button data-m="${s * v}"${s < 0 && v > p.money ? " disabled" : ""}>${s < 0 ? "−" : "+"}${v}</button>`).join("");
      $("sheet").innerHTML = `<h2>${name(sheet.p)} <b>${num(p.money)}</b></h2><div class="grid">${row(1)}${row(-1)}</div>
${L.playing(g) ? `<button class="wide" data-a="fold">${p.folded ? "Wieder reinholen" : "Passen lassen"}</button>` : ""}
<button class="wide" data-a="kick">Aus dem Spiel entfernen</button>
<button class="wide main" data-a="close">Fertig</button>`;
    } else {
      const ps = L.pots(g), seen = JSON.stringify(ps);
      if (sheet.seen !== seen) sheet = { seen, picks: ps.map(p => p.ids.length === 1 ? p.ids : []) };
      $("sheet").innerHTML = `<h2>Wer gewinnt?</h2>
${ps.map((p, i) => p.ids.length === 1 && i ? `<p class="backto">${num(p.amount)} zurück an ${name(p.ids[0])}</p>` :
        `<h3>${i ? "Side-Pot" : "Pott"} ${num(p.amount)}</h3><div class="picks">${p.ids.map(x => `<button data-i="${i}" data-w="${x}" aria-pressed="${sheet.picks[i].includes(x)}">${name(x)}${tip(x)}</button>`).join("")}</div>`).join("")}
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

  for (const k of ["small", "big", "secs"]) $(k).onchange = e => {
    const v = Math.max(k === "secs" ? 5 : 0, Math.round(+e.target.value / 5) * 5 || 0);
    edit(s => { s[k] = v; });
  };

  $("sheet").onclose = () => sheet = null;
  root.querySelector(".host").onclick = e => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    const { a, p, m, w, i, to } = b.dataset, who = sheet?.p;
    if (p) sel = sel === p ? null : p;
    else if (to) { const id = sel; sel = null; edit(s => L.move(s, id, +to)); }
    else if (a === "tools") { sheet = { p: sel }; sel = null; }
    else if (w) pick(+i, w);
    else if (m) edit(s => { const x = s.players[who]; x.money = Math.max(0, x.money + +m); });
    else if (a === "start") edit(s => L.startRound(s, now()));
    else if (a === "nextq") go(q() + 1);
    else if (a === "more") edit(s => { if (s.street === 0) s.until = Math.max(s.until, now()) + 30000; });
    else if (a === "lock") edit(s => { if (s.street === 0) s.until = Math.min(s.until, now()); });
    else if (a === "street") { flipped = L.revealed(g); goNext(); }
    else if (a === "skip") {
      const id = g.turn, open = L.toCall(g, id);
      if (confirm(`Für ${g.players[id].name} ${open ? "passen" : "checken"}?`)) edit(s => s.turn !== id ? false : open ? L.fold(s, id) : L.bet(s, id, {}));
    }
    else if (a === "pay") {
      if (L.potTotal(g)) sheet = { picks: [] };
      else edit(s => L.payout(s, [], "[]"));
    }
    else if (a === "payout") { const { picks, seen } = sheet; sheet = null; edit(s => L.payout(s, picks, seen)); }
    else if (a === "fold") edit(s => s.players[who].folded ? L.unfold(s, who) : L.fold(s, who));
    else if (a === "kick") { if (confirm("Wirklich entfernen?")) { sheet = null; edit(s => L.kick(s, who)); } }
    else if (a === "abort") { if (confirm("Runde abbrechen? Alle bekommen ihren Einsatz zurück.")) edit(s => L.abort(s)); }
    else if (a === "close") sheet = null;
    else if (a === "leave") return leave();
    else if (a === "end") { if (confirm("Spiel für alle beenden und löschen?")) endGame(session); return; }
    else return;
    drawPlayers();
    drawSheet();
  };

  const draw = () => { drawQuestion(); drawPlayers(); drawBar(); if (sheet) drawSheet(); };
  const offTips = watchTips(key, t => { tips = t; if (g) { drawPlayers(); if (sheet) drawSheet(); } });
  let typing = false;
  const timer = setInterval(() => { if (g && (guessing() || typing)) { typing = guessing(); draw(); } }, 250);
  const update = state => { g = state; if (sel && !g.players[sel]) sel = null; draw(); };
  update.stop = () => { removeEventListener("keydown", keys); clearInterval(timer); offTips(); };
  return update;
}
