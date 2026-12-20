// Sortie structure: five waves of fire fronts, rising wind, village at stake.
import { WORLD, hash2 } from './config.js';
import { makeFire, terrainHeight } from './world.js';

export function makeMission() {
  return {
    wave: 0, score: 0, doused: 0, drops: 0, hits: 0, time: 0,
    state: 'briefing', // briefing | flying | won | lost
    wind: { x: 0.4, z: 0.2 }, message: '', messageUntil: 0, waveFiresLeft: 0,
  };
}
// Spawn a wave: fronts ring the village, closer and stronger each wave.
export function startWave(m, fires) {
  m.wave += 1;
  const count = 1 + m.wave; // wave 1: two fronts ... wave 5: six
  const windSpeed = 0.3 + m.wave * 0.22;
  const windAngle = hash2(m.wave, 99) * Math.PI * 2;
  m.wind = { x: Math.cos(windAngle) * windSpeed, z: Math.sin(windAngle) * windSpeed };
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + hash2(m.wave, i) * 0.9;
    const dist = 430 - m.wave * 34 + hash2(i, m.wave) * 150;
    const x = WORLD.village.x + Math.cos(a) * dist;
    const z = WORLD.village.z + Math.sin(a) * dist;
    if (terrainHeight(x, z) < 8) continue;
    fires.push(makeFire(x, z, 0.85 + m.wave * 0.14));
  }
  m.waveFiresLeft = fires.length;
  m.message = `WAVE ${m.wave} — ${fires.length} fire fronts closing on Emberline village`;
  return fires.length;
}
export function missionObjective(m, fires, plane) {
  if (m.state === 'won') return 'Village saved. Press R to fly again.';
  if (m.state === 'lost') return 'The valley is lost. Press R to retry.';
  if (fires.length === 0) return 'All fronts doused — land on the strip to refuel.';
  if (plane.tank < 25) return 'Scoop the lake: skim low and steady over the water.';
  return 'Drop water on the nearest fire front (SPACE).';
}
// Advance win/lose/score bookkeeping; returns an event name or null.
export function updateMission(m, fires, cabins, plane, dt) {
  if (m.state !== 'flying') return null;
  m.time += dt;
  const cabinsAlive = cabins.filter((c) => c.hp > 0).length;
  if (plane.crashed) { m.state = 'lost'; m.message = 'The firebomber went down in the pines.'; return 'lost'; }
  if (cabinsAlive === 0) { m.state = 'lost'; m.message = 'Every cabin burned. The village is gone.'; return 'lost'; }
  if (fires.length === 0) {
    m.score += 400 + cabinsAlive * 60;
    if (m.wave >= 5) { m.state = 'won'; m.message = 'Five waves beaten — Emberline village stands.'; return 'won'; }
    startWave(m, fires);
    return 'wave';
  }
  return null;
}
export function scoreDrop(m, result) {
  m.drops += 1;
  if (result.hit > 0) m.hits += 1;
  m.doused += result.doused;
  m.score += result.doused * 250 + result.hit * 40;
}
