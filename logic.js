// A round: street 0-3 are the four betting rounds (null between rounds), turn is the
// player who has to act (null = waiting for the game master), until ends the guess timer.
// The top seat is the small blind; seats rotate after every payout.
export const CHIPS = [5, 10, 25, 50, 100];

export const list = g => Object.entries(g.players).map(([id, p]) => ({ id, ...p })).sort((a, b) => a.seat - b.seat);
export const potTotal = g => list(g).reduce((s, p) => s + p.in, 0);
export const playing = g => g.street != null;
export const contenders = g => list(g).filter(p => !p.folded);
export const revealed = (g, q = g.q || 0) => g.lv?.["q" + q] || 0;
export const sum = chips => Object.entries(chips).reduce((s, [c, n]) => s + c.slice(1) * n, 0);

export function toChips(amount) {
  const out = {};
  for (const v of [...CHIPS].reverse()) {
    const n = Math.floor(amount / v);
    if (n) out["c" + v] = n;
    amount -= n * v;
  }
  return out;
}

export function toCall(g, id) {
  const me = g.players[id], top = Math.max(0, ...contenders(g).map(p => p.in));
  return !playing(g) || me.folded ? 0 : Math.max(0, Math.min(me.money, top - me.in));
}

const reseat = (g, ids) => ids.forEach((id, i) => g.players[id].seat = i);
const setLevel = (g, n) => { (g.lv ||= {})["q" + (g.q || 0)] = n; };

function pay(g, id, chips) {
  const p = g.players[id], amount = sum(chips);
  p.money -= amount;
  p.in += amount;
  for (const c in chips) g.chips[c] = (g.chips[c] || 0) + chips[c];
}

// Gives the turn to the next player after `from` who still has to act.
function advance(g, from) {
  const ps = list(g), at = ps.findIndex(p => p.id === from) + 1;
  const able = ps.filter(p => !p.folded && p.money > 0).length;
  const next = [...ps.slice(at), ...ps.slice(0, at)].find(p =>
    !p.folded && p.money > 0 && (toCall(g, p.id) > 0 || (!p.acted && able > 1)));
  g.turn = contenders(g).length > 1 && next ? next.id : null;
}

export function startRound(g, now) {
  if (playing(g)) return false;
  for (const p of Object.values(g.players)) Object.assign(p, { in: 0, acted: false, folded: !p.money });
  const [sb, bb] = contenders(g);
  if (!bb) return false;
  Object.assign(g, { street: 0, round: g.round + 1, until: now + g.secs * 1000, sb: sb.id, bb: bb.id, last: null, chips: {} });
  pay(g, sb.id, toChips(Math.min(sb.money, g.small)));
  pay(g, bb.id, toChips(Math.min(bb.money, g.big)));
  setLevel(g, 0);
  advance(g, bb.id);
}

// Empty chips = check.
export function bet(g, id, chips) {
  const p = g.players[id], amount = sum(chips);
  if (g.turn !== id || amount > p.money || (amount < toCall(g, id))) return false;
  pay(g, id, chips);
  p.acted = true;
  advance(g, id);
}

export function fold(g, id) {
  g.players[id].folded = true;
  if (g.turn === id || contenders(g).length < 2) advance(g, id);
}

export function unfold(g, id) {
  Object.assign(g.players[id], { folded: false, acted: false });
  if (!g.turn) advance(g, id);
}

// The game master opens the next betting round; the small blind starts.
export function nextStreet(g) {
  if (!playing(g) || g.turn || g.street > 2) return false;
  setLevel(g, ++g.street);
  for (const p of Object.values(g.players)) p.acted = false;
  const ids = list(g).map(p => p.id), i = Math.max(0, ids.indexOf(g.sb));
  advance(g, ids.at(i - 1));
}

export function move(g, id, to) {
  const ids = list(g).map(p => p.id), from = ids.indexOf(id);
  ids.splice(from, 1);
  ids.splice(to > from ? to - 1 : to, 0, id);
  reseat(g, ids);
}

// A removed player's stake stays in the pot until the round is over.
export function kick(g, id) {
  if (playing(g)) fold(g, id);
  if (g.players[id].in) g.players[id].gone = true;
  else delete g.players[id];
}

// Main pot first, then side pots. ids = players who can win that pot.
export function pots(g) {
  const staked = list(g).filter(p => p.in > 0), live = staked.filter(p => !p.folded);
  if (!staked.length) return [];
  if (!live.length) {
    const left = [contenders(g), staked.filter(p => !p.gone), list(g).filter(p => !p.gone), staked].find(x => x.length);
    return [{ amount: potTotal(g), ids: left.map(p => p.id) }];
  }
  const levels = [...new Set(live.map(p => p.in))].sort((a, b) => a - b);
  return levels.map((lvl, i) => {
    const from = i ? levels[i - 1] : 0, to = i === levels.length - 1 ? Infinity : lvl;
    return {
      amount: staked.reduce((s, p) => s + Math.max(0, Math.min(p.in, to) - from), 0),
      ids: live.filter(p => p.in >= lvl).map(p => p.id),
    };
  });
}

// Splits in steps of 5 so every share can be paid in chips.
export function split(amount, ids) {
  const out = {};
  ids.forEach((id, i) => {
    const left = ids.length - i;
    out[id] = left === 1 ? amount : Math.min(amount, Math.ceil(amount / left / 5) * 5);
    amount -= out[id];
  });
  return out;
}

function endRound(g) {
  for (const [id, p] of Object.entries(g.players)) {
    Object.assign(p, { in: 0, folded: false, acted: false });
    if (p.gone) delete g.players[id];
  }
  Object.assign(g, { street: null, turn: null, until: null, chips: {} });
}

// picks[i] = winners of pots(g)[i]; seen = the pots the game master was looking at.
export function payout(g, picks, seen) {
  const ps = pots(g);
  if (!playing(g) || JSON.stringify(ps) !== seen) return false;
  const won = {};
  ps.forEach((pot, i) => {
    const shares = split(pot.amount, picks[i]);
    for (const id in shares) {
      g.players[id].money += shares[id];
      if (pot.ids.length > 1 || ps.length === 1) won[id] = (won[id] || 0) + shares[id];
    }
  });
  g.last = Object.entries(won).map(([id, n]) => `${g.players[id].name} +${n}`).join(" · ");
  const ids = list(g).map(p => p.id), i = ids.indexOf(g.sb) + 1;
  reseat(g, [...ids.slice(i), ...ids.slice(0, i)]);
  setLevel(g, 3);
  endRound(g);
}

export function abort(g) {
  if (!playing(g)) return false;
  for (const p of Object.values(g.players)) p.money += p.in;
  setLevel(g, 0);
  endRound(g);
}
