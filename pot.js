import { CHIPS } from "./logic.js";

export const COLOR = { 5: "#d92b3a", 10: "#2f6fd0", 25: "#1f9d61", 50: "#e39a2d", 100: "#efe9da" };
const DARK = { 5: "#98182a", 10: "#1d4a93", 25: "#126b40", 50: "#a66a14", 100: "#b9b19c" };
const RX = 29, RY = 12, H = 8, MAX = 11;
const SLOTS = [[160, 150], [92, 146], [228, 146], [126, 120], [194, 120], [58, 116], [262, 116], [160, 94], [92, 92], [228, 92]];
const FIRST = { 100: 0, 50: 1, 25: 2, 10: 3, 5: 4 };

// One edge stripe, 20° wide, following the rim of the chip.
function stripe(x, y, deg) {
  const at = d => [x + RX * Math.cos(d * Math.PI / 180), y + RY * Math.sin(d * Math.PI / 180)];
  const [ax, ay] = at(deg), [bx, by] = at(deg + 20);
  return `M${ax} ${ay}L${bx} ${by}V${by + H}L${ax} ${ay + H}Z`;
}

function chip(v, x, y, delay) {
  const ink = v === 100 ? "#26443a" : "#fff", arc = `A${RX} ${RY} 0 0 0 ${x + RX} `;
  return `<g${delay >= 0 ? ` class="drop" style="animation-delay:${delay}ms"` : ""}>
<path d="M${x - RX} ${y}${arc}${y}V${y + H}A${RX} ${RY} 0 0 1 ${x - RX} ${y + H}Z" fill="${DARK[v]}"/>
<path d="${[30, 80, 130].map(a => stripe(x, y, a)).join("")}" fill="${ink}" opacity=".85"/>
<ellipse cx="${x}" cy="${y}" rx="${RX}" ry="${RY}" fill="${COLOR[v]}"/>
<ellipse cx="${x}" cy="${y}" rx="${RX - 4}" ry="${RY - 2}" fill="none" stroke="${ink}" stroke-opacity=".8" stroke-width="2.5" stroke-dasharray="7 8"/>
</g>`;
}

// A single stack for the betting tray, with a count once it gets tall.
export function stack(v, n, drop) {
  let out = `<ellipse cx="34" cy="49" rx="${RX + 2}" ry="${RY + 1}" fill="#000" opacity=".3"/>`;
  for (let i = 0; i < Math.min(n, 4); i++) out += chip(v, 32, 41 - i * H, drop && i === Math.min(n, 4) - 1 ? 0 : -1);
  if (n > 1) out += `<text x="32" y="${46 - Math.min(n, 4) * H}" text-anchor="middle" font-weight="800" font-size="13" fill="${v === 100 ? "#26443a" : "#fff"}">×${n}</text>`;
  return `<svg viewBox="0 0 64 62" aria-hidden="true">${out}</svg>`;
}

// Draws the chips as stacks; chips that weren't there last time drop in.
export function drawPot(svg, chips) {
  const before = svg.chips || chips, stacks = [];
  let extra = 5, fresh = 0;
  for (const v of [...CHIPS].reverse()) {
    const n = chips["c" + v] || 0, old = before["c" + v] || 0;
    for (let from = 0; from < n; from += MAX) {
      const slot = SLOTS[from ? extra++ : FIRST[v]];
      if (slot) stacks.push({ v, from, to: Math.min(n, from + MAX), old, x: slot[0], y: slot[1] });
    }
  }
  svg.innerHTML = stacks.sort((a, b) => a.y - b.y).map(s => {
    let out = `<ellipse cx="${s.x + 3}" cy="${s.y + H + 3}" rx="${RX + 4}" ry="${RY + 2}" fill="#000" opacity=".25"/>`;
    for (let i = s.from; i < s.to; i++)
      out += chip(s.v, s.x + (i * 7 % 5 - 2) * .7, s.y - (i - s.from) * H, i >= s.old ? fresh++ * 45 : -1);
    return out;
  }).join("");
  svg.chips = { ...chips };
}
