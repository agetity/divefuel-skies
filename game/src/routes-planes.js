// Divefuel Skies — route, plane and mode catalogue (pure data, no DOM).
// Every route is a chain of exactly 6 target rings between two runways.
// Ring offsets are metres east/north of the departure runway threshold;
// ring altitude is metres above sea level. The destination runway sits
// past the last ring. Terrain in flight-engine.js is shaped so these
// altitudes clear the ground with room for a climb-dive arc.

export const RINGS_PER_ROUTE = 6;

export const ROUTES = [
  { id: 'amber-valley', name: 'Amber Valley', from: 'Kestrel Field', to: 'Amber Strip',
    blurb: 'Gentle valley hops over patchwork fields.',
    rings: [[0, 900, 210], [260, 1750, 300], [-180, 2600, 190], [320, 3450, 330], [-60, 4300, 220], [140, 5150, 280]],
    runway: [120, 6750], heading: 0 },
  { id: 'river-bend', name: 'River Bend', from: 'Kestrel Field', to: 'Bendwater',
    blurb: 'Follow the blue river as it snakes north.',
    rings: [[-320, 950, 180], [240, 1800, 260], [-380, 2700, 170], [300, 3550, 310], [-220, 4400, 200], [180, 5250, 270]],
    runway: [60, 6850], heading: 0 },
  { id: 'pine-ridge', name: 'Pine Ridge', from: 'Kestrel Field', to: 'Ridgepost',
    blurb: 'High rings over dark pine slopes.',
    rings: [[180, 900, 340], [-240, 1750, 430], [300, 2650, 320], [-320, 3500, 460], [120, 4400, 350], [-140, 5300, 410]],
    runway: [-40, 6900], heading: 0 },
  { id: 'lake-crossing', name: 'Lake Crossing', from: 'Kestrel Field', to: 'Farshore',
    blurb: 'Long glide over open water, few landmarks.',
    rings: [[60, 1000, 240], [-140, 1950, 170], [200, 2900, 300], [-80, 3850, 190], [260, 4750, 320], [0, 5650, 230]],
    runway: [40, 7250], heading: 0 },
  { id: 'town-circuit', name: 'Town Circuit', from: 'Kestrel Field', to: 'Market Field',
    blurb: 'Thread the rings above rooftops and roads.',
    rings: [[420, 850, 200], [-420, 1650, 290], [380, 2500, 180], [-360, 3350, 320], [300, 4200, 210], [-120, 5050, 260]],
    runway: [-60, 6650], heading: 0 },
  { id: 'canyon-gate', name: 'Canyon Gate', from: 'Kestrel Field', to: 'Gatehouse',
    blurb: 'Low gates, steep walls, big dive country.',
    rings: [[0, 900, 160], [340, 1750, 380], [-300, 2600, 150], [280, 3450, 400], [-240, 4300, 170], [100, 5200, 330]],
    runway: [80, 6800], heading: 0 },
  { id: 'snowline', name: 'Snowline Run', from: 'Kestrel Field', to: 'Snowline',
    blurb: 'Cold high air; the tank feels smaller up here.',
    rings: [[-200, 950, 460], [260, 1850, 540], [-300, 2750, 440], [220, 3650, 560], [-160, 4550, 470], [140, 5450, 520]],
    runway: [0, 7050], heading: 0 },
  { id: 'dusk-patrol', name: 'Dusk Patrol', from: 'Kestrel Field', to: 'Lantern Field',
    blurb: 'The full tour: fields, river, ridge, town.',
    rings: [[300, 900, 260], [-340, 1800, 180], [360, 2700, 420], [-280, 3600, 210], [240, 4500, 380], [-60, 5400, 250]],
    runway: [20, 7000], heading: 0 },
];

// speed: cruise metres/second under power. agility: turn+pitch response 0..1.
// tank: fuel units. burn: fuel/second at full climb; refill: fuel/second in a steep dive.
export const PLANES = [
  { id: 'sparrow', name: 'Sparrow', speed: 62, agility: 0.85, tank: 100, burn: 6.2, refill: 9.0, colour: '#e8b13c', blurb: 'Balanced trainer, forgiving arcs.' },
  { id: 'kestrel', name: 'Kestrel', speed: 74, agility: 0.7, tank: 88, burn: 7.4, refill: 10.0, colour: '#d95f43', blurb: 'Fast, thirsty, dives like a dart.' },
  { id: 'albatross', name: 'Albatross', speed: 54, agility: 0.55, tank: 140, burn: 5.0, refill: 7.5, colour: '#e8e4da', blurb: 'Huge tank, stately turns.' },
  { id: 'viper', name: 'Viper', speed: 86, agility: 0.95, tank: 72, burn: 9.0, refill: 12.0, colour: '#7fb069', blurb: 'Racer: live in the dive or walk.' },
  { id: 'mule', name: 'Mule', speed: 48, agility: 0.45, tank: 165, burn: 4.0, refill: 6.0, colour: '#8a7f70', blurb: 'Slow hauler that almost never thirsts.' },
  { id: 'comet', name: 'Comet', speed: 68, agility: 0.8, tank: 105, burn: 6.8, refill: 11.0, colour: '#4f86c6', blurb: 'Ram-air specialist, refill king.' },
];

export const MODES = [
  { id: 'route', name: 'Route Run', blurb: 'Thread 6 rings, then land.' },
  { id: 'free', name: 'Free Flight', blurb: 'Explore. Land when you like.' },
  { id: 'storm', name: 'Storm Run', blurb: 'Route Run in gusting crosswind.' },
];

export function routeById(id) { return ROUTES.find((r) => r.id === id) ?? ROUTES[0]; }
export function planeById(id) { return PLANES.find((p) => p.id === id) ?? PLANES[0]; }
export function modeById(id) { return MODES.find((m) => m.id === id) ?? MODES[0]; }
export function totalRings() { return ROUTES.reduce((sum, r) => sum + r.rings.length, 0); }
