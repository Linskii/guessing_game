import { watchLobby, watchGame, watchConnection, createGame, findGame, findHost, change, newId } from "./db.js";
import { playerView } from "./player.js";
import { hostView } from "./host.js";
import { esc } from "./util.js";

const root = document.getElementById("app");
const DAY = 864e5;
let stop = () => {};

function enter(session) {
  stop();
  localStorage.setItem("session", JSON.stringify(session));
  const leave = () => { localStorage.removeItem("session"); lobby(); };
  const update = (session.pid ? playerView : hostView)(root, session, leave);
  const off = watchGame(session.key, g => g ? update(g) : leave());
  stop = () => { off(); update.stop?.(); };
}

function lobby() {
  stop();
  root.innerHTML = `<div class="lobby"><h1>Duell um die Geld</h1>
<div id="games"></div>
<details><summary>Spiel erstellen</summary><form id="create">
<input name="name" placeholder="Name des Spiels" required maxlength="30" autocomplete="off">
<input name="pw" placeholder="Passwort für Mitspieler" required autocomplete="off" autocapitalize="none">
<input name="hostPw" placeholder="Passwort für die Spielleitung" required autocomplete="off" autocapitalize="none">
<p class="err" hidden>Bitte zwei verschiedene Passwörter nehmen.</p>
<label>Startgeld <input name="start" type="number" inputmode="numeric" value="1000" min="5" step="5" required></label>
<button class="btn">Erstellen</button></form></details></div>`;
  const games = root.querySelector("#games");
  let open = null;

  stop = watchLobby(all => {
    // Don't redraw while someone is typing.
    if (open && all[open]) return;
    open = null;
    const rows = Object.entries(all).filter(([, g]) => Date.now() - g.created < DAY).sort((a, b) => b[1].created - a[1].created);
    games.innerHTML = rows.map(([id, g]) => `<form data-id="${esc(id)}"><button type="button" class="game">${esc(g.name)}</button>
<div class="join" hidden><input name="name" placeholder="Dein Name" maxlength="14" required autocomplete="off" value="${esc(localStorage.getItem("name") || "")}">
<input name="pw" placeholder="Passwort" required autocomplete="off" autocapitalize="none">
<p class="err" hidden></p>
<button class="btn">Mitspielen</button><button class="lnk" name="host" formnovalidate>Als Spielleitung öffnen</button></div></form>`).join("")
      || `<p class="empty">Gerade läuft kein Spiel.</p>`;
  });

  games.onclick = e => {
    const b = e.target.closest(".game");
    if (!b) return;
    const form = b.parentElement, box = form.querySelector(".join");
    games.querySelectorAll(".join").forEach(x => x.hidden = x !== box || !x.hidden);
    open = box.hidden ? null : form.dataset.id;
  };

  games.onsubmit = async e => {
    e.preventDefault();
    const f = e.target, id = f.dataset.id, name = f.name.value.trim();
    const host = e.submitter?.name === "host", err = f.querySelector(".err");
    const found = await (host ? findHost : findGame)(id, f.pw.value);
    err.hidden = !!found;
    err.textContent = host ? "Das ist nicht das Passwort der Spielleitung." : "Das Passwort stimmt nicht.";
    if (!found) return;
    if (host) return enter(found);
    const { key, g } = found;
    if (!name) return;
    const same = Object.entries(g.players).find(([, p]) => !p.gone && p.name.toLowerCase() === name.toLowerCase());
    if (same && !confirm(`${same[1].name} spielt schon mit. Bist du das?`)) return;
    const pid = same ? same[0] : newId();
    if (!same) await change(key, s => { s.players[pid] = { name, money: s.start, in: 0, folded: s.street != null, seat: Date.now() }; });
    localStorage.setItem("name", name);
    enter({ id, key, pid });
  };

  root.querySelector("#create").onsubmit = async e => {
    e.preventDefault();
    const f = e.target, same = f.pw.value.trim().toLowerCase() === f.hostPw.value.trim().toLowerCase();
    f.querySelector(".err").hidden = !same;
    if (!same) enter(await createGame(f.name.value.trim(), f.pw.value, f.hostPw.value, +f.start.value));
  };
}

watchConnection(on => {
  clearTimeout(watchConnection.t);
  watchConnection.t = setTimeout(() => document.getElementById("offline").hidden = on, on ? 0 : 3000);
});

// Keep the phone awake while the game is open.
const awake = () => document.visibilityState === "visible" && navigator.wakeLock?.request("screen").catch(() => {});
document.addEventListener("visibilitychange", awake);
document.addEventListener("click", awake, { once: true });

const session = JSON.parse(localStorage.getItem("session") || "null");
session ? enter(session) : lobby();
