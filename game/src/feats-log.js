// Divefuel Skies — 16 feats and the persistent flight log.
// Feats are judged from real flight stats plus log history; nothing here
// is awarded for merely opening a menu.

export const FEATS = [
  { id: 'first-wings', name: 'First Wings', how: 'Get airborne once', test: (s) => s.stats.maxAlt > 60 },
  { id: 'ring-one', name: 'Threaded', how: 'Pass your first ring', test: (s) => s.ringsDone >= 1 },
  { id: 'full-chain', name: 'Full Chain', how: 'Thread all 6 rings in one flight', test: (s) => s.ringsDone >= 6 },
  { id: 'touchdown', name: 'Touchdown', how: 'Land at the destination strip', test: (s) => s.phase === 'landed' },
  { id: 'dive-drinker', name: 'Dive Drinker', how: 'Refill 50 fuel by diving in one flight', test: (s) => s.stats.refilled >= 50 },
  { id: 'brimmed', name: 'Brimmed', how: 'Dive-refill back to a full tank', test: (s) => s.stats.refilled >= 20 && s.fuel >= s.plane.tank - 0.5 },
  { id: 'arc-master', name: 'Arc Master', how: 'Five refill dives in one flight', test: (s) => s.stats.dives >= 5 },
  { id: 'storm-rider', name: 'Storm Rider', how: 'Finish a Storm Run', test: (s) => s.mode.id === 'storm' && s.phase === 'landed' },
  { id: 'free-bird', name: 'Free Bird', how: 'Land after a Free Flight', test: (s) => s.mode.id === 'free' && s.phase === 'landed' },
  { id: 'speed-demon', name: 'Speed Demon', how: 'Exceed 115 m/s in a dive', test: (s) => s.stats.maxSpeed > 115 },
  { id: 'thin-air', name: 'Thin Air', how: 'Climb above 620 m', test: (s) => s.stats.maxAlt > 620 },
  { id: 'fumes', name: 'On Fumes', how: 'Land with under 10% fuel', test: (s) => s.phase === 'landed' && s.fuel < s.plane.tank * 0.1 },
  { id: 'never-thirsty', name: 'Never Thirsty', how: 'Land without the tank dropping under 40%', test: (s) => s.phase === 'landed' && s.stats.lowestFuel > s.plane.tank * 0.4 },
  { id: 'swift', name: 'Swift Arrival', how: 'Finish a Route Run under 110 seconds', test: (s) => s.mode.id === 'route' && s.phase === 'landed' && s.time < 110 },
  { id: 'three-routes', name: 'Route Collector', how: 'Land on 3 different routes (log)', test: (s, log) => new Set(log.filter((e) => e.result === 'landed').map((e) => e.route)).size >= 3 },
  { id: 'eight-routes', name: 'Sky Cartographer', how: 'Land on all 8 routes (log)', test: (s, log) => new Set(log.filter((e) => e.result === 'landed').map((e) => e.route)).size >= 8 },
];

export function earnedFeats(state, log = []) {
  return FEATS.filter((f) => {
    try { return f.test(state, log); } catch { return false; }
  });
}

// Flight log: localStorage when available, in-memory fallback otherwise
// (file:// and sandboxed frames may refuse storage; the game must not).
const LOG_KEY = 'divefuel-skies-flight-log-v1';
let memoryLog = null;

export function loadFlightLog() {
  if (memoryLog) return memoryLog;
  try {
    const raw = globalThis.localStorage?.getItem(LOG_KEY);
    memoryLog = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(memoryLog)) memoryLog = [];
  } catch { memoryLog = []; }
  return memoryLog;
}

export function recordFlight(state, score) {
  const log = loadFlightLog();
  const entry = {
    route: state.route.id, routeName: state.route.name,
    plane: state.plane.name, mode: state.mode.id,
    result: state.phase, rings: state.ringsDone,
    seconds: Math.round(state.time), score,
    fuelLeft: Math.round(state.fuel),
  };
  log.unshift(entry);
  const trimmed = log.slice(0, 24);
  memoryLog = trimmed;
  try { globalThis.localStorage?.setItem(LOG_KEY, JSON.stringify(trimmed)); } catch { /* in-memory only */ }
  return entry;
}

export function logSummary(log) {
  const landed = log.filter((e) => e.result === 'landed').length;
  return { flights: log.length, landed, best: log.reduce((m, e) => Math.max(m, e.score || 0), 0) };
}
