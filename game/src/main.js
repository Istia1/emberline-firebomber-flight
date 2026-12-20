// Emberline Firebomber — game loop, particles, staged screenshot scenes.
import { makePlane, updateFlight, releaseWater, serviceOnStrip } from './flight.js';
import { makeCabins, makePines, updateFires, dropWater } from './world.js';
import { makeMission, startWave, updateMission, scoreDrop } from './missions.js';
import { makeInput } from './input.js';
import { makeAudio } from './audio.js';
import { drawWorld } from './render.js';
import { drawHud } from './hud.js';
import { WORLD } from './config.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = makeAudio();
let state;
function newState() {
  const s = {
    plane: makePlane(), cabins: makeCabins(), pines: makePines(), fires: [],
    mission: makeMission(), particles: [], camera: 'chase', paused: false, help: false,
    alarmAt: 0,
  };
  startWave(s.mission, s.fires);
  return s;
}
state = newState();
const input = makeInput(canvas, (action) => {
  audio.start();
  if (action === 'start' && state.mission.state === 'briefing') state.mission.state = 'flying';
  if (action === 'drop') tryDrop();
  if (action === 'camera') state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
  if (action === 'pause') state.paused = !state.paused;
  if (action === 'mute') audio.toggleMute();
  if (action === 'help') state.help = !state.help;
  if (action === 'restart') { state = newState(); state.mission.state = 'flying'; }
});
function spawnParticles(x, y, z, n, color, spread, up, size, life) {
  for (let i = 0; i < n; i++) {
    state.particles.push({
      x: x + (Math.random() - 0.5) * spread, y: y + Math.random() * 6,
      z: z + (Math.random() - 0.5) * spread,
      vx: (Math.random() - 0.5) * 14, vy: up * (0.5 + Math.random()),
      vz: (Math.random() - 0.5) * 14,
      color, size: size * (0.6 + Math.random() * 0.8), life: life * (0.6 + Math.random() * 0.7),
    });
  }
}
function tryDrop() {
  if (state.mission.state !== 'flying' || state.paused) return;
  const drop = releaseWater(state.plane);
  if (!drop) return;
  audio.drop();
  // The tank empties as a falling sheet; the footprint lands a beat later.
  const p = state.plane;
  for (let i = 0; i < 90; i++) {
    const t = i / 90;
    state.particles.push({
      x: p.x + Math.sin(p.heading) * t * 70 + (Math.random() - 0.5) * 16,
      y: p.y - 8 - t * t * Math.max(20, p.y - 40), z: p.z + Math.cos(p.heading) * t * 70 + (Math.random() - 0.5) * 16,
      vx: Math.sin(p.heading) * 20, vy: -26 - t * 30, vz: Math.cos(p.heading) * 20,
      color: '#8fd8f5', size: 2.6, life: 1.15,
    });
  }
  setTimeout(() => {
    const result = dropWater(state.fires, drop.x, drop.z, drop.radius, drop.amount);
    scoreDrop(state.mission, result);
    if (result.hit > 0) { audio.hiss(); spawnParticles(drop.x, 60, drop.z, 46, '#e8f2f5', 90, 22, 4.2, 1.5); }
    if (result.doused > 0) audio.chime();
  }, 420);
}
function step(dt, time) {
  const p = state.plane, m = state.mission;
  if (state.paused) return;
  if (m.state === 'briefing') {
    // The bomber is already airborne on approach; any key takes the controls.
    updateFlight(p, { pitch: 0.04, roll: Math.sin(time * 0.24) * 0.16, throttleDelta: 0 }, dt, m.wind);
    return;
  }
  if (m.state !== 'flying') { updateFlight(p, { pitch: 0, roll: 0, throttleDelta: -0.4 }, dt, m.wind); return; }
  const events = updateFlight(p, input.read(), dt, m.wind);
  for (const e of events) {
    if (e.type === 'tankFull') { audio.chime(); }
    if (e.type === 'crash' || e.type === 'destroyed') { audio.thud(); spawnParticles(p.x, p.y, p.z, 40, '#ffb84d', 30, 16, 3, 1.2); }
    if (e.type === 'landed') audio.splash();
  }
  if (p.scooping) {
    audio.splash();
    spawnParticles(p.x - Math.sin(p.heading) * 14, WORLD.lake.waterY + 4, p.z - Math.cos(p.heading) * 14,
      5, '#dff4fb', 18, 20, 2.4, 0.8);
  }
  serviceOnStrip(p, dt);
  const fireEvents = updateFires(state.fires, state.cabins, dt, m.wind);
  if (fireEvents.some((e) => e.type === 'cabinLost')) audio.alarm();
  if (p.stall && time > state.alarmAt) { audio.alarm(); state.alarmAt = time + 0.9; }
  updateMission(m, state.fires, state.cabins, p, dt);
  audio.update(p);
}
function updateParticles(dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.vy -= 9 * dt; pt.life -= dt * 0.75;
    if (pt.life <= 0 || pt.y < 0) state.particles.splice(i, 1);
  }
}
// Screenshot staging (?shot=cover|scoop|drop|cockpit): real state, real render,
// the same scenes a player reaches — used for the entry's four screenshots.
function stageShot(name) {
  state.mission.state = 'flying'; state.mission.time = 74; state.mission.score = 1250;
  const p = state.plane;
  if (name === 'cover') {
    Object.assign(p, { x: 210, y: 215, z: 210, heading: 0.72, pitch: 0.03, bank: -0.18, speed: 66, throttle: 0.68, tank: 82, fuel: 78 });
  } else if (name === 'scoop') {
    Object.assign(p, { x: WORLD.lake.x - 60, y: 13, z: WORLD.lake.z - 240, heading: 0.1, pitch: 0.01, bank: 0.05, speed: 54, throttle: 0.72, tank: 64, fuel: 71, scooping: true });
    spawnParticles(p.x, 8, p.z - 18, 60, '#dff4fb', 30, 20, 1.5, 1.2);
  } else if (name === 'drop') {
    const f = state.fires[0]; f.x = 450; f.z = 540; f.y = 40; f.radius = 58; f.intensity = 1.15;
    Object.assign(p, { x: f.x - 270, y: f.y + 175, z: f.z - 170, heading: Math.atan2(270, 170), pitch: -0.04, bank: 0.14, speed: 62, throttle: 0.6, tank: 0, fuel: 66 });
    for (let i = 0; i < 110; i++) {
      const t = i / 110;
      state.particles.push({
        x: p.x + t * 240 + (Math.random() - 0.5) * 18, y: p.y - 8 - t * t * 150,
        z: p.z + t * 150 + (Math.random() - 0.5) * 18,
        vx: 12, vy: -30, vz: 12, color: '#8fd8f5', size: 1.25, life: 1.3,
      });
    }
    spawnParticles(f.x, f.y + 34, f.z, 36, '#e8f2f5', 80, 20, 2.6, 1.6);
  } else if (name === 'cockpit') {
    state.camera = 'cockpit';
    Object.assign(p, { x: 170, y: 205, z: 170, heading: 0.72, pitch: -0.03, bank: -0.18, speed: 64, throttle: 0.66, tank: 74, fuel: 69 });
  }
}
const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot);
window.__emberline = () => ({ // test hook: read-only snapshot for playtests
  state: state.mission.state, wave: state.mission.wave, fires: state.fires.length,
  tank: Math.round(state.plane.tank), speed: Math.round(state.plane.speed),
  heading: state.plane.heading, y: Math.round(state.plane.y), camera: state.camera,
  score: state.mission.score,
});
function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
  canvas.style.width = innerWidth + 'px'; canvas.style.height = innerHeight + 'px';
}
addEventListener('resize', resize); resize();
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const time = now / 1000;
  if (!shot) step(dt, time);
  updateParticles(shot ? 0 : dt);
  const w = canvas.width, h = canvas.height;
  const proj = drawWorld(ctx, state, w, h, time);
  drawHud(ctx, state, proj, w, h, time);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
