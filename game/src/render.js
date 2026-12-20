// Canvas 3D renderer: dusk sky, heightfield valley, pines, lake, fires, aircraft.
import { COLORS, WORLD, clamp, hash2, lerp } from './config.js';
import { terrainHeight } from './world.js';

// Camera basis from heading/pitch/bank; chase sits behind, cockpit at the pilot.
export function makeProjector(state, w, h) {
  const p = state.plane, cockpit = state.camera === 'cockpit';
  const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch);
  const F = { x: Math.sin(p.heading) * cp, y: sp, z: Math.cos(p.heading) * cp };
  let R = { x: Math.cos(p.heading), y: 0, z: -Math.sin(p.heading) };
  let U = { x: F.y * R.z - F.z * R.y, y: F.z * R.x - F.x * R.z, z: F.x * R.y - F.y * R.x };
  const roll = -p.bank * (cockpit ? 0.92 : 0.5);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const R2 = { x: R.x * cr + U.x * sr, y: R.y * cr + U.y * sr, z: R.z * cr + U.z * sr };
  const U2 = { x: U.x * cr - R.x * sr, y: U.y * cr - R.y * sr, z: U.z * cr - R.z * sr };
  R = R2; U = U2;
  const back = cockpit ? -2 : 52, up = cockpit ? 4.5 : 15;
  const cam = { x: p.x - F.x * back, y: p.y - F.y * back + up, z: p.z - F.z * back };
  const focal = h * 1.02;
  function project(x, y, z, clampNear = false) {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    let cz = dx * F.x + dy * F.y + dz * F.z;
    if (cz < 3 && !clampNear) return null;
    cz = Math.max(cz, 3);
    const cx = dx * R.x + dy * R.y + dz * R.z;
    const cy = dx * U.x + dy * U.y + dz * U.z;
    return { x: w / 2 + (cx / cz) * focal, y: h / 2 - (cy / cz) * focal, depth: cz, scale: focal / cz };
  }
  return { project, cam, F };
}
function fogColor(rgb, depth) {
  const t = clamp((depth - 350) / 1500, 0, 0.85);
  return `rgb(${rgb.map((v, i) => Math.round(lerp(v, COLORS.fog[i], t))).join(',')})`;
}
function terrainRGB(x, z, hgt) {
  const n = hash2(Math.round(x / 120), Math.round(z / 120));
  const mix = (a, b) => a.map((v, i) => Math.round(lerp(v, b[i], n)));
  if (hgt < 7) return [128, 112, 84];
  if (hgt < 70) return mix([46, 84, 52], [70, 102, 58]);
  if (hgt < 170) return mix([30, 68, 50], [52, 80, 58]);
  if (hgt < 330) return mix([74, 72, 92], [96, 90, 108]);
  return mix([205, 212, 228], [238, 240, 248]);
}
export function drawWorld(ctx, state, w, h, time) {
  drawSky(ctx, state, w, h);
  const proj = makeProjector(state, w, h);
  drawTerrain(ctx, proj, w, h);
  drawLakeAndStrip(ctx, proj, time);
  drawObjects(ctx, state, proj, time);
  drawParticles(ctx, state, proj);
  if (state.camera === 'cockpit') drawCockpit(ctx, state, w, h, time);
  else drawPlaneChase(ctx, state, w, h, time);
  return proj;
}
function drawSky(ctx, state, w, h) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, COLORS.skyTop); g.addColorStop(0.42, COLORS.skyMid);
  g.addColorStop(0.66, COLORS.skyLow); g.addColorStop(1, '#5a3d55');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // Low sun, fixed in the west; it slides across the sky as you turn.
  const sunAz = -1.25, rel = Math.atan2(Math.sin(sunAz - state.plane.heading), Math.cos(sunAz - state.plane.heading));
  const sx = w / 2 + rel * w * 0.42, sy = h * 0.46 - state.plane.pitch * h * 0.5;
  if (sx > -160 && sx < w + 160) {
    const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 230);
    glow.addColorStop(0, 'rgba(255,217,160,0.95)'); glow.addColorStop(0.25, 'rgba(255,160,90,0.45)');
    glow.addColorStop(1, 'rgba(255,140,80,0)');
    ctx.fillStyle = glow; ctx.fillRect(sx - 240, sy - 240, 480, 480);
    ctx.fillStyle = COLORS.sun; ctx.beginPath(); ctx.arc(sx, sy, 34, 0, 7); ctx.fill();
  }
  // Two snowy ridge silhouettes for depth beyond the heightfield.
  for (const [base, amp, col, par] of [[0.62, 0.20, 'rgba(76,60,98,0.8)', 130], [0.68, 0.13, 'rgba(50,42,74,0.92)', 210]]) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 16) {
      const t = (x + state.plane.heading * par) / w;
      const peak = Math.pow(Math.abs(Math.sin(t * 11.7 + par)), 0.55);
      const y = h * base - peak * h * amp - Math.abs(Math.sin(t * 31 + par)) * h * 0.035
        + state.plane.pitch * h * 0.35;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  }
}
function drawTerrain(ctx, proj, w, h) {
  const step = 120, range = 1800, cam = proj.cam;
  const gx = Math.round(cam.x / step) * step, gz = Math.round(cam.z / step) * step;
  const quads = [];
  for (let x = gx - range; x < gx + range; x += step) for (let z = gz - range; z < gz + range; z += step) {
    const corners = [[x, z], [x + step, z], [x + step, z + step], [x, z + step]]
      .map(([cx, cz]) => ({ x: cx, z: cz, y: terrainHeight(cx, cz) }));
    const mid = corners[0];
    const depth = Math.hypot(mid.x - cam.x, mid.z - cam.z);
    quads.push({ corners, depth, hgt: corners.reduce((s, c) => s + c.y, 0) / 4 });
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const q of quads) {
    const pts = q.corners.map((c) => proj.project(c.x, c.y, c.z, true));
    if (pts.every((pt) => pt.x < -80 || pt.x > w + 80 || pt.y < -80 || pt.y > h + 80)) continue;
    ctx.fillStyle = fogColor(terrainRGB(q.corners[0].x, q.corners[0].z, q.hgt), q.depth);
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath(); ctx.fill();
  }
}
function poly(ctx, proj, points, fill) {
  const pts = points.map(([x, y, z]) => proj.project(x, y, z, true));
  ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath(); ctx.fill(); return pts;
}
function drawLakeAndStrip(ctx, proj, time) {
  const L = WORLD.lake, rim = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    rim.push([L.x + Math.cos(a) * L.radius, L.waterY, L.z + Math.sin(a) * L.radius]);
  }
  poly(ctx, proj, rim, COLORS.lake);
  // Sun glints shimmering on the scoop lane.
  ctx.strokeStyle = 'rgba(255,205,150,0.55)'; ctx.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    const gx = L.x - 260 + i * 62, gz = L.z - 120 + Math.sin(time * 1.4 + i * 2.1) * 26;
    const a = proj.project(gx, L.waterY + 1, gz), b = proj.project(gx + 44, L.waterY + 1, gz + 8);
    if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }
  const S = WORLD.strip, c = Math.cos(S.heading), s = Math.sin(S.heading);
  const corner = (along, across) => [S.x + along * s + across * c, 15, S.z + along * c - across * s];
  poly(ctx, proj, [corner(-S.length / 2, -S.width / 2), corner(S.length / 2, -S.width / 2),
    corner(S.length / 2, S.width / 2), corner(-S.length / 2, S.width / 2)], '#3c3f4a');
  ctx.strokeStyle = 'rgba(244,234,216,0.9)'; ctx.lineWidth = 3; ctx.setLineDash([16, 14]);
  const a = proj.project(...corner(-S.length / 2 + 20, 0)), b = proj.project(...corner(S.length / 2 - 20, 0));
  if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  ctx.setLineDash([]);
  // Threshold lights so the runway reads at dusk (criterion-1 anchor).
  for (let i = -4; i <= 4; i++) for (const side of [-1, 1]) {
    const pt = proj.project(...corner(i * 68, side * (S.width / 2 + 5)));
    if (pt) { ctx.fillStyle = '#ffd9a0'; ctx.beginPath(); ctx.arc(pt.x, pt.y, Math.max(1.6, pt.scale * 1.1), 0, 7); ctx.fill(); }
  }
}
function drawObjects(ctx, state, proj, time) {
  const cam = proj.cam, items = [];
  for (const t of state.pines) {
    const d = Math.hypot(t.x - cam.x, t.z - cam.z);
    if (d < 1550) items.push({ d, kind: 'pine', o: t });
  }
  for (const c of state.cabins) items.push({ d: Math.hypot(c.x - cam.x, c.z - cam.z), kind: 'cabin', o: c });
  for (const f of state.fires) items.push({ d: Math.hypot(f.x - cam.x, f.z - cam.z), kind: 'fire', o: f });
  items.sort((a, b) => b.d - a.d);
  for (const it of items) {
    if (it.kind === 'pine') drawPine(ctx, proj, it.o, it.d);
    else if (it.kind === 'cabin') drawCabin(ctx, proj, it.o, it.d);
    else drawFire(ctx, proj, it.o, time);
  }
}
function drawPine(ctx, proj, t, depth) {
  const base = proj.project(t.x, t.y, t.z); if (!base) return;
  const s = base.scale, hh = t.size * s;
  if (hh < 3) return;
  ctx.fillStyle = fogColor([74, 52, 38], depth);
  ctx.fillRect(base.x - s * 0.5, base.y - hh * 0.18, Math.max(1, s), hh * 0.18);
  ctx.fillStyle = fogColor([30, 70, 54], depth);
  for (let i = 0; i < 3; i++) {
    const wdt = hh * (0.52 - i * 0.13), y0 = base.y - hh * (0.12 + i * 0.27);
    ctx.beginPath(); ctx.moveTo(base.x - wdt / 2, y0); ctx.lineTo(base.x + wdt / 2, y0);
    ctx.lineTo(base.x, y0 - hh * 0.42); ctx.closePath(); ctx.fill();
  }
}
function drawCabin(ctx, proj, c, depth) {
  const y = terrainHeight(c.x, c.z);
  const p = proj.project(c.x, y, c.z); if (!p) return;
  const s = p.scale, wdt = 26 * s, hgt = 15 * s;
  if (wdt < 4) return;
  const burnt = c.hp <= 0;
  ctx.fillStyle = fogColor(burnt ? [40, 36, 38] : [122, 84, 56], depth);
  ctx.fillRect(p.x - wdt / 2, p.y - hgt, wdt, hgt);
  ctx.fillStyle = fogColor(burnt ? [26, 24, 28] : [84, 44, 40], depth);
  ctx.beginPath(); ctx.moveTo(p.x - wdt * 0.62, p.y - hgt); ctx.lineTo(p.x + wdt * 0.62, p.y - hgt);
  ctx.lineTo(p.x, p.y - hgt * 1.65); ctx.closePath(); ctx.fill();
  if (!burnt && c.lit) { // lamplit windows: the homes you are defending
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(p.x - wdt * 0.32, p.y - hgt * 0.72, wdt * 0.18, hgt * 0.3);
    ctx.fillRect(p.x + wdt * 0.14, p.y - hgt * 0.72, wdt * 0.18, hgt * 0.3);
  }
}
function drawFire(ctx, proj, f, time) {
  const p = proj.project(f.x, f.y, f.z); if (!p) return;
  const s = p.scale, r = f.radius * s;
  const glow = ctx.createRadialGradient(p.x, p.y - r * 0.3, 2, p.x, p.y - r * 0.3, r * 2.1);
  glow.addColorStop(0, 'rgba(255,140,40,0.55)'); glow.addColorStop(1, 'rgba(255,90,20,0)');
  ctx.fillStyle = glow; ctx.fillRect(p.x - r * 2.1, p.y - r * 2.4, r * 4.2, r * 4.2);
  // Smoke column leaning with the wind, thinning as it climbs.
  for (let i = 0; i < 7; i++) {
    const t = ((time * 0.14 + i / 7 + hash2(f.x, i)) % 1);
    const sx = p.x + t * r * 1.5, sy = p.y - r * (0.5 + t * 3.4);
    ctx.fillStyle = `rgba(52,46,58,${0.34 * (1 - t)})`;
    ctx.beginPath(); ctx.arc(sx, sy, r * (0.32 + t * 0.75), 0, 7); ctx.fill();
  }
  // Flame tongues flickering over the front.
  for (let i = 0; i < 11; i++) {
    const fx = p.x + (hash2(f.x + i * 13, f.z) - 0.5) * r * 1.7;
    const fh = r * (0.55 + hash2(i, f.z) * 0.75) * f.intensity
      * (0.82 + 0.3 * Math.sin(time * 11 + i * 2.4));
    ctx.fillStyle = i % 3 ? 'rgba(255,110,28,0.92)' : 'rgba(255,190,60,0.95)';
    ctx.beginPath(); ctx.moveTo(fx - r * 0.13, p.y); ctx.lineTo(fx + r * 0.13, p.y);
    ctx.lineTo(fx + Math.sin(time * 7 + i) * r * 0.08, p.y - fh); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(30,22,20,0.85)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.95, r * 0.22, 0, 0, 7); ctx.fill();
}
function drawParticles(ctx, state, proj) {
  for (const pt of state.particles) {
    const p = proj.project(pt.x, pt.y, pt.z); if (!p) continue;
    const r = Math.min(9, Math.max(1.2, pt.size * p.scale));
    ctx.fillStyle = pt.color; ctx.globalAlpha = clamp(pt.life, 0, 1);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
// The firebomber from chase view: high wing, twin pontoons, belly tank, tail art.
export function drawPlaneChase(ctx, state, w, h, time) {
  const p = state.plane, cx = w / 2, cy = h * 0.60 + p.pitch * h * 0.10;
  const span = Math.min(w * 0.37, 480);
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(p.bank * 0.85);
  const u = span / 100;
  // Pontoons and struts (it scoops from the lake, so it wears floats).
  ctx.fillStyle = '#7a2a20';
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(side * 16 * u, 15.5 * u, 11 * u, 2.3 * u, side * 0.10, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(40,34,40,0.9)'; ctx.lineWidth = 1.6 * u;
    ctx.beginPath(); ctx.moveTo(side * 8 * u, 6 * u); ctx.lineTo(side * 15 * u, 15 * u);
    ctx.moveTo(side * 24 * u, 2 * u); ctx.lineTo(side * 19 * u, 15 * u); ctx.stroke();
  }
  // Main wing with red tips and navigation lights.
  const wing = ctx.createLinearGradient(-span / 2, 0, span / 2, 0);
  wing.addColorStop(0, COLORS.planeRed); wing.addColorStop(0.16, COLORS.planeCream);
  wing.addColorStop(0.84, COLORS.planeCream); wing.addColorStop(1, COLORS.planeRed);
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(-span / 2, -4 * u); ctx.lineTo(-7 * u, -9 * u); ctx.lineTo(7 * u, -9 * u);
  ctx.lineTo(span / 2, -4 * u); ctx.lineTo(span / 2, 1.5 * u); ctx.lineTo(-span / 2, 1.5 * u);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ff4a3d'; ctx.beginPath(); ctx.arc(-span / 2 + 3 * u, -2 * u, 2.2 * u, 0, 7); ctx.fill();
  ctx.fillStyle = '#3dff7a'; ctx.beginPath(); ctx.arc(span / 2 - 3 * u, -2 * u, 2.2 * u, 0, 7); ctx.fill();
  // Fuselage, canopy, belly water tank.
  const body = ctx.createLinearGradient(0, -14 * u, 0, 14 * u);
  body.addColorStop(0, '#fbf4e2'); body.addColorStop(0.55, COLORS.planeCream); body.addColorStop(1, '#b8a888');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, 0, 7.2 * u, 15 * u, 0, 0, 7); ctx.fill();
  ctx.fillStyle = COLORS.planeRed; ctx.fillRect(-7.2 * u, 3.2 * u, 14.4 * u, 1.1 * u);
  ctx.fillStyle = 'rgba(38,64,86,0.95)';
  ctx.beginPath(); ctx.ellipse(0, -8.5 * u, 5.0 * u, 4.6 * u, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(180,225,245,0.75)';
  ctx.beginPath(); ctx.ellipse(-2 * u, -10 * u, 2.6 * u, 1.8 * u, -0.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#31566e';
  ctx.beginPath(); ctx.ellipse(0, 9.8 * u, 5.6 * u, 3.4 * u, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#bfe6f5'; ctx.font = `bold ${Math.max(9, 4.6 * u)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.fillText('', 0, 11.2 * u);
  // Tailplane and fin, closer to the camera and larger.
  ctx.fillStyle = COLORS.planeCream;
  ctx.beginPath(); ctx.moveTo(-19 * u, 12.5 * u); ctx.lineTo(19 * u, 12.5 * u);
  ctx.lineTo(15 * u, 16.5 * u); ctx.lineTo(-15 * u, 16.5 * u); ctx.closePath(); ctx.fill();
  ctx.fillStyle = COLORS.planeRed;
  ctx.beginPath(); ctx.moveTo(-1.5 * u, 15 * u); ctx.lineTo(1.5 * u, 15 * u);
  ctx.lineTo(0.9 * u, 3 * u); ctx.lineTo(-0.9 * u, 3 * u); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#8c2f22'; ctx.font = `bold ${Math.max(8, 3.6 * u)}px system-ui, sans-serif`;
  ctx.fillText('EMBERLINE', 0, 15.4 * u);
  // Propeller blur disc peeking past the cowling.
  ctx.strokeStyle = 'rgba(230,230,240,0.35)'; ctx.lineWidth = 2.4 * u;
  ctx.beginPath(); ctx.ellipse(0, -13 * u, 15 * u, 4.6 * u, 0, 0, 7); ctx.stroke();
  const pa = p.propAngle;
  ctx.strokeStyle = 'rgba(30,28,34,0.65)'; ctx.lineWidth = 1.7 * u;
  ctx.beginPath();
  ctx.moveTo(Math.cos(pa) * 14 * u, -13 * u + Math.sin(pa) * 4.2 * u);
  ctx.lineTo(-Math.cos(pa) * 14 * u, -13 * u - Math.sin(pa) * 4.2 * u); ctx.stroke();
  ctx.restore();
}
// Cockpit: glareshield, six lit gauges, attitude ball, yoke, cowling and prop arc.
export function drawCockpit(ctx, state, w, h, time) {
  const p = state.plane;
  // Window pillars and cowling.
  ctx.fillStyle = 'rgba(24,24,34,0.96)';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w * 0.10, 0); ctx.lineTo(w * 0.20, h * 0.72); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(w, 0); ctx.lineTo(w * 0.90, 0); ctx.lineTo(w * 0.80, h * 0.72); ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  ctx.fillStyle = COLORS.planeRed;
  ctx.beginPath(); ctx.ellipse(w / 2, h * 0.78, w * 0.13, h * 0.075, 0, Math.PI, 0); ctx.fill();
  ctx.strokeStyle = 'rgba(235,235,245,0.4)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.ellipse(w / 2, h * 0.68, w * 0.085, h * 0.105, 0, 0, 7); ctx.stroke();
  const pa = p.propAngle;
  ctx.strokeStyle = 'rgba(25,25,32,0.7)'; ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(w / 2 + Math.cos(pa) * w * 0.082, h * 0.68 + Math.sin(pa) * h * 0.10);
  ctx.lineTo(w / 2 - Math.cos(pa) * w * 0.082, h * 0.68 - Math.sin(pa) * h * 0.10); ctx.stroke();
  // Instrument panel.
  const panelY = h * 0.735;
  ctx.fillStyle = '#191c28'; ctx.fillRect(0, panelY, w, h - panelY);
  ctx.fillStyle = '#232838'; ctx.fillRect(0, panelY, w, 6);
  const gauges = [
    ['SPEED kt', Math.round(p.speed * 1.94), p.speed / 118],
    ['ALT ft', Math.round(p.y * 3.28), p.y / 700],
    ['HEADING', String(Math.round(((p.heading * 180 / Math.PI) % 360 + 360) % 360)).padStart(3, '0') + '°',
      (((p.heading * 180 / Math.PI) % 360 + 360) % 360) / 360],
    ['TANK', Math.round(p.tank) + '%', p.tank / 100],
    ['FUEL', Math.round(p.fuel) + '%', p.fuel / 100],
    ['HULL', Math.round(p.hull) + '%', p.hull / 100],
  ];
  gauges.forEach(([label, value, frac], i) => {
    const gx = w * (0.17 + i * 0.112), gy = panelY + h * 0.105, r = h * 0.072;
    ctx.fillStyle = '#0d1018'; ctx.beginPath(); ctx.arc(gx, gy, r, 0, 7); ctx.fill();
    ctx.strokeStyle = '#8f9bb3'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(gx, gy, r * 0.82, Math.PI * 0.75, Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5); ctx.stroke();
    const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + Math.cos(a) * r * 0.72, gy + Math.sin(a) * r * 0.72); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(12, h * 0.024)}px system-ui, sans-serif`; ctx.textAlign = 'center';
    ctx.fillText(String(value), gx, gy + r * 0.42);
    ctx.fillStyle = '#aeb9cc'; ctx.font = `${Math.max(9, h * 0.016)}px system-ui, sans-serif`;
    ctx.fillText(label, gx, gy + r + h * 0.028);
  });
  // Attitude indicator with bank/pitch, then the yoke the pilot is holding.
  const ax = w * 0.875, ay = panelY + h * 0.105, ar = h * 0.082;
  ctx.save(); ctx.beginPath(); ctx.arc(ax, ay, ar, 0, 7); ctx.clip();
  ctx.translate(ax, ay); ctx.rotate(-p.bank); ctx.translate(0, p.pitch * ar * 1.4);
  ctx.fillStyle = '#3d6f9e'; ctx.fillRect(-ar * 1.6, -ar * 1.6, ar * 3.2, ar * 1.6);
  ctx.fillStyle = '#7a5a3a'; ctx.fillRect(-ar * 1.6, 0, ar * 3.2, ar * 1.6);
  ctx.restore();
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(ax - ar * 0.55, ay); ctx.lineTo(ax - ar * 0.16, ay);
  ctx.lineTo(ax, ay + ar * 0.14); ctx.lineTo(ax + ar * 0.16, ay); ctx.lineTo(ax + ar * 0.55, ay); ctx.stroke();
  ctx.strokeStyle = '#8f9bb3'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(ax, ay, ar, 0, 7); ctx.stroke();
  ctx.fillStyle = '#aeb9cc'; ctx.font = `${Math.max(9, h * 0.016)}px system-ui, sans-serif`; ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', ax, ay + ar + h * 0.028);
  ctx.save(); ctx.translate(w / 2, h * 0.97); ctx.rotate(p.bank * 0.8);
  ctx.strokeStyle = '#11141e'; ctx.lineWidth = h * 0.028; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-w * 0.085, 0); ctx.quadraticCurveTo(0, -h * 0.055, w * 0.085, 0); ctx.stroke();
  ctx.restore();
}
