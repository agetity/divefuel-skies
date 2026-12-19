// Divefuel Skies — pure flight engine (no DOM, no rendering, no Math.random).
//
// THE RULE: the engine burns fuel only while climbing under power.
// A steep dive ram-feeds air through the intakes and refills the tank.
// Level flight neither burns nor refills, but speed bleeds away, so the
// fast line between rings is a chain of climb-dive arcs: climb on fuel,
// dive to refill, climb again. Dive is your petrol station.

import { RINGS_PER_ROUTE } from './routes-planes.js';

export const RING_RADIUS = 58;          // metres; fly within this of a ring centre
export const BURN_PITCH = 0.07;         // radians nose-up before fuel burns
export const REFILL_PITCH = -0.22;      // radians nose-down before ram-air refills
export const AIRFIELD_ELEVATION = 40;   // both runways sit at this height

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const TAU = Math.PI * 2;
export function wrapAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }

// Deterministic terrain: valley floor, side ridges, a snaking river,
// a lake basin and a flattened town plateau. Same answer every run.
export function terrainHeight(x, y, route = null) {
  let h = 62
    + 26 * Math.sin(x * 0.00055 + 1.7) * Math.cos(y * 0.00042)
    + 16 * Math.sin((x + y) * 0.0011);
  const ridge = Math.max(0, (Math.abs(x) - 1500) / 1600);
  h += ridge * ridge * 420 * (0.75 + 0.25 * Math.sin(y * 0.0008 + x * 0.0002));
  const north = Math.max(0, (y - 6800) / 1800);
  h += north * north * 380;
  const riverX = 520 * Math.sin(y * 0.00045 + 0.4);
  const riverDist = Math.abs(x - riverX);
  if (riverDist < 260) h = Math.min(h, 44 + riverDist * 0.16);
  const lakeD = Math.hypot((x - 150) / 950, (y - 3350) / 1150);
  if (lakeD < 1) h = Math.min(h, 40 + lakeD * 26);
  const townD = Math.hypot(x + 1050, y - 2500);
  if (townD < 700) h = h * (townD / 700) + 58 * (1 - townD / 700);
  // Flatten both airfields so take-off and landing have a real strip.
  const strips = [[0, 0]];
  if (route) strips.push(route.runway);
  for (const [sx, sy] of strips) {
    const d = Math.hypot(x - sx, y - sy);
    if (d < 950) { const t = clamp((d - 300) / 650, 0, 1); h = AIRFIELD_ELEVATION * (1 - t) + h * t; }
  }
  return h;
}

export function riverCentreX(y) { return 520 * Math.sin(y * 0.00045 + 0.4); }

export function createFlight({ route, plane, mode, seed = 7 }) {
  return {
    route, plane, mode, seed,
    phase: 'takeoff',           // takeoff | flying | landed | crashed | failed
    failReason: '',
    x: 0, y: -320, alt: AIRFIELD_ELEVATION + 2,
    heading: 0, pitch: 0, roll: 0, speed: 0,
    fuel: plane.tank, fuelState: 'GLIDING',
    ringsDone: 0, ringFlash: 0,
    time: 0, windX: 0,
    stats: {
      maxAlt: 0, maxSpeed: 0, refilled: 0, burned: 0, dives: 0,
      lowestFuel: plane.tank, ringsThreaded: 0, stormSeconds: 0,
    },
    log: [`${route.from} — engine start, ${plane.name} fuelled`],
  };
}

export function nextTarget(state) {
  if (state.mode.id !== 'free' && state.ringsDone < RINGS_PER_ROUTE) {
    const [x, y, alt] = state.route.rings[state.ringsDone];
    return { kind: 'ring', x, y, alt, index: state.ringsDone };
  }
  const [x, y] = state.route.runway;
  return { kind: 'runway', x, y: y - 220, alt: AIRFIELD_ELEVATION + 4, index: -1 };
}

export function stepFlight(state, input, dt) {
  const events = [];
  if (state.phase === 'landed' || state.phase === 'crashed' || state.phase === 'failed') return events;
  const plane = state.plane;
  state.time += dt;
  if (state.mode.id === 'storm') state.stats.stormSeconds += dt;

  // --- attitude -----------------------------------------------------------
  const wantPitch = clamp(input.pitch, -1, 1) * 0.52;
  const pitchRate = 0.9 + plane.agility * 1.1;
  state.pitch += clamp(wantPitch - state.pitch, -pitchRate * dt, pitchRate * dt);
  state.roll += clamp(clamp(input.roll, -1, 1) - state.roll, -3.2 * dt, 3.2 * dt);
  const turnRate = (0.34 + plane.agility * 0.42) * clamp(state.speed / 58, 0.45, 1.25);
  if (state.phase === 'flying') state.heading = wrapAngle(state.heading + state.roll * turnRate * dt);

  // --- speed: dives gain, climbs bleed, level flight slowly decays -------
  const powered = state.fuel > 0;
  const throttle = powered ? clamp(input.throttle, 0, 1) : 0;
  let targetSpeed = plane.speed * (0.72 + 0.5 * throttle) - Math.sin(state.pitch) * 42;
  if (!powered) targetSpeed = 44 - Math.sin(state.pitch) * 42;
  if (state.phase === 'takeoff') targetSpeed = plane.speed * (0.25 + 1.05 * throttle);
  state.speed += clamp(targetSpeed - state.speed, -26 * dt, 17 * dt);
  state.speed = clamp(state.speed, 0, 150);

  // --- THE RULE: burn climbing, refill diving, glide level ---------------
  const wasRefilling = state.fuelState === 'REFILLING';
  if (state.phase === 'flying' && state.pitch > BURN_PITCH && throttle > 0.2 && state.fuel > 0) {
    const burn = plane.burn * (state.pitch / 0.52) * throttle * dt;
    state.fuel = Math.max(0, state.fuel - burn);
    state.stats.burned += burn;
    state.fuelState = 'BURNING';
  } else if (state.phase === 'flying' && state.pitch < REFILL_PITCH) {
    const steep = clamp((-state.pitch + REFILL_PITCH) / 0.3, 0, 1);
    const refill = plane.refill * steep * clamp(state.speed / 68, 0.5, 1.45) * dt;
    const before = state.fuel;
    state.fuel = Math.min(plane.tank, state.fuel + refill);
    state.stats.refilled += state.fuel - before;
    state.fuelState = 'REFILLING';
    if (!wasRefilling) { state.stats.dives += 1; events.push('dive-refill'); }
  } else {
    state.fuelState = state.fuel <= 0 ? 'EMPTY' : 'GLIDING';
  }
  state.stats.lowestFuel = Math.min(state.stats.lowestFuel, state.fuel);

  // --- move ---------------------------------------------------------------
  const storm = state.mode.id === 'storm';
  state.windX = storm ? Math.sin(state.time * 0.65 + state.seed) * 15 + Math.sin(state.time * 2.2) * 6 : 0;
  const cosP = Math.cos(state.pitch);
  state.x += (Math.sin(state.heading) * cosP * state.speed + state.windX) * dt;
  state.y += Math.cos(state.heading) * cosP * state.speed * dt;
  let climbRate = Math.sin(state.pitch) * state.speed;
  if (state.phase === 'flying' && state.speed < 36) climbRate -= (36 - state.speed) * 1.5; // stall sink
  if (state.alt > 900) climbRate -= (state.alt - 900) * 0.03; // thin-air ceiling
  if (storm && state.phase === 'flying') climbRate += Math.sin(state.time * 3.1 + state.seed) * 2.4;
  if (state.phase === 'takeoff') {
    state.alt = AIRFIELD_ELEVATION + 2;
    if (state.speed > 44 && input.pitch > 0.25) {
      state.phase = 'flying'; events.push('takeoff');
      state.log.push(`Airborne from ${state.route.from}`);
    } else if (state.y > 520) {
      state.phase = 'crashed'; state.failReason = 'Ran off the end of the strip';
      events.push('crashed');
    }
  } else {
    state.alt += climbRate * dt;
  }
  state.stats.maxAlt = Math.max(state.stats.maxAlt, state.alt);
  state.stats.maxSpeed = Math.max(state.stats.maxSpeed, state.speed);
  state.ringFlash = Math.max(0, state.ringFlash - dt);

  // --- rings --------------------------------------------------------------
  if (state.phase === 'flying') {
    const target = nextTarget(state);
    if (target.kind === 'ring') {
      const d = Math.hypot(state.x - target.x, state.y - target.y, state.alt - target.alt);
      if (d < RING_RADIUS) {
        state.ringsDone += 1;
        state.stats.ringsThreaded += 1;
        state.ringFlash = 1.2;
        events.push('ring');
        state.log.push(`Ring ${state.ringsDone}/${RINGS_PER_ROUTE} threaded — fuel ${Math.round(state.fuel)}`);
        if (state.ringsDone === RINGS_PER_ROUTE) state.log.push(`All rings — land at ${state.route.to}`);
      }
    }
  }

  // --- ground contact -----------------------------------------------------
  if (state.phase === 'flying') {
    const ground = terrainHeight(state.x, state.y, state.route);
    if (state.alt <= ground + 2 && climbRate <= 1) {
      state.alt = ground + 2;
      const [rx, ry] = state.route.runway;
      const onDest = Math.abs(state.x - rx) < 130 && Math.abs(state.y - ry) < 700;
      const onHome = Math.abs(state.x) < 130 && Math.abs(state.y) < 700;
      const gentle = climbRate > -16 && state.speed < 110 && Math.abs(Math.sin(state.heading)) < 0.62;
      const ringsOk = state.mode.id === 'free' || state.ringsDone >= RINGS_PER_ROUTE;
      if ((onDest || (state.mode.id === 'free' && onHome)) && gentle && ringsOk) {
        state.phase = 'landed'; events.push('landed');
        state.log.push(`Landed at ${state.route.to} — fuel ${Math.round(state.fuel)} left`);
      } else if ((onDest || onHome) && gentle && !ringsOk) {
        state.phase = 'failed';
        state.failReason = `Landed with only ${state.ringsDone}/${RINGS_PER_ROUTE} rings`;
        events.push('failed');
      } else {
        state.phase = state.fuel <= 0 ? 'failed' : 'crashed';
        state.failReason = state.fuel <= 0
          ? 'Tank dry, glide ended in the terrain'
          : (gentle ? 'Touched down off the strip' : 'Hit the terrain too hard');
        events.push(state.phase);
      }
    }
  }
  return events;
}

export function flightScore(state) {
  const ringPoints = state.ringsDone * 100;
  const landingPoints = state.phase === 'landed' ? 250 : 0;
  const fuelBonus = state.phase === 'landed' ? Math.round(state.fuel * 2) : 0;
  const timeBonus = state.phase === 'landed' ? Math.max(0, Math.round(240 - state.time)) : 0;
  return ringPoints + landingPoints + fuelBonus + timeBonus;
}

// A simple, honest autopilot: used by the headless playtest bot and to
// stage deterministic screenshots from real engine states. It obeys the
// same rule a player does — when the tank runs low it dives to refill.
export function autopilotInput(state) {
  if (state.phase === 'takeoff') {
    return { pitch: state.speed > 46 ? 0.75 : 0, roll: 0, throttle: 1 };
  }
  const target = nextTarget(state);
  const dx = target.x - state.x, dy = target.y - state.y;
  const dist = Math.hypot(dx, dy);
  const wantHeading = Math.atan2(dx, dy);
  const roll = clamp(wrapAngle(wantHeading - state.heading) * 1.7, -1, 1);
  const ground = terrainHeight(state.x, state.y, state.route);
  const fuelFrac = state.fuel / state.plane.tank;

  // Dive to refill when thirsty, high enough, and not about to thread a ring.
  const diving = state.pitch < REFILL_PITCH;
  if (target.kind === 'ring' && dist > 620 && state.alt > ground + 190
      && (fuelFrac < 0.4 || (diving && fuelFrac < 0.82))) {
    return { pitch: -0.92, roll, throttle: 0.15 };
  }
  let wantAlt = target.alt;
  if (target.kind === 'runway') wantAlt = AIRFIELD_ELEVATION + clamp((dist - 60) * 0.24, 0, 340);
  // Keep a safety floor above terrain on the way to a low ring.
  if (target.kind === 'ring' && dist > 500) wantAlt = Math.max(wantAlt, ground + 130);
  let pitch = clamp((wantAlt - state.alt) / (target.kind === 'runway' ? 55 : 130), -0.85, 0.9);
  if (target.kind === 'runway' && dist < 700) pitch = clamp(pitch, -0.42, 0.35);
  // Final: aligned with the strip, dive for the threshold (refilling on
  // the way down, as the rule intends), then flare to a gentle touchdown.
  const aligned = Math.abs(wrapAngle(wantHeading - state.heading)) < 0.55;
  // Over the strip itself: keep sinking to touchdown, do not orbit.
  const [stripX, stripY] = state.route.runway;
  if (target.kind === 'runway' && state.alt < 95 && Math.abs(state.x - stripX) < 170
      && state.y > stripY - 850 && state.y < stripY + 620 && Math.abs(Math.sin(state.heading)) < 0.5) {
    const sink = clamp((state.alt - AIRFIELD_ELEVATION) * 0.45, 4.5, 9);
    return { pitch: Math.asin(clamp(-sink / Math.max(state.speed, 30), -0.6, 0)) / 0.52, roll: 0, throttle: 0.2 };
  }
  if (target.kind === 'runway' && dist < 1900 && aligned) {
    const slopeAlt = AIRFIELD_ELEVATION + 4 + dist * 0.17;
    if (state.alt > slopeAlt + 130) return { pitch: -0.85, roll, throttle: 0.1 };
    // Track the glide slope by commanding a sink rate, flaring low.
    let sink = state.speed * 0.17 + (state.alt - slopeAlt) * 0.055;
    if (state.alt < 85) sink = clamp((state.alt - AIRFIELD_ELEVATION) * 0.45, 4.5, 9);
    sink = clamp(sink, 2.5, 12.5);
    pitch = Math.asin(clamp(-sink / Math.max(state.speed, 30), -0.6, 0)) / 0.52;
    return { pitch, roll, throttle: 0.35 };
  }
  const throttle = pitch > 0.08 ? 1 : 0.5;
  return { pitch, roll, throttle };
}
