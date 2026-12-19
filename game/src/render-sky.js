// Divefuel Skies — canvas renderer: pseudo-3D chase view over projected
// terrain, the aircraft in frame, target rings, runways, HUD and screens.
// Everything is drawn from live engine state; no images, no network.

import { terrainHeight, riverCentreX, nextTarget, wrapAngle, RING_RADIUS } from './flight-engine.js';
import { ROUTES, PLANES, MODES, totalRings } from './routes-planes.js';
import { FEATS } from './feats-log.js';

export const RULE_BANNER = 'ENGINE BURNS ONLY CLIMBING — DIVE STEEP TO REFILL THE TANK';
const INK = '#0b1d2e';
const GOLD = '#f2b33d';
const CYAN = '#37d5e8';
const ORANGE = '#ff8a3c';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function hash2(a, b) { let n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); }
function mix(c1, c2, t) {
  return `rgb(${c1.map((v, i) => Math.round(v + (c2[i] - v) * t)).join(',')})`;
}

export function makeCamera(state, w, h) {
  const sinH = Math.sin(state.heading), cosH = Math.cos(state.heading);
  return {
    w, h, cx: w / 2, horizon: h * 0.44 + state.pitch * h * 0.34,
    focal: w * 0.92, camAlt: state.alt + 15, sinH, cosH, state,
    project(x, y, alt) {
      const dx = x - state.x, dy = y - state.y;
      const fwd = dx * sinH + dy * cosH;
      const right = dx * cosH - dy * sinH;
      if (fwd < 9) return null;
      return { x: this.cx + (right / fwd) * this.focal, y: this.horizon + ((this.camAlt - alt) / fwd) * this.focal, fwd, right };
    },
  };
}

function groundColour(x, y, height, depth) {
  const fog = clamp(depth / 5200, 0, 0.82);
  const horizonTone = [196, 222, 232];
  let rgb;
  const riverDist = Math.abs(x - riverCentreX(y));
  const lakeD = Math.hypot((x - 150) / 950, (y - 3350) / 1150);
  if ((riverDist < 95 && height < 58) || (lakeD < 0.92 && height < 50)) rgb = [66, 142, 198]; // river / lake
  else if (height < 50) rgb = [214, 196, 140];                                                 // shore sand
  else if (height > 340) rgb = [238, 242, 245];                                                // snowline
  else if (height > 235) rgb = [128, 124, 118];                                                // bare rock
  else if (height > 165) rgb = [62, 102, 66];                                                  // pine slopes
  else {
    const cell = hash2(Math.floor(x / 270), Math.floor(y / 270));                               // patchwork fields
    rgb = cell < 0.34 ? [116, 172, 82] : cell < 0.62 ? [152, 190, 92] : cell < 0.84 ? [206, 184, 96] : [92, 148, 76];
  }
  const jitter = 0.94 + hash2(Math.floor(x / 135), Math.floor(y / 135)) * 0.12;
  return mix(rgb.map((v) => Math.min(255, v * jitter)), horizonTone, fog);
}

function drawSky(ctx, cam, storm, time) {
  const { w, h, horizon } = cam;
  const grad = ctx.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
  if (storm) { grad.addColorStop(0, '#3d4a57'); grad.addColorStop(1, '#8fa3ad'); }
  else { grad.addColorStop(0, '#4fa8d8'); grad.addColorStop(0.65, '#9fd4ec'); grad.addColorStop(1, '#e8f4f8'); }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  if (!storm) { // sun with halo
    const sx = w * 0.8, sy = h * 0.14;
    const halo = ctx.createRadialGradient(sx, sy, 8, sx, sy, 150);
    halo.addColorStop(0, 'rgba(255,244,196,0.95)'); halo.addColorStop(0.25, 'rgba(255,236,170,0.45)'); halo.addColorStop(1, 'rgba(255,236,170,0)');
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(sx, sy, 150, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(sx, sy, 34, 0, 7); ctx.fill();
  }
  // Distant ridge silhouette sampled from the real terrain function.
  ctx.fillStyle = storm ? 'rgba(70,84,94,0.85)' : 'rgba(110,150,175,0.75)';
  ctx.beginPath(); ctx.moveTo(0, horizon + 4);
  for (let i = 0; i <= 24; i++) {
    const lat = (i / 24 - 0.5) * 13000;
    const wx = cam.state.x + cam.sinH * 6200 + cam.cosH * lat;
    const wy = cam.state.y + cam.cosH * 6200 - cam.sinH * lat;
    const p = cam.project(wx, wy, terrainHeight(wx, wy, cam.state.route));
    ctx.lineTo((i / 24) * w, p ? Math.min(p.y, horizon + 4) : horizon);
  }
  ctx.lineTo(w, horizon + 4); ctx.closePath(); ctx.fill();
  if (storm) { // rain streaks
    ctx.strokeStyle = 'rgba(220,235,245,0.5)'; ctx.lineWidth = 2; ctx.beginPath();
    for (let i = 0; i < 90; i++) {
      const rx = (hash2(i, 3) * w + time * 260) % w, ry = (hash2(i, 9) * h + time * 720) % h;
      ctx.moveTo(rx, ry); ctx.lineTo(rx - 7, ry + 22);
    }
    ctx.stroke();
  }
}

function drawTerrain(ctx, cam) {
  const depths = [26, 48, 78, 118, 172, 242, 332, 452, 612, 826, 1110, 1480, 1960, 2580, 3380, 4420, 5800];
  const lats = [];
  for (let i = -12; i <= 12; i++) lats.push(i * 0.145);
  const rows = depths.map((depth) => lats.map((latFrac) => {
    const lat = latFrac * depth;
    const wx = cam.state.x + cam.sinH * depth + cam.cosH * lat;
    const wy = cam.state.y + cam.cosH * depth - cam.sinH * lat;
    const height = terrainHeight(wx, wy, cam.state.route);
    return { wx, wy, height, depth, p: cam.project(wx, wy, height) };
  }));
  for (let r = rows.length - 2; r >= 0; r--) {
    for (let c = 0; c < lats.length - 1; c++) {
      const a = rows[r][c], b = rows[r][c + 1], d = rows[r + 1][c + 1], e = rows[r + 1][c];
      if (!a.p || !b.p || !d.p || !e.p) continue;
      ctx.fillStyle = groundColour((a.wx + d.wx) / 2, (a.wy + d.wy) / 2, (a.height + d.height) / 2, a.depth);
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y); ctx.lineTo(d.p.x, d.p.y); ctx.lineTo(e.p.x, e.p.y);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawTownAndTrees(ctx, cam) {
  // Rooftop blocks on the town plateau west of the valley.
  for (let i = 0; i < 46; i++) {
    const bx = -1050 + (hash2(i, 21) - 0.5) * 780;
    const by = 2500 + (hash2(i, 33) - 0.5) * 780;
    const base = terrainHeight(bx, by, cam.state.route);
    const top = cam.project(bx, by, base + 26 + hash2(i, 7) * 30);
    const foot = cam.project(bx, by, base);
    if (!top || !foot || top.fwd > 2600) continue;
    const bw = clamp(5200 / top.fwd, 4, 62);
    ctx.fillStyle = ['#c9b8a3', '#b7a58e', '#d8c9b4', '#a89a86'][i % 4];
    ctx.fillRect(top.x - bw / 2, top.y, bw, Math.max(foot.y - top.y, 2));
    ctx.fillStyle = '#8a4f3a';
    ctx.beginPath(); ctx.moveTo(top.x - bw / 2 - 2, top.y); ctx.lineTo(top.x, top.y - bw * 0.32); ctx.lineTo(top.x + bw / 2 + 2, top.y); ctx.closePath(); ctx.fill();
  }
  // Pine cones scattered in deterministic cells around the aircraft.
  const cell = 260;
  const cx0 = Math.floor(cam.state.x / cell), cy0 = Math.floor(cam.state.y / cell);
  for (let gx = cx0 - 5; gx <= cx0 + 5; gx++) for (let gy = cy0 - 5; gy <= cy0 + 7; gy++) {
    if (hash2(gx, gy) < 0.3) continue;
    const tx = gx * cell + hash2(gx, gy + 50) * cell, ty = gy * cell + hash2(gx + 50, gy) * cell;
    const ground = terrainHeight(tx, ty, cam.state.route);
    if (ground < 52 || ground > 300) continue;
    const top = cam.project(tx, ty, ground + 34), foot = cam.project(tx, ty, ground);
    if (!top || !foot || top.fwd > 1900 || top.fwd < 40) continue;
    const tw = clamp(2600 / top.fwd, 3, 42);
    ctx.fillStyle = '#2e5d3a';
    ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(foot.x - tw / 2, foot.y); ctx.lineTo(foot.x + tw / 2, foot.y); ctx.closePath(); ctx.fill();
  }
}

function drawClouds(ctx, cam, storm) {
  const cell = 1050;
  const cx0 = Math.floor(cam.state.x / cell), cy0 = Math.floor(cam.state.y / cell);
  for (let gx = cx0 - 3; gx <= cx0 + 3; gx++) for (let gy = cy0 - 2; gy <= cy0 + 4; gy++) {
    if (hash2(gx + 90, gy) < 0.35) continue;
    const wx = gx * cell + hash2(gx, gy + 9) * cell, wy = gy * cell + hash2(gx + 9, gy) * cell;
    const p = cam.project(wx, wy, 540 + hash2(gx, gy + 3) * 190);
    if (!p || p.fwd > 6500 || p.fwd < 260) continue;
    const s = clamp(52000 / p.fwd, 14, 150);
    ctx.fillStyle = storm ? 'rgba(90,104,114,0.88)' : 'rgba(255,255,255,0.92)';
    for (const [ox, oy, r] of [[0, 0, 1], [-0.85, 0.16, 0.68], [0.85, 0.14, 0.74], [0.25, -0.3, 0.62]]) {
      ctx.beginPath(); ctx.ellipse(p.x + ox * s, p.y + oy * s * 0.5, s * r, s * r * 0.42, 0, 0, 7); ctx.fill();
    }
  }
}

function drawRunway(ctx, cam, rx, ry, label) {
  const corners = [[-46, -520], [46, -520], [46, 520], [-46, 520]]
    .map(([ox, oy]) => cam.project(rx + ox, ry + oy, 42));
  if (corners.some((p) => !p)) return;
  ctx.fillStyle = '#3c434a';
  ctx.beginPath(); corners.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#f4f6f7'; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = '#ffffff'; ctx.setLineDash([16, 14]); ctx.lineWidth = 4;
  const a = cam.project(rx, ry - 500, 42), b = cam.project(rx, ry + 500, 42);
  if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  ctx.setLineDash([]);
  // Threshold bars + approach lights.
  ctx.fillStyle = '#ffffff';
  for (let i = -2; i <= 2; i++) {
    const p = cam.project(rx + i * 16, ry - 470, 42);
    if (p) ctx.fillRect(p.x - 3, p.y - 2, 6, 10);
  }
  for (let i = 1; i <= 5; i++) {
    const p = cam.project(rx, ry - 520 - i * 70, 44);
    if (p) { ctx.fillStyle = i % 2 ? '#ffd76a' : '#7ee787'; ctx.beginPath(); ctx.arc(p.x, p.y, clamp(900 / p.fwd, 2, 6), 0, 7); ctx.fill(); }
  }
  const centre = cam.project(rx, ry, 42);
  if (label && centre && centre.fwd < 3200) {
    ctx.font = '700 21px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(11,29,46,0.75)';
    const tw = ctx.measureText(label).width + 22;
    ctx.beginPath(); ctx.roundRect(centre.x - tw / 2, centre.y - 44, tw, 30, 8); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(label, centre.x, centre.y - 22);
  }
}

function drawRings(ctx, cam, state, time) {
  const rings = state.route.rings;
  for (let i = rings.length - 1; i >= 0; i--) {
    const [x, y, alt] = rings[i];
    const p = cam.project(x, y, alt);
    if (!p || p.fwd > 5200) continue;
    const r = clamp((RING_RADIUS / p.fwd) * cam.focal, 7, 340);
    const isNext = i === state.ringsDone && state.mode.id !== 'free';
    const done = i < state.ringsDone;
    ctx.save();
    if (isNext) {
      const pulse = 1 + Math.sin(time * 5) * 0.045;
      ctx.strokeStyle = 'rgba(242,179,61,0.4)'; ctx.lineWidth = Math.max(r * 0.34, 7);
      ctx.beginPath(); ctx.arc(p.x, p.y, r * pulse, 0, 7); ctx.stroke();
      ctx.strokeStyle = GOLD; ctx.lineWidth = Math.max(r * 0.15, 5);
      ctx.beginPath(); ctx.arc(p.x, p.y, r * pulse, 0, 7); ctx.stroke();
      ctx.strokeStyle = '#fff7e0'; ctx.lineWidth = 2.5; ctx.setLineDash([10, 8]);
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.8 * pulse, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      // Chevrons on the ring so it reads as a gate, not a circle graphic.
      ctx.fillStyle = GOLD;
      for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        const cxp = p.x + Math.cos(a) * r * pulse, cyp = p.y + Math.sin(a) * r * pulse;
        ctx.beginPath(); ctx.arc(cxp, cyp, Math.max(r * 0.09, 4), 0, 7); ctx.fill();
      }
      ctx.font = '800 24px system-ui, sans-serif'; ctx.textAlign = 'center';
      const label = `RING ${i + 1} · ${Math.round(p.fwd)} m`;
      const tw = ctx.measureText(label).width + 24;
      ctx.fillStyle = 'rgba(11,29,46,0.82)';
      ctx.beginPath(); ctx.roundRect(p.x - tw / 2, p.y + r + 14, tw, 34, 9); ctx.fill();
      ctx.fillStyle = '#ffd76a'; ctx.fillText(label, p.x, p.y + r + 38);
    } else {
      ctx.strokeStyle = done ? 'rgba(80,220,140,0.75)' : 'rgba(235,245,250,0.55)';
      ctx.lineWidth = clamp(r * 0.11, 2.5, 9);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
    }
    ctx.restore();
  }
}

function drawPlane(ctx, cam, state, time) {
  const { w, h } = cam;
  // Ground shadow first.
  const shadow = cam.project(state.x, state.y, terrainHeight(state.x, state.y, state.route));
  if (shadow && shadow.fwd > 10) {
    const agl = clamp(state.alt - terrainHeight(state.x, state.y, state.route), 0, 500);
    ctx.fillStyle = `rgba(20,40,30,${clamp(0.4 - agl / 1600, 0.06, 0.4)})`;
    ctx.beginPath(); ctx.ellipse(shadow.x, shadow.y + 26, 120, 20, 0, 0, 7); ctx.fill();
  }
  const px = w / 2 + state.roll * 46;
  const py = h * 0.735 - state.pitch * 74;
  const s = (h / 720) * 1.16;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.roll * 0.5);
  ctx.scale(s, s);
  const body = state.plane.colour;
  // Exhaust / ram-air glow at the tail tells the fuel story at a glance.
  if (state.fuelState === 'REFILLING') {
    ctx.fillStyle = 'rgba(55,213,232,0.5)';
    ctx.beginPath(); ctx.ellipse(0, 66, 44, 26 + Math.sin(time * 18) * 5, 0, 0, 7); ctx.fill();
  } else if (state.fuelState === 'BURNING') {
    ctx.fillStyle = 'rgba(255,138,60,0.55)';
    ctx.beginPath(); ctx.ellipse(0, 68, 34, 30 + Math.sin(time * 22) * 7, 0, 0, 7); ctx.fill();
  }
  // Main wing (swept, seen from behind-below) with aileron shading.
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-196, 26); ctx.lineTo(-34, -16); ctx.lineTo(34, -16); ctx.lineTo(196, 26);
  ctx.lineTo(188, 44); ctx.lineTo(30, 12); ctx.lineTo(-30, 12); ctx.lineTo(-188, 44);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath(); ctx.moveTo(-188, 44); ctx.lineTo(-30, 12); ctx.lineTo(30, 12); ctx.lineTo(188, 44); ctx.lineTo(184, 52); ctx.lineTo(-184, 52); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-196, 22, 26, 9); ctx.fillRect(170, 22, 26, 9);
  // Tailplane + fin.
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.moveTo(-78, 62); ctx.lineTo(-14, 44); ctx.lineTo(14, 44); ctx.lineTo(78, 62); ctx.lineTo(70, 74); ctx.lineTo(-70, 74); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-7, 66); ctx.lineTo(0, 6); ctx.lineTo(9, 66); ctx.closePath(); ctx.fill();
  ctx.fillStyle = GOLD; ctx.beginPath(); ctx.moveTo(-4, 30); ctx.lineTo(0, 8); ctx.lineTo(5, 30); ctx.closePath(); ctx.fill();
  // Fuselage tapering to the nose, canopy, lit instrument panel.
  const fus = ctx.createLinearGradient(0, -96, 0, 72);
  fus.addColorStop(0, '#f5f7f8'); fus.addColorStop(0.55, body); fus.addColorStop(1, '#5b6670');
  ctx.fillStyle = fus;
  ctx.beginPath();
  ctx.moveTo(0, -98); ctx.quadraticCurveTo(27, -70, 25, -8); ctx.quadraticCurveTo(23, 44, 12, 70);
  ctx.lineTo(-12, 70); ctx.quadraticCurveTo(-23, 44, -25, -8); ctx.quadraticCurveTo(-27, -70, 0, -98);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#17384f';
  ctx.beginPath(); ctx.ellipse(0, -52, 16, 30, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(150,220,250,0.75)';
  ctx.beginPath(); ctx.ellipse(-5, -62, 7, 17, -0.25, 0, 7); ctx.fill();
  // Instrument glow dots inside the canopy rim.
  const lit = state.fuelState === 'REFILLING' ? CYAN : state.fuelState === 'BURNING' ? ORANGE : '#9fe8a8';
  ctx.fillStyle = lit;
  for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.arc(i * 7, -24, 2.6, 0, 7); ctx.fill(); }
  // Propeller disc at the nose.
  ctx.strokeStyle = 'rgba(240,248,252,0.34)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(0, -98, 44, 12, 0, 0, 7); ctx.stroke();
  ctx.fillStyle = '#2c343b'; ctx.beginPath(); ctx.arc(0, -98, 8, 0, 7); ctx.fill();
  // Nav lights: red port, green starboard, blinking strobe.
  ctx.fillStyle = '#ff4d4d'; ctx.beginPath(); ctx.arc(-196, 30, 6, 0, 7); ctx.fill();
  ctx.fillStyle = '#3dff7a'; ctx.beginPath(); ctx.arc(196, 30, 6, 0, 7); ctx.fill();
  if (Math.sin(time * 6) > 0.72) { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 72, 6, 0, 7); ctx.fill(); }
  ctx.restore();
}

function panel(ctx, x, y, w, h, alpha = 0.8) {
  ctx.fillStyle = `rgba(9,26,40,${alpha})`;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1.5; ctx.stroke();
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function drawHud(ctx, cam, state, logLines) {
  const { w, h } = cam;
  // Rule banner + live fuel-state chip.
  ctx.textAlign = 'center';
  ctx.font = '800 19px system-ui, sans-serif';
  const bw = ctx.measureText(RULE_BANNER).width + 40;
  panel(ctx, w / 2 - bw / 2, 14, bw, 42, 0.86);
  ctx.fillStyle = '#ffffff'; ctx.fillText(RULE_BANNER, w / 2, 42);
  const chip = { BURNING: ['▲ BURNING FUEL', ORANGE], REFILLING: ['▼ REFILLING — RAM AIR', CYAN], GLIDING: ['● GLIDING — NO BURN', '#9fe8a8'], EMPTY: ['✕ TANK EMPTY — DIVE!', '#ff5d5d'] }[state.fuelState];
  ctx.font = '800 23px system-ui, sans-serif';
  const cw = ctx.measureText(chip[0]).width + 36;
  ctx.fillStyle = 'rgba(9,26,40,0.88)';
  ctx.beginPath(); ctx.roundRect(w / 2 - cw / 2, 68, cw, 40, 20); ctx.fill();
  ctx.strokeStyle = chip[1]; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = chip[1]; ctx.fillText(chip[0], w / 2, 96);

  // Left instruments: altitude, speed, heading — big enough at 768x480.
  panel(ctx, 16, 16, 238, 176);
  ctx.textAlign = 'left';
  const hdg = ((Math.round(state.heading * 180 / Math.PI) % 360) + 360) % 360;
  const rows = [
    ['ALT', `${Math.round(state.alt)} m`],
    ['SPD', `${Math.round(state.speed)} m/s`],
    ['HDG', `${String(hdg).padStart(3, '0')}°`],
  ];
  rows.forEach(([label, value], i) => {
    ctx.font = '700 20px system-ui, sans-serif'; ctx.fillStyle = '#8fc3dd';
    ctx.fillText(label, 36, 58 + i * 52);
    ctx.font = '800 37px ui-monospace, monospace'; ctx.fillStyle = '#ffffff';
    ctx.fillText(value, 104, 60 + i * 52);
  });

  // Right: fuel gauge, ring progress, timer, route.
  panel(ctx, w - 306, 16, 290, 176);
  ctx.font = '700 20px system-ui, sans-serif'; ctx.fillStyle = '#8fc3dd';
  ctx.fillText('FUEL', w - 286, 50);
  ctx.font = '800 30px ui-monospace, monospace'; ctx.fillStyle = '#ffffff'; ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(state.fuel)}/${state.plane.tank}`, w - 36, 52);
  ctx.textAlign = 'left';
  const frac = clamp(state.fuel / state.plane.tank, 0, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(w - 286, 62, 250, 24, 7); ctx.fill();
  ctx.fillStyle = state.fuelState === 'REFILLING' ? CYAN : frac < 0.22 ? '#ff5d5d' : GOLD;
  if (frac > 0) { ctx.beginPath(); ctx.roundRect(w - 286, 62, Math.max(250 * frac, 10), 24, 7); ctx.fill(); }
  ctx.font = '800 27px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
  const ringText = state.mode.id === 'free' ? 'FREE FLIGHT' : `RING ${Math.min(state.ringsDone + 1, 6)}/6`;
  ctx.fillText(state.phase === 'landed' || state.ringsDone >= 6 ? 'LAND AT STRIP' : ringText, w - 286, 126);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i < state.ringsDone ? '#51dc8c' : i === state.ringsDone ? GOLD : 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.arc(w - 128 + i * 19, 118, 7, 0, 7); ctx.fill();
  }
  ctx.font = '600 19px system-ui, sans-serif'; ctx.fillStyle = '#cfe6f2';
  ctx.fillText(`${state.route.name} · ${fmtTime(state.time)}`, w - 286, 162);

  // Compass strip under the chip.
  const stripW = 380, stripX = w / 2 - stripW / 2, stripY = 118;
  panel(ctx, stripX, stripY, stripW, 36, 0.62);
  ctx.font = '800 19px system-ui, sans-serif'; ctx.textAlign = 'center';
  for (let deg = 0; deg < 360; deg += 30) {
    const off = wrapAngle((deg * Math.PI / 180) - state.heading) * 180 / Math.PI;
    if (Math.abs(off) > 62) continue;
    const x = w / 2 + off * 2.9;
    const name = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] ?? String(deg / 10);
    ctx.fillStyle = deg === 0 ? GOLD : '#d9edf6';
    ctx.fillText(name, x, stripY + 25);
  }
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.moveTo(w / 2 - 8, stripY + 36); ctx.lineTo(w / 2 + 8, stripY + 36); ctx.lineTo(w / 2, stripY + 47); ctx.closePath(); ctx.fill();

  // Target direction arrow when the next ring/strip is off-centre.
  const target = nextTarget(state);
  const bearing = wrapAngle(Math.atan2(target.x - state.x, target.y - state.y) - state.heading);
  if (Math.abs(bearing) > 0.34 && state.phase === 'flying') {
    const ax = w / 2 + Math.sign(bearing) * (w * 0.36), ay = h * 0.4;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(Math.sign(bearing) * Math.PI / 2);
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(19, 16); ctx.lineTo(-19, 16); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.font = '800 21px system-ui, sans-serif'; ctx.fillStyle = '#fff';
    ctx.fillText(target.kind === 'ring' ? `RING ${target.index + 1}` : 'STRIP', ax, ay + 52);
  }

  // Mini flight log, bottom-left.
  const lines = logLines.slice(-3);
  if (lines.length) {
    panel(ctx, 16, h - 24 - lines.length * 27, 470, 18 + lines.length * 27, 0.72);
    ctx.textAlign = 'left'; ctx.font = '600 19px system-ui, sans-serif'; ctx.fillStyle = '#d9edf6';
    lines.forEach((line, i) => ctx.fillText(`▸ ${line}`, 34, h - 32 - (lines.length - 1 - i) * 27));
  }
  ctx.textAlign = 'right'; ctx.font = '600 18px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('↑↓ pitch · ←→ roll · Shift throttle · M mute', w - 20, h - 18);

  // Centre prompts.
  ctx.textAlign = 'center';
  if (state.phase === 'takeoff') {
    ctx.font = '800 34px system-ui, sans-serif';
    panel(ctx, w / 2 - 330, h * 0.56, 660, 58, 0.85);
    ctx.fillStyle = '#fff';
    ctx.fillText(state.speed > 44 ? 'ROTATE — PULL ↑ TO CLIMB' : 'HOLD SHIFT — THROTTLE UP THE STRIP', w / 2, h * 0.56 + 40);
  } else if (state.phase === 'flying' && state.speed < 34) {
    ctx.font = '800 36px system-ui, sans-serif'; ctx.fillStyle = '#ff5d5d';
    ctx.fillText('STALL — NOSE DOWN, DIVE FOR SPEED', w / 2, h * 0.3);
  } else if (state.phase === 'flying' && state.fuel < state.plane.tank * 0.18 && state.fuelState !== 'REFILLING') {
    ctx.font = '800 32px system-ui, sans-serif'; ctx.fillStyle = '#ffd76a';
    ctx.fillText('LOW FUEL — DIVE STEEP TO REFILL', w / 2, h * 0.3);
  }
  if (state.ringFlash > 0) {
    ctx.font = '900 54px system-ui, sans-serif'; ctx.fillStyle = '#51dc8c';
    ctx.fillText(`RING ${state.ringsDone}/6 ✓`, w / 2, h * 0.34);
  }
}

export function drawFlight(ctx, state, logLines, time, hud = true) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const cam = makeCamera(state, w, h);
  const storm = state.mode.id === 'storm';
  drawSky(ctx, cam, storm, time);
  drawTerrain(ctx, cam);
  drawTownAndTrees(ctx, cam);
  drawRunway(ctx, cam, 0, 0, state.route.from);
  drawRunway(ctx, cam, state.route.runway[0], state.route.runway[1], `${state.route.to} ▼ LAND`);
  drawRings(ctx, cam, state, time);
  drawClouds(ctx, cam, storm);
  drawPlane(ctx, cam, state, time);
  if (hud) drawHud(ctx, cam, state, logLines);
}

// ---- title / result screens ----------------------------------------------
export function titleButtons(w, h) {
  return {
    takeoff: { x: w / 2 - 190, y: h - 92, w: 380, h: 62, label: '▶  TAKE OFF  (Enter)' },
    modes: MODES.map((m, i) => ({ x: w / 2 - 300 + i * 204, y: 252, w: 192, h: 84, id: m.id })),
    routes: ROUTES.map((r, i) => ({ x: 36, y: 268 + i * 43, w: 288, h: 38, id: r.id })),
    planes: PLANES.map((p, i) => ({ x: w - 324, y: 268 + i * 56, w: 288, h: 50, id: p.id })),
  };
}

export function drawTitle(ctx, sel, logSummaryText, time) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  // Scenic backdrop: a parked viewpoint over the valley.
  const backdrop = {
    x: -260, y: -1250, alt: 330, heading: 0.12, pitch: -0.05, roll: 0,
    route: ROUTES[sel.route], mode: MODES[sel.mode], plane: PLANES[sel.plane],
    fuel: PLANES[sel.plane].tank, fuelState: 'GLIDING', ringsDone: 0, phase: 'flying', speed: 0, time: 0,
  };
  const cam = makeCamera(backdrop, w, h);
  drawSky(ctx, cam, sel.mode === 2, time);
  drawTerrain(ctx, cam);
  drawTownAndTrees(ctx, cam);
  drawRunway(ctx, cam, 0, 0, '');
  drawClouds(ctx, cam, sel.mode === 2);
  ctx.fillStyle = 'rgba(7,22,36,0.34)'; ctx.fillRect(0, 0, w, h);

  ctx.textAlign = 'center';
  ctx.font = '900 84px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(9,26,40,0.55)'; ctx.fillText('DIVEFUEL SKIES', w / 2 + 3, 103);
  ctx.fillStyle = '#ffffff'; ctx.fillText('DIVEFUEL SKIES', w / 2, 100);
  ctx.font = '800 24px system-ui, sans-serif';
  const bw = ctx.measureText(RULE_BANNER).width + 44;
  panel(ctx, w / 2 - bw / 2, 122, bw, 48, 0.9);
  ctx.fillStyle = GOLD; ctx.fillText(RULE_BANNER, w / 2, 155);
  ctx.font = '700 24px system-ui, sans-serif'; ctx.fillStyle = '#eaf6fc';
  ctx.fillText(`${ROUTES.length} routes · ${totalRings()} rings · ${PLANES.length} planes · ${FEATS.length} feats · ${MODES.length} modes · flight log`, w / 2, 208);

  const btns = titleButtons(w, h);
  // Mode cards (centre).
  MODES.forEach((mode, i) => {
    const b = btns.modes[i], active = i === sel.mode;
    panel(ctx, b.x, b.y, b.w, b.h, active ? 0.94 : 0.78);
    if (active) { ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 14); ctx.stroke(); }
    ctx.font = '800 25px system-ui, sans-serif'; ctx.fillStyle = active ? GOLD : '#fff';
    ctx.fillText(`${i + 1} ${mode.name}`, b.x + b.w / 2, b.y + 36);
    ctx.font = '600 16px system-ui, sans-serif'; ctx.fillStyle = '#cfe6f2';
    wrapText(ctx, mode.blurb, b.x + b.w / 2, b.y + 60, b.w - 22, 19, 2);
  });
  // Route list (left).
  ctx.textAlign = 'left'; ctx.font = '800 22px system-ui, sans-serif'; ctx.fillStyle = '#fff';
  ctx.fillText('ROUTE  ← →', 36, 252);
  ROUTES.forEach((route, i) => {
    const b = btns.routes[i], active = i === sel.route;
    if (active) { ctx.fillStyle = 'rgba(242,179,61,0.92)'; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 9); ctx.fill(); }
    else panel(ctx, b.x, b.y, b.w, b.h, 0.68);
    ctx.font = '700 21px system-ui, sans-serif'; ctx.fillStyle = active ? INK : '#eaf6fc';
    ctx.fillText(`${i + 1}. ${route.name}`, b.x + 14, b.y + 26);
    ctx.textAlign = 'right'; ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillText('6 rings', b.x + b.w - 12, b.y + 26); ctx.textAlign = 'left';
  });
  // Plane list (right) with stat bars.
  ctx.font = '800 22px system-ui, sans-serif'; ctx.fillStyle = '#fff';
  ctx.fillText('PLANE  ↑ ↓', w - 324, 252);
  PLANES.forEach((plane, i) => {
    const b = btns.planes[i], active = i === sel.plane;
    panel(ctx, b.x, b.y, b.w, b.h, active ? 0.94 : 0.72);
    if (active) { ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 12); ctx.stroke(); }
    ctx.fillStyle = plane.colour; ctx.beginPath(); ctx.arc(b.x + 24, b.y + 25, 11, 0, 7); ctx.fill();
    ctx.font = '800 22px system-ui, sans-serif'; ctx.fillStyle = '#fff';
    ctx.fillText(plane.name, b.x + 46, b.y + 24);
    ctx.font = '600 16px system-ui, sans-serif'; ctx.fillStyle = '#cfe6f2';
    ctx.fillText(`SPD ${plane.speed} · TANK ${plane.tank} · REFILL ${plane.refill}/s`, b.x + 46, b.y + 44);
  });
  // Selected route blurb + log summary + takeoff button.
  ctx.textAlign = 'center';
  panel(ctx, w / 2 - 292, 356, 584, 150, 0.82);
  ctx.font = '800 27px system-ui, sans-serif'; ctx.fillStyle = GOLD;
  ctx.fillText(`${ROUTES[sel.route].name}: ${ROUTES[sel.route].from} → ${ROUTES[sel.route].to}`, w / 2, 398);
  ctx.font = '600 21px system-ui, sans-serif'; ctx.fillStyle = '#eaf6fc';
  wrapText(ctx, ROUTES[sel.route].blurb, w / 2, 430, 540, 26, 2);
  ctx.font = '600 20px system-ui, sans-serif'; ctx.fillStyle = '#a9d3e8';
  ctx.fillText(`Climb on fuel · dive to refill · ${PLANES[sel.plane].blurb}`, w / 2, 486);
  panel(ctx, w / 2 - 292, 518, 584, 86, 0.82);
  ctx.font = '700 19px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
  wrapText(ctx, logSummaryText, w / 2, 548, 548, 23, 2);
  ctx.font = '600 17px system-ui, sans-serif'; ctx.fillStyle = '#cfe6f2';
  ctx.fillText('↑ climb burns · ↓ dive refills · ← → roll · Shift throttle · drag to steer', w / 2, 588);
  const t = btns.takeoff;
  ctx.fillStyle = GOLD; ctx.beginPath(); ctx.roundRect(t.x, t.y, t.w, t.h, 16); ctx.fill();
  ctx.font = '900 30px system-ui, sans-serif'; ctx.fillStyle = INK;
  ctx.fillText(t.label, w / 2, t.y + 42);
}

function wrapText(ctx, text, cx, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) { lines.push(line); line = word; }
    else line = trial;
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((l, i) => ctx.fillText(l, cx, y + i * lineHeight));
}

export function resultButtons(w, h) {
  return [
    { id: 'next', x: w / 2 - 390, y: h - 108, w: 240, h: 58, label: 'Next route ⏎' },
    { id: 'again', x: w / 2 - 120, y: h - 108, w: 240, h: 58, label: 'Fly again (R)' },
    { id: 'title', x: w / 2 + 150, y: h - 108, w: 240, h: 58, label: 'Title (T)' },
  ];
}

export function drawResult(ctx, state, score, feats, logLines, time) {
  drawFlight(ctx, state, logLines, time, false);
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.fillStyle = 'rgba(7,22,36,0.45)'; ctx.fillRect(0, 0, w, h);
  const won = state.phase === 'landed';
  panel(ctx, w / 2 - 430, 92, 860, 452, 0.94);
  ctx.textAlign = 'center';
  ctx.font = '900 62px system-ui, sans-serif';
  ctx.fillStyle = won ? '#51dc8c' : '#ff7a6b';
  ctx.fillText(won ? '✓ LANDED — ROUTE COMPLETE' : state.phase === 'crashed' ? '✕ CRASHED' : '✕ FLIGHT FAILED', w / 2, 168);
  ctx.font = '700 25px system-ui, sans-serif'; ctx.fillStyle = '#eaf6fc';
  ctx.fillText(won ? `${state.route.from} → ${state.route.to} in the ${state.plane.name}` : state.failReason, w / 2, 208);
  ctx.font = '800 34px ui-monospace, monospace'; ctx.fillStyle = GOLD;
  ctx.fillText(`SCORE ${score}`, w / 2, 258);
  ctx.font = '600 23px system-ui, sans-serif'; ctx.fillStyle = '#d9edf6';
  ctx.fillText(`Rings ${state.ringsDone}/6 · Time ${fmtTime(state.time)} · Fuel left ${Math.round(state.fuel)}/${state.plane.tank} · Refuelled by diving ${Math.round(state.stats.refilled)}`, w / 2, 300);
  ctx.fillText(`Max altitude ${Math.round(state.stats.maxAlt)} m · Top speed ${Math.round(state.stats.maxSpeed)} m/s · Refill dives ${state.stats.dives}`, w / 2, 334);
  ctx.font = '800 23px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText(`FEATS EARNED ${feats.length}/${FEATS.length}`, w / 2, 382);
  ctx.font = '700 20px system-ui, sans-serif';
  if (feats.length === 0) { ctx.fillStyle = '#a9d3e8'; ctx.fillText('None yet — dive more, climb smarter.', w / 2, 416); }
  feats.slice(0, 8).forEach((feat, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const x = w / 2 - 396 + col * 202, y = 398 + row * 52;
    ctx.fillStyle = 'rgba(242,179,61,0.18)';
    ctx.beginPath(); ctx.roundRect(x, y, 190, 42, 10); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#ffd76a'; ctx.fillText(`★ ${feat.name}`, x + 95, y + 28);
  });
  ctx.font = '600 20px system-ui, sans-serif'; ctx.fillStyle = '#a9d3e8';
  ctx.fillText('Flight written to your log. The dive is your petrol station.', w / 2, 522);
  for (const b of resultButtons(w, h)) {
    ctx.fillStyle = b.id === 'next' ? GOLD : 'rgba(20,48,70,0.95)';
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 14); ctx.fill();
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.fillStyle = b.id === 'next' ? INK : '#ffffff';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + 38);
  }
}
