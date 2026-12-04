// Geometría de la zona y ubicación automática de la tarima, las carpas y los puestos.
// No usa librerías: la comparten el plano 2D y el mapa 3D.
import { S, CX, CY, toM, mToLatLon, WEST_20B, EAST_20B, ROADS, TOWERS, PARKS, MEDIAN } from './data/zona.js';
import { CARPA, TARIMA, SENDERO_ANCHO } from './config.js';
import { SHOPS, TENT_GROUPS } from './datos.js';
import { PLANO } from './data/plano.js';

/* =====================================================================
   3. GEOMETRÍA Y UBICACIÓN DE CARPAS (sin librerías: sirve para el 3D y para el plano 2D)
   ===================================================================== */
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export function crSample(pts, per) {                       // Catmull-Rom uniforme a través de los puntos
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(j => .5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}
export function makeCurve(poly) {                          // curva parametrizada por longitud de arco
  const cum = [0];
  for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
  const L = cum[cum.length - 1] || 1;
  const at = (u) => {
    const d = clamp(u, 0, 1) * L; let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    const f = (d - cum[lo]) / ((cum[hi] - cum[lo]) || 1);
    return [poly[lo][0] + (poly[hi][0] - poly[lo][0]) * f, poly[lo][1] + (poly[hi][1] - poly[lo][1]) * f];
  };
  return {
    length: L,
    pointAt: (u) => { const r = at(u); return { x:r[0], y:0, z:r[1] }; },
    tangentAt: (u) => { const e = 1.5 / L, a = at(u - e), b = at(u + e), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return { x:dx / l, y:0, z:dz / l }; },
    spaced: (n) => Array.from({ length:n + 1 }, (_, i) => at(i / n)),
  };
}
export const smooth = (pts, n = 8) => makeCurve(crSample(pts, 12)).spaced(pts.length * n);
export const segDist = (p, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};
export const lineDist = (p, pts) => { let d = 1e9; for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segDist(p, pts[i], pts[i + 1])); return d; };
export const inPoly = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > p[1]) !== (zj > p[1]) && p[0] < (xj - xi) * (p[1] - zi) / (zj - zi) + xi) c = !c; } return c; };
export const vadd = (p, d, k = 1) => ({ x:p.x + d.x * k, y:p.y || 0, z:p.z + d.z * k });
export const withY = (p, y) => ({ x:p.x, y, z:p.z });

export const W = 1236 * S, H = 912 * S;
export const parkM = PARKS.map(p => p.map(toM));
export const medianM = smooth(MEDIAN.map(toM), 4);
export const roadM = ROADS.map(r => ({ ...r, m: smooth(r.pts.map(toM), r.main ? 10 : 6) }));
export const towerRects = TOWERS.map(([cx, cy, L, Wd, ang]) => { const [x, z] = toM([cx, cy]); return { x, z, rot:-ang * Math.PI / 180, len:L * S, wid:Wd * S, hl:L * S / 2 + 2, hw:Wd * S / 2 + 2 }; });
export const inTower = (p) => towerRects.some(t => { const dx = p[0] - t.x, dz = p[1] - t.z, c = Math.cos(t.rot), s = Math.sin(t.rot); return Math.abs(dx * c - dz * s) < t.hl && Math.abs(dx * s + dz * c) < t.hw; });

// Sendero central: eje entre las dos calzadas de la Carrera 20B
export const W3 = smooth(WEST_20B.slice(3, 11).map(toM), 10), E3 = smooth(EAST_20B.slice(3, 11).map(toM), 10);
export const centerRaw = W3.map(p => { let b = null, bd = 1e9; for (const q of E3) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < bd) { bd = d; b = q; } } return [(p[0] + b[0]) / 2, (p[1] + b[1]) / 2]; });
export const paseoCurve = makeCurve(smooth(centerRaw.filter((_, i) => i % 7 === 0).slice(1, -1), 8));
export const paseoPts = paseoCurve.spaced(500);
export const PASEO_LEN = paseoCurve.length;
export const PATH_W = SENDERO_ANCHO;

// Tarima y camino de carpas en el tramo con más espacio a lado y lado (el orden y la tarima salen de data/plano.js)
export const TENT_W = CARPA.ancho, TENT_D = CARPA.fondo, ROW_GAP = CARPA.separacion, STAGE_W = TARIMA.ancho, STAGE_D = TARIMA.fondo;
export const tentCount = TENT_GROUPS.length, rows = Math.ceil(tentCount / 2);
const STAGE_END = PLANO.tarima === 'final';
export const rowLen = TENT_W + ROW_GAP, lineLen = STAGE_D + 6 + rows * rowLen;
export const roomAt = (u) => { const p = paseoCurve.pointAt(clamp(u, 0, 1)); return Math.min(lineDist([p.x, p.z], roadM[0].m) - 4.5, lineDist([p.x, p.z], roadM[1].m) - 4.1); };
export let startU = .1, bestMin = -1;
for (let u = .03; u + lineLen / PASEO_LEN <= .97; u += .005) {
  let mn = 1e9; for (let k = 0; k <= 20; k++) mn = Math.min(mn, roomAt(u + lineLen / PASEO_LEN * k / 20));
  if (mn > bestMin) { bestMin = mn; startU = u; }
}
// mover_metros del plano: corre toda la feria, sin salirse del separador
startU = clamp(startU + (+PLANO.mover_metros || 0) / PASEO_LEN, .02, .98 - lineLen / PASEO_LEN);
export const uAt = (meters) => startU + meters / PASEO_LEN;
export const frame = (u) => { const p = paseoCurve.pointAt(u), t = paseoCurve.tangentAt(u); return { p, t, n:{ x:-t.z, y:0, z:t.x } }; };
// Tarima al inicio (mira hacia las carpas) o al final (de espaldas al final, también mirando hacia las carpas)
export const firstRowAt = STAGE_END ? 0 : STAGE_D + 6;
export const stageF = frame(uAt(STAGE_END ? rows * rowLen + 6 + STAGE_D / 2 : STAGE_D / 2));
const stageT = STAGE_END ? { x:-stageF.t.x, y:0, z:-stageF.t.z } : stageF.t;
export const STAGE = { name:'Tarima central', pos:stageF.p, t:stageT, top:withY(stageF.p, 8.5) };
export const TENTS = [];
for (let t = 0; t < tentCount; t++) {
  const row = Math.floor(t / 2), side = t % 2 === 0 ? -1 : 1;
  const f = frame(uAt(firstRowAt + row * rowLen + TENT_W / 2));
  const c = vadd(f.p, f.n, side * (PATH_W / 2 + .8 + TENT_D / 2));
  TENTS.push({ num:t + 1, c, tan:f.t, front:{ x:-side * f.n.x, y:0, z:-side * f.n.z }, side, shops:[], top:withY(c, 4.6) });
}
// Cada carpa se reparte en partes iguales entre sus 1, 2 o 3 negocios (slot.x = centro del puesto, slot.w = ancho)
TENT_GROUPS.forEach((g, ti) => g.forEach((s, k) => {
  const tent = TENTS[ti], w = TENT_W / g.length, x = -TENT_W / 2 + w * (k + .5);
  s.tent = tent; tent.shops.push(s);
  s.slot = { x, w };
  s.pos = vadd(vadd(tent.c, tent.tan, x), tent.front, TENT_D / 2 - .4);
  s.top = withY(s.pos, 3.3);
  s.latlon = mToLatLon(s.pos.x, s.pos.z);
}));
export const FERIA_START = frame(uAt(firstRowAt)), FERIA_MID = frame(uAt(firstRowAt + rows * rowLen / 2)), FERIA_END = frame(uAt(lineLen));
export const feriaPts = paseoCurve.spaced(400).filter((_, i, a) => { const u = i / (a.length - 1); return u >= startU - .02 && u <= uAt(lineLen) + .02; });

