import { change } from "./db.js";
import { CHIPS, list, potTotal, toCall, toChips, bet, revealed } from "./logic.js";
import { COLOR, drawPot } from "./pot.js";
import { esc, num } from "./util.js";

export function playerView(root, { key, pid }, leave) {
  root.innerHTML = `<div class="play">
<section class="table">
  <div class="others" id="others"></div>
  <svg id="pile" viewBox="0 0 320 178" preserveAspectRatio="xMidYMax meet" aria-hidden="true"></svg>
  <div class="pot"><b id="pot">0</b><span id="last"></span></div>
</section>
<section class="mine">
  <div class="top"><form class="guess" id="guess">
    <input id="tip" placeholder="Dein Tipp" autocomplete="off" maxlength="60" aria-label="Dein Tipp">
    <button id="eye"></button>
  </form>
  <div class="money"><b id="money"></b><span id="stake"></span></div>
  <div class="ask" id="ask" hidden><p><b id="askT"></b><span id="askS"></span></p><button data-a="no">Abbrechen</button><button data-a="ok" class="go">OK</button></div></div>
  <div class="coins">${CHIPS.map(v => `<button class="coin" data-v="${v}" style="--c:${COLOR[v]};--i:${v === 100 ? "#26443a" : "#fff"}">${v}</button>`).join("")}</div>
  <div class="acts"><button data-a="fold">Passen</button><button data-a="allin">All-in</button><button data-a="call" id="call"></button></div>
  <button class="leave" data-a="leave">Verlassen</button>
</section></div>`;
  const $ = id => root.querySelector("#" + id);
  let g, me, pending = null, shown = false;

  // The guess never leaves this phone. It is fixed once the first hint is out.
  const tipKey = () => `tip-${key}-${g.q || 0}`;
  function drawGuess() {
    const tip = localStorage.getItem(tipKey()) || "", hide = !!tip && !shown, fixed = revealed(g) > 0;
    $("guess").classList.toggle("hid", hide);
    $("tip").hidden = hide;
    $("tip").readOnly = fixed;
    $("tip").placeholder = fixed ? "Kein Tipp abgegeben" : "Dein Tipp";
    $("eye").hidden = !tip;
    $("eye").textContent = hide ? "Tipp verdeckt · zum Zeigen tippen" : "Verdecken";
    if ($("tip").value !== tip) $("tip").value = tip;
  }
  $("tip").oninput = e => { shown = true; if (!revealed(g)) localStorage.setItem(tipKey(), e.target.value); drawGuess(); };
  $("guess").onsubmit = e => { e.preventDefault(); shown = $("guess").classList.contains("hid"); $("tip").blur(); drawGuess(); };

  function draw() {
    const need = toCall(g, pid), left = me.money - (pending?.amount || 0);
    $("others").innerHTML = list(g).filter(p => p.id !== pid)
      .map(p => `<span class="${p.folded ? "out" : ""}">${esc(p.name)} <b>${num(p.money)}</b></span>`).join("");
    $("pot").textContent = num(potTotal(g));
    $("last").textContent = g.last || "Pott";
    $("money").textContent = num(me.money);
    $("stake").textContent = me.folded ? "Raus bis zur nächsten Runde" : me.in ? `${num(me.in)} im Pott` : "Dein Geld";
    root.querySelectorAll(".coin").forEach(b => b.disabled = me.folded || +b.dataset.v > left);
    root.querySelector("[data-a=fold]").disabled = me.folded || !me.money;
    root.querySelector("[data-a=allin]").disabled = me.folded || !me.money;
    $("call").disabled = !need;
    $("call").textContent = need ? `Mitgehen ${num(need)}` : "Nichts offen";
    $("ask").hidden = !pending;
    if (pending) {
      $("askT").textContent = pending.fold ? "Diese Runde passen?" : `${num(pending.amount)} in den Pott?`;
      $("askS").textContent = pending.fold ? "Dein Einsatz bleibt im Pott" : `Danach hast du noch ${num(left)}`;
    }
  }

  const ask = (amount, chips = toChips(amount)) => pending = { amount, chips, round: g.round };

  root.querySelector(".mine").onclick = e => {
    const b = e.target.closest("button");
    if (!b || b.disabled || b.id === "eye") return;
    const v = +b.dataset.v, a = b.dataset.a;
    if (v) {
      const p = pending?.chips ? pending : { amount: 0, chips: {} };
      ask(p.amount + v, { ...p.chips, ["c" + v]: (p.chips["c" + v] || 0) + 1 });
    }
    if (a === "allin") ask(me.money);
    if (a === "call") ask(toCall(g, pid));
    if (a === "fold") pending = { fold: true, round: g.round };
    if (a === "leave" && confirm("Spiel verlassen? Dein Geld bleibt gespeichert.")) return leave();
    if (a === "no") pending = null;
    if (a === "ok") {
      const p = pending;
      pending = null;
      change(key, s => p.fold
        ? (s.round === p.round && s.players[pid] ? void (s.players[pid].folded = true) : false)
        : bet(s, pid, p.amount, p.chips, p.round));
    }
    draw();
  };

  return state => {
    if (!state.players[pid]) return leave();
    if (g && g.q !== state.q) shown = false;
    g = state;
    me = g.players[pid];
    if (pending && (pending.round !== g.round || me.folded || pending.amount > me.money)) pending = null;
    draw();
    drawGuess();
    drawPot($("pile"), g.chips);
  };
}
