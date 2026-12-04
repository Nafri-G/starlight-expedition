// Umbra Telegraph — the chart renderer. All art is original Canvas
// paths, clipped gradients and a fixed starfield: no images, no fonts
// beyond the system stack, no network.

import { CHART_W, CHART_H, NODES, COLORS } from './config.js';
import { LANES, laneKey, closedKnownLanes } from './world.js';

// Fixed starfield: a seeded generator, so every render is identical.
function makeStars() {
  let s = 20261204;
  const next = () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  const stars = [];
  for (let i = 0; i < 130; i++) {
    stars.push({ x: next() * CHART_W, y: next() * CHART_H, r: 0.5 + next() * 1.3, a: 0.25 + next() * 0.6 });
  }
  return stars;
}
const STARS = makeStars();

export function drawChart(ctx, state, view) {
  ctx.clearRect(0, 0, CHART_W, CHART_H);
  drawStars(ctx);
  drawShadowBands(ctx, state);
  drawLanes(ctx, state, view);
  drawPlanets(ctx, state);
  drawScanRadius(ctx, state);
  drawShip(ctx, state, view);
  drawScan(ctx, state, view);
  drawLabels(ctx, state);
}

function drawStars(ctx) {
  ctx.fillStyle = '#070b18';
  ctx.fillRect(0, 0, CHART_W, CHART_H);
  for (const s of STARS) {
    ctx.globalAlpha = s.a;
    ctx.fillStyle = '#dfe6ff';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// Light comes from the upper left; each world drags a long dark band
// down-right across the chart. The band is where the scans happen.
function drawShadowBands(ctx, state) {
  ctx.save();
  for (const id of Object.keys(NODES)) {
    const n = NODES[id];
    const cx = n.x + n.dx;
    const cy = n.y + n.dy;
    const len = 150;
    const w = n.disk * 0.9;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, 'rgba(2,4,12,0.55)');
    g.addColorStop(1, 'rgba(2,4,12,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, -w / 2, len, w);
    ctx.restore();
  }
  ctx.restore();
}

function drawLanes(ctx, state, view) {
  for (const lane of LANES) {
    const a = NODES[lane.a];
    const b = NODES[lane.b];
    const open = state.unlocked[laneKey(lane.a, lane.b)];
    ctx.save();
    if (open) {
      ctx.strokeStyle = '#f2e8d5';
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 3;
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = '#5a6488';
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
    }
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
  }
  // Freshly opened lanes get a bright reveal sweep that fades in 2s.
  const now = view.nowMs;
  for (const key of view.reveal || []) {
    const lane = LANES.find((l) => laneKey(l.a, l.b) === key);
    if (!lane) continue;
    const age = (now - (view.revealAt || now)) / 2000;
    if (age >= 1) continue;
    const a = NODES[lane.a];
    const b = NODES[lane.b];
    ctx.save();
    ctx.globalAlpha = 0.9 * (1 - age);
    ctx.strokeStyle = COLORS.amber;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
  }
}

function drawPlanets(ctx, state) {
  for (const id of Object.keys(NODES)) {
    const n = NODES[id];
    const cx = n.x + n.dx;
    const cy = n.y + n.dy;
    const r = n.disk / 2;
    ctx.save();
    if (n.kind === 'station') {
      // Harbor: a ringed dock, ivory on dark.
      ctx.strokeStyle = COLORS.cream;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#1a2242';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = COLORS.amber;
      ctx.beginPath();
      ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (n.kind === 'moon') {
      // Milkglass: bright ice moon, lit limb upper-left.
      const g = ctx.createRadialGradient(cx - r * 0.4, cy - r * 0.4, r * 0.1, cx, cy, r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.7, '#cfd8ea');
      g.addColorStop(1, '#5a6488');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(90,100,136,0.5)';
      ctx.beginPath();
      ctx.arc(cx + r * 0.3, cy + r * 0.2, r * 0.16, 0, Math.PI * 2);
      ctx.arc(cx - r * 0.1, cy + r * 0.45, r * 0.11, 0, Math.PI * 2);
      ctx.fill();
    } else if (n.kind === 'rust') {
      // Kiln: hatch-marked copper world.
      const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      g.addColorStop(0, '#c96a2e');
      g.addColorStop(0.6, '#8a3f1c');
      g.addColorStop(1, '#3d1c0e');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(242,232,213,0.45)';
      ctx.lineWidth = 2;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.8, cy + i * r * 0.32);
        ctx.lineTo(cx + r * 0.8, cy + i * r * 0.32 + r * 0.3);
        ctx.stroke();
      }
    } else if (n.kind === 'ringed') {
      // Sable: dark ringed giant.
      const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.2, cx, cy, r);
      g.addColorStop(0, '#3a4266');
      g.addColorStop(0.7, '#1c2340');
      g.addColorStop(1, '#0a0e22');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(240,168,50,0.85)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 1.55, r * 0.34, -0.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(242,232,213,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 1.75, r * 0.42, -0.35, 0, Math.PI * 2);
      ctx.stroke();
    } else if (n.kind === 'pod') {
      // Lantern: small amber-glowing world.
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
      g.addColorStop(0, '#ffe1a8');
      g.addColorStop(0.5, '#d99a2b');
      g.addColorStop(1, '#5e3c0e');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Far Umbra: near-black disk with a thin eclipse corona.
      ctx.fillStyle = '#05070f';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(87,215,232,0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(242,232,213,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// Dashed cyan circle: the 44px observation radius around the anchor
// of the site the tug is docked at (or has selected).
function drawScanRadius(ctx, state) {
  const target = state.selected || state.location;
  const n = NODES[target];
  if (!n || target === 'H') return;
  ctx.save();
  ctx.strokeStyle = COLORS.cyan;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.arc(n.x, n.y, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  // Docking marker at the anchor itself.
  ctx.save();
  ctx.strokeStyle = state.scanned[target] ? COLORS.good : COLORS.cream;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(n.x, n.y, 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// The fork-nosed survey tug: ivory hull, amber trim, engine plume
// while thrusting. At least 48x32px on the chart.
export function drawShip(ctx, state, view) {
  const pos = view.shipPos || NODES[state.location];
  const angle = view.shipAngle ?? -Math.PI / 2;
  // Wake first, in chart space: a fading trail behind the hull.
  for (let i = 0; i < (view.trail || []).length; i++) {
    const p = view.trail[i];
    ctx.fillStyle = `rgba(87,215,232,${0.35 * (1 - i / 14)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(angle);
  ctx.scale(1.25, 1.25);
  if (view.thrust > 0) {
    const plume = 26 + view.thrust * 22;
    const g = ctx.createLinearGradient(-14, 0, -14 - plume, 0);
    g.addColorStop(0, 'rgba(255,196,80,0.95)');
    g.addColorStop(0.5, 'rgba(240,120,40,0.7)');
    g.addColorStop(1, 'rgba(240,120,40,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-14, -7);
    ctx.lineTo(-14 - plume, 0);
    ctx.lineTo(-14, 7);
    ctx.closePath();
    ctx.fill();
  }
  // Hull: forked nose, wide shoulders, engine block.
  ctx.fillStyle = COLORS.cream;
  ctx.strokeStyle = '#8a7a5c';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(26, -4);
  ctx.lineTo(14, -3);
  ctx.lineTo(10, -12);
  ctx.lineTo(2, -13);
  ctx.lineTo(-6, -9);
  ctx.lineTo(-16, -8);
  ctx.lineTo(-16, 8);
  ctx.lineTo(-6, 9);
  ctx.lineTo(2, 13);
  ctx.lineTo(10, 12);
  ctx.lineTo(14, 3);
  ctx.lineTo(26, 4);
  ctx.lineTo(18, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = COLORS.amber;
  ctx.fillRect(-4, -3, 10, 6);
  ctx.fillStyle = '#0b1020';
  ctx.beginPath();
  ctx.arc(8, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// The scan pulse: an expanding cyan ring from the anchor, 0.8s —
// then a 2s afterglow ring, so the finding lands visibly.
export function drawScan(ctx, state, view) {
  if (view.scanPulse) {
    const p = view.scanPulse;
    const t = Math.min(1, Math.max(0, (view.nowMs - p.start) / p.duration));
    const n = NODES[p.site];
    ctx.save();
    ctx.strokeStyle = COLORS.cyan;
    ctx.globalAlpha = 0.9 * (1 - t);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(n.x, n.y, 10 + t * 70, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.5 * (1 - t);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(n.x, n.y, 10 + t * 46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (view.afterglow) {
    const age = (view.nowMs - view.afterglow.start) / 2000;
    if (age >= 1) return;
    const n = NODES[view.afterglow.site];
    ctx.save();
    ctx.strokeStyle = COLORS.cyan;
    ctx.globalAlpha = 0.55 * (1 - age);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(n.x, n.y, 80 + age * 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawLabels(ctx, state) {
  ctx.save();
  ctx.font = '700 19px "Segoe UI", system-ui, Arial, sans-serif';
  ctx.textAlign = 'center';
  for (const id of Object.keys(NODES)) {
    const n = NODES[id];
    const label = `${id} · ${n.name}`;
    const lx = n.x;
    const ly = n.y + 62;
    ctx.fillStyle = 'rgba(5,7,15,0.85)';
    const w = ctx.measureText(label).width + 10;
    ctx.fillRect(lx - w / 2, ly - 15, w, 21);
    ctx.fillStyle = state.scanned[id] ? COLORS.good : COLORS.cream;
    ctx.fillText(label, lx, ly);
  }
  ctx.restore();
}
