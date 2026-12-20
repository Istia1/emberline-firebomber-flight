// Heads-up display: compass tape, flight instruments, tanks, objective, warnings.
import { clamp } from './config.js';
import { terrainHeight, nearestFire } from './world.js';
import { missionObjective } from './missions.js';

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(13,16,28,0.66)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,160,0.35)'; ctx.lineWidth = 1; ctx.stroke();
}
function bar(ctx, x, y, w, label, frac, color) {
  ctx.fillStyle = '#cfd8e8'; ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(label, x, y + 4);
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(x + 62, y - 6, w, 11);
  ctx.fillStyle = color; ctx.fillRect(x + 62, y - 6, w * clamp(frac, 0, 1), 11);
}
export function drawHud(ctx, state, proj, w, h, time) {
  const p = state.plane, m = state.mission;
  // Compass tape across the top: heading is a criterion-1 instrument.
  const headingDeg = ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
  panel(ctx, w / 2 - 190, 12, 380, 40);
  ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((Math.round(headingDeg / 15) * 15 + d) % 360 + 360) % 360;
    const x = w / 2 + (deg - headingDeg > 180 ? deg - headingDeg - 360 : deg - headingDeg < -180 ? deg - headingDeg + 360 : deg - headingDeg) * 3.1;
    if (x < w / 2 - 182 || x > w / 2 + 182) continue;
    const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg);
    ctx.fillStyle = deg % 90 === 0 ? '#ffd98a' : '#aeb9cc';
    ctx.fillText(label, x, 38);
  }
  ctx.fillStyle = '#ff7a4d';
  ctx.beginPath(); ctx.moveTo(w / 2 - 7, 14); ctx.lineTo(w / 2 + 7, 14); ctx.lineTo(w / 2, 24); ctx.closePath(); ctx.fill();
  // Mission strip: wave, score, fires, cabins, clock.
  panel(ctx, 14, 12, 300, 64);
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffd98a';
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText(`EMBERLINE  WAVE ${Math.max(1, m.wave)}/5`, 28, 38);
  ctx.fillStyle = '#e8eef8'; ctx.font = '600 13px system-ui, sans-serif';
  const cabinsAlive = state.cabins.filter((c) => c.hp > 0).length;
  const mm = String(Math.floor(m.time / 60)).padStart(2, '0'), ss = String(Math.floor(m.time % 60)).padStart(2, '0');
  ctx.fillText(`SCORE ${m.score}   FIRES ${state.fires.length}   CABINS ${cabinsAlive}/9   ${mm}:${ss}`, 28, 60);
  // Left instruments: speed, altitude, heading, vertical speed.
  panel(ctx, 14, h * 0.30, 168, 132);
  const rows = [
    ['SPEED', `${Math.round(p.speed * 1.94)} kt`],
    ['ALTITUDE', `${Math.round(p.y * 3.28)} ft`],
    ['HEADING', `${String(Math.round(headingDeg)).padStart(3, '0')}°`],
    ['CLIMB', `${p.vy >= 0 ? '+' : ''}${Math.round(p.vy * 197)} fpm`],
    ['GROUND', `${Math.max(0, Math.round((p.y - terrainHeight(p.x, p.z)) * 3.28))} ft`],
  ];
  rows.forEach(([k, v], i) => {
    ctx.fillStyle = '#93a3bc'; ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(k, 28, h * 0.30 + 28 + i * 24);
    ctx.fillStyle = '#fff'; ctx.font = '800 16px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText(v, 168, h * 0.30 + 28 + i * 24);
  });
  // Right bars: throttle, water tank, fuel, hull.
  panel(ctx, w - 238, h * 0.30, 224, 118);
  bar(ctx, w - 224, h * 0.30 + 30, 128, 'THROTTLE', p.throttle, '#ffd98a');
  bar(ctx, w - 224, h * 0.30 + 56, 128, 'WATER', p.tank / 100, '#57b6e0');
  bar(ctx, w - 224, h * 0.30 + 82, 128, 'FUEL', p.fuel / 100, p.fuel < 25 ? '#ff5a4d' : '#9ed07a');
  bar(ctx, w - 224, h * 0.30 + 108, 128, 'HULL', p.hull / 100, p.hull < 35 ? '#ff5a4d' : '#e8eef8');
  // Objective line under the compass.
  panel(ctx, w / 2 - 290, 60, 580, 34);
  ctx.fillStyle = '#fff'; ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(missionObjective(m, state.fires, p), w / 2, 82);
  drawObjectiveMarker(ctx, state, proj, w, h, time);
  // Warnings, loudest first.
  const warnings = [];
  if (p.stall) warnings.push(['STALL — nose down, add throttle', '#ff5a4d']);
  else if (p.y - terrainHeight(p.x, p.z) < 42 && !p.landed && !p.scooping) warnings.push(['TERRAIN — pull up', '#ffb84d']);
  if (p.scooping) warnings.push([`SCOOPING — tank ${Math.round(p.tank)}%`, '#7fd4f5']);
  if (p.fuel < 18) warnings.push(['LOW FUEL — land on the strip (B brakes)', '#ffb84d']);
  if (state.fires.some((f) => state.cabins.some((c) => c.hp > 0 && Math.hypot(c.x - f.x, c.z - f.z) < f.radius + 60)))
    warnings.push(['FIRE AT THE CABINS', '#ff7a4d']);
  warnings.slice(0, 2).forEach(([text, color], i) => {
    if (Math.floor(time * 2.4) % 2 === 0 || i > 0) {
      ctx.fillStyle = color; ctx.font = '900 21px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(text, w / 2, h * 0.20 + i * 30);
    }
  });
  // Controls footer, small but always there for a first-time pilot.
  ctx.fillStyle = 'rgba(10,12,22,0.55)'; ctx.fillRect(0, h - 30, w, 30);
  ctx.fillStyle = '#d7deeb'; ctx.font = '600 12.5px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('Arrows/WASD or mouse fly · Shift/Ctrl throttle · SPACE drop water · skim lake to scoop · C cockpit · B brake · P pause · M mute · H help · R restart', w / 2, h - 11);
  if (state.help) drawHelp(ctx, w, h);
  if (m.state === 'briefing') drawBriefing(ctx, w, h);
  if (state.paused) banner(ctx, w, h, 'PAUSED', 'Press P to keep flying');
  if (m.state === 'won' || m.state === 'lost') banner(ctx, w, h, m.state === 'won' ? 'VILLAGE SAVED' : 'SORTIE LOST',
    `${m.message}  Score ${m.score} · ${m.doused} fronts doused · Press R`);
}
function drawObjectiveMarker(ctx, state, proj, w, h, time) {
  const p = state.plane;
  const target = p.tank < 25 && state.fires.length
    ? { x: -780, y: 20, z: 520, label: 'LAKE — SCOOP', color: '#7fd4f5' }
    : (() => { const n = nearestFire(state.fires, p.x, p.z);
        return n ? { x: n.fire.x, y: n.fire.y + 46, z: n.fire.z, label: `FIRE ${Math.round(n.distance)}m`, color: '#ffb84d' } : null; })();
  if (!target) return;
  const pt = proj.project(target.x, target.y, target.z);
  const pulse = 1 + Math.sin(time * 5) * 0.14;
  if (pt && pt.x > 30 && pt.x < w - 30 && pt.y > 90 && pt.y < h - 60) {
    ctx.strokeStyle = target.color; ctx.lineWidth = 3;
    ctx.save(); ctx.translate(pt.x, pt.y); ctx.rotate(Math.PI / 4); ctx.scale(pulse, pulse);
    ctx.strokeRect(-13, -13, 26, 26); ctx.restore();
    ctx.fillStyle = target.color; ctx.font = '800 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(target.label, pt.x, pt.y - 24);
  } else {
    // Edge arrow pointing the way when the target is off-screen or behind.
    const bearing = Math.atan2(target.x - p.x, target.z - p.z);
    let rel = bearing - p.heading;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const ex = clamp(w / 2 + Math.sin(rel) * w * 0.40, 215, w - 275);
    const ey = h * 0.46;
    ctx.fillStyle = target.color;
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(rel > 0 ? Math.PI / 2 : -Math.PI / 2);
    ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(12, 12); ctx.lineTo(-12, 12); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.font = '800 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(target.label, ex, ey + 34);
  }
}
function drawBriefing(ctx, w, h) {
  panel(ctx, w / 2 - 330, h * 0.135, 660, 86);
  ctx.fillStyle = '#ffd98a'; ctx.font = '900 30px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('EMBERLINE FIREBOMBER', w / 2, h * 0.135 + 38);
  ctx.fillStyle = '#fff'; ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('Fires are closing on the cabins. Scoop the lake, douse five waves.  ENTER / click to take the controls.', w / 2, h * 0.135 + 66);
}
function drawHelp(ctx, w, h) {
  panel(ctx, w / 2 - 320, h * 0.22, 640, 300);
  ctx.fillStyle = '#ffd98a'; ctx.font = '900 24px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('HOW TO FLY THE FIREBOMBER', w / 2, h * 0.22 + 42);
  ctx.fillStyle = '#eef2fa'; ctx.font = '600 16px system-ui, sans-serif'; ctx.textAlign = 'left';
  const lines = [
    'Pull Down / S to climb, Up / W to descend, Left-Right to bank.',
    'Shift / E adds throttle, Ctrl / Q cuts it. Slow + steep = stall.',
    'Skim low and level over the lake: pontoons scoop a full tank.',
    'SPACE drops the tank ahead of you — lead the fire front.',
    'Fires spread downwind and eat cabins. Five waves to win.',
    'Land slow and aligned on the lit strip; B brakes, crews refuel',
    'and patch the hull. C swaps chase/cockpit. R restarts.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, w / 2 - 285, h * 0.22 + 84 + i * 30));
}
function banner(ctx, w, h, title, sub) {
  ctx.fillStyle = 'rgba(10,12,22,0.45)'; ctx.fillRect(0, h * 0.34, w, h * 0.2);
  ctx.fillStyle = '#ffd98a'; ctx.font = '900 46px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(title, w / 2, h * 0.34 + 62);
  ctx.fillStyle = '#fff'; ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText(sub, w / 2, h * 0.34 + 98);
}
