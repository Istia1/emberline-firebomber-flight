// Firebomber flight model: throttle, bank-to-turn, stall, scoop, landing, crash.
import { PLANE, WORLD, clamp, wrapAngle } from './config.js';
import { terrainHeight, overLake, onStrip } from './world.js';

export function makePlane() {
  return {
    x: PLANE.start.x, y: PLANE.start.y, z: PLANE.start.z,
    heading: PLANE.start.heading, pitch: 0, bank: 0,
    speed: PLANE.start.speed, throttle: 0.62, vy: 0,
    tank: 0, fuel: PLANE.fuelCapacity, hull: 100,
    landed: false, crashed: false, scooping: false, stall: false, propAngle: 0,
  };
}
// input: {pitch -1..1 (pull up +), roll -1..1, throttleDelta, brake}
export function updateFlight(p, input, dt, wind = { x: 0, z: 0 }) {
  const events = [];
  if (p.crashed) return events;
  p.throttle = clamp(p.throttle + (input.throttleDelta || 0) * dt, 0, 1);
  if (p.fuel <= 0) p.throttle = 0;
  p.fuel = Math.max(0, p.fuel - dt * (0.22 + p.throttle * 0.55));
  const authority = clamp(p.speed / 55, 0.35, 1.15);
  const targetBank = (input.roll || 0) * 0.95;
  p.bank += (targetBank - p.bank) * Math.min(1, dt * 3.2 * authority);
  const targetPitch = (input.pitch || 0) * 0.42;
  p.pitch += (targetPitch - p.pitch) * Math.min(1, dt * 2.4 * authority);
  p.heading = wrapAngle(p.heading + Math.sin(p.bank) * dt * 0.62 * authority);
  // Speed: engine thrust against drag and the gravity cost of climbing.
  const thrust = p.throttle * 30;
  const drag = 0.0038 * p.speed * p.speed + Math.abs(p.bank) * 2.2;
  const climbCost = Math.sin(p.pitch) * 26;
  p.speed = clamp(p.speed + (thrust - drag - climbCost) * dt, 0, PLANE.maxSpeed);
  p.stall = p.speed < PLANE.stallSpeed && !p.landed;
  if (p.stall) p.pitch -= dt * 0.55; // nose drops, as it should
  const groundY = terrainHeight(p.x, p.z);
  if (p.landed) {
    p.y = groundY + 4; p.pitch *= 0.9; p.bank *= 0.9;
    p.speed = Math.max(0, p.speed - dt * (input.brake ? 26 : 7));
    if (p.throttle > 0.72 && p.speed > 34) { p.landed = false; p.y += 3; events.push({ type: 'takeoff' }); }
    else if (p.speed > 2) p.speed = Math.min(PLANE.maxSpeed, p.speed + p.throttle * dt * 16);
    moveForward(p, dt, wind);
    p.propAngle += dt * (6 + p.throttle * 60);
    return events;
  }
  p.vy = Math.sin(p.pitch) * p.speed * 0.82 - (p.stall ? 13 : 0) - Math.max(0, 34 - p.speed) * 0.12;
  moveForward(p, dt, wind);
  p.y += p.vy * dt;
  p.propAngle += dt * (8 + p.throttle * 90);
  // Scooping: low and steady over the lake fills the tank, spray dragging at speed.
  p.scooping = false;
  if (overLake(p.x, p.z) && p.y < WORLD.lake.waterY + 15 && p.y > WORLD.lake.waterY - 2
      && p.speed > 38 && Math.abs(p.bank) < 0.35) {
    p.scooping = true;
    p.tank = Math.min(PLANE.tankCapacity, p.tank + dt * 34);
    p.speed = Math.max(36, p.speed - dt * 5.5);
    p.y = Math.max(p.y, WORLD.lake.waterY + 5);
    if (p.tank >= PLANE.tankCapacity) events.push({ type: 'tankFull' });
  }
  // Ground contact: gentle on the strip (or skimming the lake) vs a crash.
  const clearance = p.y - groundY;
  if (clearance < 5 && !p.scooping) {
    const aligned = Math.abs(wrapAngle(p.heading - WORLD.strip.heading)) < 0.45
      || Math.abs(wrapAngle(p.heading - WORLD.strip.heading - Math.PI)) < 0.45;
    if (onStrip(p.x, p.z) && aligned && p.speed < 72 && p.vy > -9) {
      p.landed = true; p.y = groundY + 4; events.push({ type: 'landed' });
    } else if (overLake(p.x, p.z) && p.vy > -7 && p.speed >= 30) {
      p.y = WORLD.lake.waterY + 5; // pontoon skim, hull complains a little
      p.hull = Math.max(0, p.hull - dt * 2);
    } else {
      const impact = Math.abs(p.vy) + Math.max(0, p.speed - 55) * 0.5;
      p.hull = Math.max(0, p.hull - 18 - impact * 2.4);
      p.y = groundY + 6; p.pitch = Math.max(p.pitch, 0.08); p.speed *= 0.72;
      events.push({ type: 'crash', hull: p.hull });
      if (p.hull <= 0) { p.crashed = true; events.push({ type: 'destroyed' }); }
    }
  }
  p.y = Math.min(p.y, 900);
  return events;
}
function moveForward(p, dt, wind) {
  p.x += (Math.sin(p.heading) * p.speed + wind.x * 2.2) * dt;
  p.z += (Math.cos(p.heading) * p.speed + wind.z * 2.2) * dt;
  const b = WORLD.bounds;
  p.x = clamp(p.x, -b, b); p.z = clamp(p.z, -b, b);
}
// Release the tank: returns the drop footprint ahead of and below the plane.
export function releaseWater(p) {
  if (p.tank < 8 || p.landed) return null;
  const amount = p.tank; p.tank = 0;
  const lead = clamp(p.speed * 0.55, 24, 78);
  return {
    x: p.x + Math.sin(p.heading) * lead, z: p.z + Math.cos(p.heading) * lead,
    radius: 62 + amount * 0.55, amount: amount * 1.15,
  };
}
// On the strip with brakes: crews refill fuel and patch the hull.
export function serviceOnStrip(p, dt) {
  if (!p.landed || p.speed > 3) return false;
  p.fuel = Math.min(PLANE.fuelCapacity, p.fuel + dt * 16);
  p.hull = Math.min(100, p.hull + dt * 11);
  return true;
}
