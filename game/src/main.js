// Divefuel Skies — entry point: screens, input, sound, screenshot staging.
// The rule, once more: the engine burns fuel only while climbing under
// power; a steep dive refills the tank by ram air. Fly climb-dive arcs.

import { ROUTES, PLANES, MODES } from './routes-planes.js';
import { createFlight, stepFlight, autopilotInput, flightScore } from './flight-engine.js';
import { earnedFeats, loadFlightLog, recordFlight, logSummary } from './feats-log.js';
import { drawFlight, drawTitle, drawResult, titleButtons, resultButtons } from './render-sky.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
canvas.width = 1280; canvas.height = 720;

const sel = { route: 0, plane: 0, mode: 0 };
let screen = 'title';           // title | flying | result
let state = null;
let resultFeats = [];
let resultScore = 0;
let muted = false;
let audio = null;
const keys = new Set();
const drag = { active: false, dx: 0, dy: 0, startX: 0, startY: 0 };

function beep(freq, dur = 0.12, type = 'sine', gain = 0.05) {
  if (muted) return;
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    const osc = audio.createOscillator(), amp = audio.createGain();
    osc.type = type; osc.frequency.value = freq;
    amp.gain.setValueAtTime(gain, audio.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    osc.connect(amp).connect(audio.destination);
    osc.start(); osc.stop(audio.currentTime + dur);
  } catch { /* sound is decoration; never break the flight */ }
}

function announce(text) { if (statusEl) statusEl.textContent = text; }

function startFlight() {
  state = createFlight({
    route: ROUTES[sel.route], plane: PLANES[sel.plane], mode: MODES[sel.mode], seed: 7,
  });
  screen = 'flying';
  announce(`Takeoff roll at ${state.route.from}. Hold Shift for throttle, pull up to climb.`);
  beep(220, 0.18, 'triangle');
}

function finishFlight() {
  resultScore = flightScore(state);
  const entry = recordFlight(state, resultScore);
  resultFeats = earnedFeats(state, loadFlightLog());
  screen = 'result';
  announce(state.phase === 'landed'
    ? `Landed at ${state.route.to}. Score ${resultScore}.`
    : `${state.failReason}. Score ${resultScore}.`);
  beep(state.phase === 'landed' ? 880 : 140, 0.35, 'triangle', 0.07);
  return entry;
}

function readInput() {
  let pitch = 0, roll = 0;
  if (keys.has('arrowup') || keys.has('w')) pitch += 1;
  if (keys.has('arrowdown') || keys.has('s')) pitch -= 1;
  if (keys.has('arrowleft') || keys.has('a')) roll -= 1;
  if (keys.has('arrowright') || keys.has('d')) roll += 1;
  if (drag.active) {
    roll += Math.max(-1, Math.min(1, drag.dx / 140));
    pitch += Math.max(-1, Math.min(1, -drag.dy / 140));
  }
  const throttle = (keys.has('shift') || keys.has(' ')) ? 1 : 0.55;
  return {
    pitch: Math.max(-1, Math.min(1, pitch)),
    roll: Math.max(-1, Math.min(1, roll)),
    throttle,
  };
}

function logSummaryText() {
  const summary = logSummary(loadFlightLog());
  if (summary.flights === 0) return 'Flight log: no flights yet — your first landing writes page one.';
  return `Flight log: ${summary.flights} flights · ${summary.landed} landings · best score ${summary.best}`;
}

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  const time = now / 1000;
  if (screen === 'title') {
    drawTitle(ctx, sel, logSummaryText(), time);
  } else if (screen === 'flying' && state) {
    // Fixed substeps keep the flight model stable at any refresh rate.
    let remaining = dt;
    while (remaining > 0 && screen === 'flying') {
      const step = Math.min(remaining, 1 / 60);
      const events = stepFlight(state, readInput(), step);
      for (const event of events) {
        if (event === 'ring') { beep(990, 0.14, 'sine', 0.06); announce(`Ring ${state.ringsDone} of 6 threaded.`); }
        if (event === 'takeoff') { beep(520, 0.2, 'triangle'); announce('Airborne. Climb burns fuel; dive steep to refill.'); }
        if (event === 'dive-refill') beep(660, 0.1, 'sine', 0.035);
        if (event === 'landed' || event === 'crashed' || event === 'failed') finishFlight();
      }
      remaining -= step;
    }
    if (screen === 'flying') drawFlight(ctx, state, state.log, time);
    else drawResult(ctx, state, resultScore, resultFeats, state.log, time);
  } else if (screen === 'result' && state) {
    drawResult(ctx, state, resultScore, resultFeats, state.log, time);
  }
  requestAnimationFrame(frame);
}

// ---- input ----------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
  if (key === 'm') { muted = !muted; announce(muted ? 'Sound muted.' : 'Sound on.'); return; }
  keys.add(key);
  if (screen === 'title') {
    if (key === 'arrowleft') sel.route = (sel.route + ROUTES.length - 1) % ROUTES.length;
    if (key === 'arrowright') sel.route = (sel.route + 1) % ROUTES.length;
    if (key === 'arrowup') sel.plane = (sel.plane + PLANES.length - 1) % PLANES.length;
    if (key === 'arrowdown') sel.plane = (sel.plane + 1) % PLANES.length;
    if (key === '1' || key === '2' || key === '3') sel.mode = Number(key) - 1;
    if (key === 'enter') startFlight();
  } else if (screen === 'result') {
    if (key === 'enter') { sel.route = (sel.route + 1) % ROUTES.length; startFlight(); }
    if (key === 'r') startFlight();
    if (key === 't') screen = 'title';
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (canvas.width / rect.width),
    y: (e.clientY - rect.top) * (canvas.height / rect.height),
  };
}
const inside = (p, b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

canvas.addEventListener('pointerdown', (e) => {
  const p = canvasPoint(e);
  if (screen === 'title') {
    const btns = titleButtons(canvas.width, canvas.height);
    if (inside(p, btns.takeoff)) return startFlight();
    btns.modes.forEach((b, i) => { if (inside(p, b)) sel.mode = i; });
    btns.routes.forEach((b, i) => { if (inside(p, b)) sel.route = i; });
    btns.planes.forEach((b, i) => { if (inside(p, b)) sel.plane = i; });
    return;
  }
  if (screen === 'result') {
    for (const b of resultButtons(canvas.width, canvas.height)) {
      if (!inside(p, b)) continue;
      if (b.id === 'next') { sel.route = (sel.route + 1) % ROUTES.length; startFlight(); }
      if (b.id === 'again') startFlight();
      if (b.id === 'title') screen = 'title';
    }
    return;
  }
  drag.active = true; drag.startX = p.x; drag.startY = p.y; drag.dx = 0; drag.dy = 0;
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag.active) return;
  const p = canvasPoint(e);
  drag.dx = p.x - drag.startX; drag.dy = p.y - drag.startY;
});
window.addEventListener('pointerup', () => { drag.active = false; drag.dx = 0; drag.dy = 0; });

// ---- deterministic screenshot staging (?shot=cover|title|win|loss&seed=7) --
// Each scene is a real engine state reached by scripted inputs, then frozen.
function stageShot(kind, seed) {
  const route = ROUTES[0], plane = PLANES[0];
  if (kind === 'title') {
    drawTitle(ctx, sel, logSummaryText(), 12.5);
    return;
  }
  if (kind === 'cover') {
    state = createFlight({ route, plane, mode: MODES[0], seed });
    // Fly the autopilot through two rings, then commit to a refill dive
    // with ring 3 ahead: the whole rule in one frame.
    let guard = 0;
    while (state.ringsDone < 2 && guard++ < 60 * 240) stepFlight(state, autopilotInput(state), 1 / 60);
    guard = 0;
    while (guard++ < 60 * 30) {
      const [rx, ry] = route.rings[2];
      const dist = Math.hypot(rx - state.x, ry - state.y);
      if (dist < 880 && state.alt > 235) break;
      stepFlight(state, autopilotInput(state), 1 / 60);
    }
    for (let i = 0; i < 78; i++) {
      const auto = autopilotInput(state);
      stepFlight(state, { pitch: -0.92, roll: auto.roll, throttle: 0.12 }, 1 / 60);
    }
    screen = 'flying';
    drawFlight(ctx, state, state.log, 12.5);
    return;
  }
  if (kind === 'win') {
    state = createFlight({ route, plane, mode: MODES[0], seed });
    let guard = 0;
    while (state.phase !== 'landed' && guard++ < 60 * 400) stepFlight(state, autopilotInput(state), 1 / 60);
    resultScore = flightScore(state);
    resultFeats = earnedFeats(state, []);
    screen = 'result';
    drawResult(ctx, state, resultScore, resultFeats, state.log, 12.5);
    return;
  }
  // loss: storm run, then a pilot who only climbs — tank dry, glide, terrain.
  state = createFlight({ route: ROUTES[7], plane, mode: MODES[2], seed });
  let guard = 0;
  while (state.ringsDone < 3 && guard++ < 60 * 300) stepFlight(state, autopilotInput(state), 1 / 60);
  guard = 0;
  while (!['landed', 'crashed', 'failed'].includes(state.phase) && guard++ < 60 * 400) {
    stepFlight(state, { pitch: 0.92, roll: 0.12, throttle: 1 }, 1 / 60);
  }
  resultScore = flightScore(state);
  resultFeats = earnedFeats(state, []);
  screen = 'result';
  drawResult(ctx, state, resultScore, resultFeats, state.log, 12.5);
}

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) {
  stageShot(shot, Number(params.get('seed') ?? 7));
} else {
  requestAnimationFrame(frame);
}
