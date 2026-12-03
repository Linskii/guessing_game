import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import { getDatabase, ref, get, set, remove, onValue, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-database.js";
import { DATABASE_URL } from "./config.js";

const db = getDatabase(initializeApp({ databaseURL: DATABASE_URL }));
const game = key => ref(db, "games/" + key);
const norm = g => { if (g) { g.players ||= {}; g.chips ||= {}; } return g; };

// Clock in sync with the database, so the guess timer ends at the same moment everywhere.
let offset = 0;
onValue(ref(db, ".info/serverTimeOffset"), s => offset = s.val() || 0);
export const now = () => Date.now() + offset;

export const newId = () => crypto.randomUUID().slice(0, 8);

// A game is stored under the hash of its password, so it can't be found without it.
async function gameKey(id, pw) {
  const data = new TextEncoder().encode(id + ":" + pw.trim().toLowerCase());
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return [...hash].map(b => b.toString(16).padStart(2, "0")).join("");
}

export const watchLobby = cb => onValue(ref(db, "lobby"), s => cb(s.val() || {}));
export const watchGame = (key, cb) => onValue(game(key), s => cb(norm(s.val())));
export const watchConnection = cb => onValue(ref(db, ".info/connected"), s => cb(s.val()));

// Guesses are stored apart from the game, so the other players' phones never load them.
const tipsPath = key => "games/" + [...key].reverse().join("");
export const sendTip = (key, pid, round, text) => set(ref(db, `${tipsPath(key)}/${pid}`), { round, text });
export const watchTips = (key, cb) => onValue(ref(db, tipsPath(key)), s => cb(s.val() || {}));

export async function createGame(name, pw, hostPw, start) {
  const id = newId(), key = await gameKey(id, pw), hostKey = await gameKey(id + ":host", hostPw);
  await set(game(key), { name, start, round: 0, q: 0, small: 5, big: 10, secs: 60 });
  await set(game(hostKey), { key });
  await set(ref(db, "lobby/" + id), { name, created: serverTimestamp() });
  return { id, key, hostKey };
}

export async function findGame(id, pw) {
  const key = await gameKey(id, pw), g = norm((await get(game(key))).val());
  return g && { key, g };
}

// The game master password leads to a small entry that points to the game.
export async function findHost(id, pw) {
  const hostKey = await gameKey(id + ":host", pw), entry = (await get(game(hostKey))).val();
  return entry && { id, key: entry.key, hostKey };
}

export async function endGame({ id, key, hostKey }) {
  await remove(ref(db, "lobby/" + id));
  if (hostKey) await remove(game(hostKey));
  await remove(ref(db, tipsPath(key)));
  await remove(game(key));
}

// fn edits the game in place; returning false cancels the change.
export async function change(key, fn) {
  const r = await runTransaction(game(key), g => g && (fn(norm(g)) === false ? undefined : g));
  return r.committed;
}
