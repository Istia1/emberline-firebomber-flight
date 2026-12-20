// The valley: heightfield terrain, lake, airstrip, cabins, pines and the fires.
import { WORLD, clamp, hash2, lerp } from './config.js';

function smoothstep(a, b, v) { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

// Rolling pine hills rising to snowy rim mountains; flat pads at lake/strip/village.
export function terrainHeight(x, z) {
  let h = 26 + 34 * Math.sin(x * 0.0016 + 1.7) * Math.cos(z * 0.0013 - 0.6)
    + 18 * Math.sin(x * 0.004 + z * 0.0028) + 9 * Math.sin(x * 0.011) * Math.sin(z * 0.009);
  const rim = Math.max(Math.abs(x), Math.abs(z));
  h += Math.pow(Math.max(0, rim - 1250) / 900, 2) * 520;
  h += Math.pow(Math.max(0, Math.hypot(x, z) - 1900) / 800, 2) * 380;
  const dLake = Math.hypot(x - WORLD.lake.x, z - WORLD.lake.z);
  h = lerp(-6, h, smoothstep(WORLD.lake.radius * 0.82, WORLD.lake.radius * 1.35, dLake));
  const s = stripLocal(x, z);
  const dStrip = Math.max(Math.abs(s.along) - WORLD.strip.length / 2, Math.abs(s.across) - WORLD.strip.width);
  h = lerp(14, h, smoothstep(0, 260, dStrip));
  const dVil = Math.hypot(x - WORLD.village.x, z - WORLD.village.z);
  h = lerp(34, h, smoothstep(WORLD.village.radius * 0.7, WORLD.village.radius * 1.7, dVil));
  return h;
}
// Coordinates along/across the airstrip centreline.
export function stripLocal(x, z) {
  const dx = x - WORLD.strip.x, dz = z - WORLD.strip.z;
  const c = Math.cos(WORLD.strip.heading), s = Math.sin(WORLD.strip.heading);
  return { along: dx * s + dz * c, across: dx * c - dz * s };
}
export function overLake(x, z) {
  return Math.hypot(x - WORLD.lake.x, z - WORLD.lake.z) < WORLD.lake.radius * 0.92;
}
export function onStrip(x, z) {
  const s = stripLocal(x, z);
  return Math.abs(s.along) < WORLD.strip.length / 2 && Math.abs(s.across) < WORLD.strip.width / 2;
}
// Cabins of Emberline village, each with hit points the fires can eat.
export function makeCabins() {
  const cabins = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996, r = 40 + (i % 4) * 42;
    cabins.push({
      x: WORLD.village.x + Math.cos(a) * r, z: WORLD.village.z + Math.sin(a) * r * 0.8,
      rot: hash2(i, 7) * Math.PI, hp: 100, lit: true,
    });
  }
  return cabins;
}
// Pine positions on a jittered grid, kept off lake, strip and village.
export function makePines() {
  const pines = [];
  for (let gx = -2400; gx <= 2400; gx += 95) for (let gz = -2400; gz <= 2400; gz += 95) {
    const x = gx + (hash2(gx, gz) - 0.5) * 70, z = gz + (hash2(gz, gx) - 0.5) * 70;
    const h = terrainHeight(x, z);
    if (h < 6 || h > 300 || overLake(x, z) || onStrip(x, z)) continue;
    if (Math.hypot(x - WORLD.village.x, z - WORLD.village.z) < 190) continue;
    if (hash2(x * 3, z * 3) < 0.32) continue;
    pines.push({ x, z, y: h, size: 15 + hash2(z, x) * 15 });
  }
  return pines;
}
// A fire front: radius grows, intensity feeds spread and cabin damage.
export function makeFire(x, z, size = 1) {
  return { x, z, y: terrainHeight(x, z), radius: 34 * size, intensity: 0.55 + size * 0.2, hp: 60 * size, age: 0 };
}
export function updateFires(fires, cabins, dt, wind, rng = Math.random) {
  const events = [];
  for (const f of fires) {
    f.age += dt;
    f.radius = Math.min(150, f.radius + dt * 1.5 * f.intensity);
    f.intensity = Math.min(1.4, f.intensity + dt * 0.006);
    f.x += wind.x * dt * 1.6; f.z += wind.z * dt * 1.6; f.y = terrainHeight(f.x, f.z);
    for (const c of cabins) {
      if (c.hp > 0 && Math.hypot(c.x - f.x, c.z - f.z) < f.radius + 26) {
        c.hp = Math.max(0, c.hp - dt * 2.6 * f.intensity);
        if (c.hp === 0) events.push({ type: 'cabinLost', cabin: c });
      }
    }
    // A mature front throws embers downwind and starts a daughter fire.
    if (f.age > 26 && rng() < dt * 0.012 * f.intensity && fires.length < 14) {
      const nx = f.x + wind.x * 130 + (rng() - 0.5) * 160;
      const nz = f.z + wind.z * 130 + (rng() - 0.5) * 160;
      if (!overLake(nx, nz)) { fires.push(makeFire(nx, nz, 0.7)); events.push({ type: 'spread' }); }
      f.age = 12;
    }
  }
  return events;
}
// A water drop centred at (x,z): cools every front it overlaps. Returns fires doused.
export function dropWater(fires, x, z, radius, amount) {
  let doused = 0, hit = 0;
  for (let i = fires.length - 1; i >= 0; i--) {
    const f = fires[i], d = Math.hypot(f.x - x, f.z - z);
    if (d < radius + f.radius) {
      const strength = amount * clamp(1 - d / (radius + f.radius + 60), 0.25, 1);
      f.hp -= strength; f.intensity = Math.max(0.12, f.intensity - strength / 90);
      f.radius = Math.max(14, f.radius - strength * 0.55); hit++;
      if (f.hp <= 0) { fires.splice(i, 1); doused++; }
    }
  }
  return { doused, hit };
}
export function nearestFire(fires, x, z) {
  let best = null, bd = Infinity;
  for (const f of fires) { const d = Math.hypot(f.x - x, f.z - z); if (d < bd) { bd = d; best = f; } }
  return best ? { fire: best, distance: bd } : null;
}
