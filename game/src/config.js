// Emberline Firebomber — shared constants for the dusk valley sortie.
export const WORLD = {
  lake: { x: -780, z: 520, radius: 430, waterY: 3 },
  strip: { x: 560, z: -980, length: 620, width: 64, heading: 0.32 },
  village: { x: 720, z: 760, radius: 230 },
  bounds: 2600,
};
export const PLANE = {
  start: { x: -150, y: 300, z: -1250, heading: 0.12, speed: 62 },
  stallSpeed: 30, cruiseSpeed: 68, maxSpeed: 118,
  tankCapacity: 100, fuelCapacity: 100,
};
export const COLORS = {
  skyTop: '#2b2a55', skyMid: '#7a4a72', skyLow: '#e8835a', sun: '#ffd9a0',
  fog: [82, 60, 88], pine: '#1e4636', pineDark: '#143327',
  snow: '#e8ecf4', rock: '#5d5a6e', meadow: '#4a6b3f', shore: '#8a7a5c',
  lake: '#2e6f8e', lakeLight: '#7fc4d8', fire: '#ff7a26', ember: '#ffc53d',
  planeRed: '#c63b2a', planeCream: '#f4ead8', ink: '#10131f',
};
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// Deterministic hash noise so the valley is the same on every machine.
export function hash2(x, z) {
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
