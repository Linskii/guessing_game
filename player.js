import { change, now, sendTip } from "./db.js";
import { CHIPS, list, potTotal, toCall, bet, fold, sum } from "./logic.js";
import { COLOR, drawPot, stack } from "./pot.js";
import { esc, num } from "./util.js";

export function playerView(root, { key, pid }, leave) {
  root.innerHTML = `<div class="play" id="play">
<section class="table">
  <div class="others" id="others"></div>
  <div class="clock"><b id="clock"></b><span>Tipp abgeben</span></div>
  <svg id="pile" viewBox="0 0 320 178" preserveAspectRatio="xMidYMax meet" aria-hidden="true"></svg>
  <div class="pot"><b id="pot">0</b><span id="last"></span></div>
</section>
<section class="mine">
  <form class="guess" id="guess"><input id="tip" placeholder="Dein Tipp" autocomplete="off" maxlength="60" aria-label="Dein Tipp"><button type="button" id="eye">Verdecken</button></form>
  <div class="tray" id="tray">
    <div class="need"><p><b id="who"></b><span id="need"></span></p><button data-a="fill" id="fill"></button></div>
    <div class="meter"><i id="meter"></i></div>
    <div class="stage" id="stage"></div>
  </div>
  <div class="own"><div class="money"><b id="money"></b><span id="stake"></span></div><button class="mytip" id="show"></button></div>
  <div class="coins">${CHIPS.map(v => `<button class="coin" data-v="${v}" style="--c:${COLOR[v]};--i:${v === 100 ? "#26443a" : "#fff"}">${v}</button>`).join("")}</div>
  <div class="acts"><button data-a="fold">Passen</button><button data-a="allin">All-in</button><button data-a="go" class="go" id="go"></button></div>
  <div class="foot"><button data-a="leave">Verlassen</button></div>
</section></div>`;
  const $ = id => root.querySelector("#" + id);
  let g, me, staged = {}, shown = true, myTurn = false, typed = false, dropped = 0;

  // Only the game master sees the guess. It is fixed when the timer runs out.
  const guessing = () => g.street === 0 && now() < g.until;
  const tipKey = () => `tip-${key}-${g.round}`;
  const tip = () => localStorage.getItem(tipKey()) || "";
  $("tip").oninput = e => { 
    if (!guessing()) return;
    localStorage.setItem(tipKey(), e.target.value);
    sendTip(key, pid, g.round, e.target.value);
  };
  $("guess").onsubmit = e => { e.preventDefault(); $("tip").blur(); };
  $("eye").onclick = $("show").onclick = () => { shown = !shown; draw(); };

  function draw() {
    const typing = guessing(), need = toCall(g, pid), amount = sum(staged), turn = g.turn && g.players[g.turn];
    const wasTurn = myTurn;
    if (typed && !typing) shown = false;
    typed = typing;
    myTurn = !typing && g.turn === pid;
    if (myTurn && !wasTurn) navigator.vibrate?.(200);
    if (!myTurn) staged = {};
    $("play").classList.toggle("typing", typing);
    $("play").classList.toggle("turn", myTurn);

    if (typing) {
      const s = Math.ceil((g.until - now()) / 1000);
      $("clock").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      if (document.activeElement !== $("tip")) $("tip").value = tip();
      $("tip").classList.toggle("masked", !shown);
      $("eye").textContent = shown ? "Verdecken" : "Zeigen";
    } else if (document.activeElement === $("tip")) $("tip").blur();
    $("show").hidden = typing || !tip();
    $("show").classList.toggle("long", shown && tip().length > 18);
    $("show").innerHTML = `<span>Dein Tipp</span><b>${shown ? esc(tip()) : "Zeigen"}</b>`;

    // Others in seat order, starting with the player after me.
    const ps = list(g).filter(p => !p.gone), at = ps.findIndex(p => p.id === pid);
    $("others").innerHTML = [...ps.slice(at + 1), ...ps.slice(0, at)].map(p =>
      `<span class="${p.folded && g.street != null ? "out" : ""}${p.id === g.turn && !typing ? " now" : ""}">${esc(p.name)} <b>${num(p.money)}</b></span>`).join("");
    $("pot").textContent = num(potTotal(g));
    $("last").textContent = g.last || "Pott";
    $("money").textContent = num(me.money - amount);
    $("stake").textContent = me.in ? `${num(me.in)} von dir im Pott` : "Dein Geld";

    let who, text = "";
    if (g.street == null) [who, text] = ["Gleich geht's los", "Die Spielleitung startet die Runde"];
    else if (me.folded) [who, text] = ["Raus", "Ab der nächsten Runde bist du wieder dabei"];
    else if (myTurn) {
      who = "Du bist dran";
      text = amount < need ? `Noch ${num(need - amount)} zum Mitgehen` : !need ? (amount ? `Du erhöhst um ${num(amount)}` : "Checken oder erhöhen") : amount > need ? `Mitgehen und um ${num(amount - need)} erhöhen` : "Genau richtig zum Mitgehen";
    } else if (turn) [who, text] = [`${turn.name} ist dran`, need ? `Dir fehlen ${num(need)} zum Mitgehen` : ""];
    else [who, text] = ["Setzrunde vorbei", "Gleich kommt der nächste Hinweis"];
    $("who").textContent = who;
    $("need").textContent = text;
    $("meter").parentElement.hidden = !need;
    $("meter").style.width = Math.min(100, amount / need * 100) + "%";
    $("fill").hidden = !myTurn || amount >= need;
    $("fill").textContent = `${num(need - amount)} auffüllen`;
    $("stage").innerHTML = CHIPS.map(v => staged["c" + v]
      ? `<button data-out="${v}" aria-label="${v} zurücknehmen">${stack(v, staged["c" + v], dropped === v)}</button>` : "<i></i>").join("");
    dropped = 0;

    root.querySelectorAll(".coin").forEach(b => b.disabled = !myTurn || +b.dataset.v > me.money - amount);
    root.querySelector("[data-a=fold]").disabled = !myTurn;
    root.querySelector("[data-a=allin]").disabled = !myTurn || amount === me.money;
    const ok = amount >= need || amount === me.money;
    $("go").disabled = !myTurn || !ok;
    $("go").textContent = !ok ? `Noch ${num(need - amount)}` : !amount ? "Checken" : amount === me.money ? `All-in ${num(amount)}` : `${num(amount)} setzen`;
  }

  // Fills the tray up to `target` with as few chips as possible.
  function fillTo(target) {
    for (const v of [...CHIPS].reverse())
      while (sum(staged) + v <= target) staged["c" + v] = (staged["c" + v] || 0) + 1;
  }

  root.querySelector(".mine").onclick = e => {
    const b = e.target.closest("button");
    if (!b || b.disabled || !myTurn) return;
    const { v, out, a } = b.dataset;
    if (v) { staged["c" + v] = (staged["c" + v] || 0) + 1; dropped = +v; }
    if (out && !--staged["c" + out]) delete staged["c" + out];
    if (a === "fill") fillTo(toCall(g, pid));
    if (a === "allin") { staged = {}; fillTo(me.money); }
    if (a === "fold" && confirm("Diese Runde passen? Dein Einsatz bleibt im Pott.")) change(key, s => s.turn === pid ? fold(s, pid) : false);
    if (a === "go") { const chips = staged; staged = {}; change(key, s => bet(s, pid, chips)); }
    draw();
  };
  root.querySelector("[data-a=leave]").onclick = () => confirm("Spiel verlassen? Dein Geld bleibt gespeichert.") && leave();

  const timer = setInterval(() => { if (g && (guessing() || typed)) draw(); }, 250);

  const update = state => {
    me = state.players[pid];
    if (!me || me.gone) return leave();
    if (g && g.round !== state.round) shown = true;
    g = state;
    draw();
    drawPot($("pile"), g.chips);
  };
  update.stop = () => clearInterval(timer);
  return update;
}
