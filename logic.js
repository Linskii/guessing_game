export const CHIPS = [5, 10, 25, 50, 100];

export const list = g => Object.entries(g.players).map(([id, p]) => ({ id, ...p })).sort((a, b) => a.joined - b.joined);
export const potTotal = g => list(g).reduce((s, p) => s + p.in, 0);

// How many steps of the current question are revealed (hint 1, hint 2, answer).
export const revealed = (g, q = g.q || 0) => g.lv?.["q" + q] || 0;

export function toChips(amount) {
  const out = {};
  for (const v of [...CHIPS].reverse()) {
    const n = Math.floor(amount / v);
    if (n) out["c" + v] = n;
    amount -= n * v;
  }
  return out;
}

// Still playing this round: not folded, and not broke without a stake.
export const contenders = g => list(g).filter(p => !p.folded && (p.in > 0 || p.money > 0));

export function toCall(g, id) {
  const me = g.players[id], top = Math.max(0, ...contenders(g).map(p => p.in));
  return me.folded ? 0 : Math.min(me.money, top - me.in);
}

// Main pot first, then side pots. ids = players who can win that pot.
export function pots(g) {
  const staked = list(g).filter(p => p.in > 0);
  let live = staked.filter(p => !p.folded);
  if (!live.length) live = staked;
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

export function bet(g, id, amount, chips, round) {
  const p = g.players[id];
  if (!p || p.folded || g.round !== round || amount <= 0 || amount > p.money) return false;
  p.money -= amount;
  p.in += amount;
  for (const c in chips) g.chips[c] = (g.chips[c] || 0) + chips[c];
  g.last = null;
}

export function returnStake(g, id) {
  const p = g.players[id];
  p.money += p.in;
  p.in = 0;
  g.chips = toChips(potTotal(g));
}

// picks[i] = winners of pots(g)[i]; seen = the pots the game master was looking at.
export function payout(g, picks, seen) {
  const ps = pots(g);
  if (JSON.stringify(ps) !== seen) return false;
  const won = {};
  ps.forEach((pot, i) => {
    const shares = split(pot.amount, picks[i]);
    for (const id in shares) {
      g.players[id].money += shares[id];
      if (pot.ids.length > 1 || ps.length === 1) won[id] = (won[id] || 0) + shares[id];
    }
  });
  for (const p of Object.values(g.players)) { p.in = 0; p.folded = false; }
  g.last = Object.entries(won).map(([id, n]) => `${g.players[id].name} +${n}`).join(" · ");
  g.chips = {};
  g.round++;
}
