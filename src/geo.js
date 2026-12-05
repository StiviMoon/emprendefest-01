// Geometría de la zona y ubicación automática de la tarima, las carpas y los puestos.
// No usa librerías: la comparten el plano 2D y el mapa 3D. Las calles y edificios reales vienen de ciudad.js.
import { mToLatLon } from './data/zona.js';
import { CALLES, SEPARADOR, VERDES, TORRES_REALES, TORRES_CONJUNTOS, densify } from './ciudad.js';
import { CARPA, TARIMA, SENDERO_ANCHO } from './config.js';
import { SHOPS, CARPAS } from './datos.js';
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
function distanciaCuadradaAlSegmento(p, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t));
  const x = p[0] - a[0] - t * dx, z = p[1] - a[1] - t * dz;
  return x * x + z * z;
}
export const segDist = (p, a, b) => Math.sqrt(distanciaCuadradaAlSegmento(p, a, b));
export function lineDist(p, pts) {
  let min = 1e18;
  for (let i = 1; i < pts.length; i++) {
    min = Math.min(min, distanciaCuadradaAlSegmento(p, pts[i - 1], pts[i]));
  }
  return Math.sqrt(min);
}
export const inPoly = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > p[1]) !== (zj > p[1]) && p[0] < (xj - xi) * (p[1] - zi) / (zj - zi) + xi) c = !c; } return c; };
export const vadd = (p, d, k = 1) => ({ x:p.x + d.x * k, y:p.y || 0, z:p.z + d.z * k });
export const withY = (p, y) => ({ x:p.x, y, z:p.z });

export const parkM = VERDES;
// Calles: { name, w (ancho de calzada en m), main, priv, sep (calzada del separador), m (puntos cada ≤4 m) }
export const roadM = CALLES;
export const towerRects = [...TORRES_REALES, ...TORRES_CONJUNTOS].map(t => ({ ...t, hl:t.len / 2 + 2, hw:t.wid / 2 + 2 }));
export const inTower = (p) => towerRects.some(t => { const dx = p[0] - t.x, dz = p[1] - t.z, c = Math.cos(t.rot), s = Math.sin(t.rot); return Math.abs(dx * c - dz * s) < t.hl && Math.abs(dx * s + dz * c) < t.hw; });

// Sendero central: eje entre las dos calzadas de la Carrera 20B (vías de un solo sentido en OpenStreetMap)
export const W3 = densify(SEPARADOR.oeste, 2);
export const E3 = densify(SEPARADOR.este, 2).filter(p => lineDist(p, SEPARADOR.oeste) < 60);   // solo el tramo frente a la otra calzada
export const centerRaw = W3.map(p => { let b = null, bd = 1e9; for (const q of E3) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < bd) { bd = d; b = q; } } return [(p[0] + b[0]) / 2, (p[1] + b[1]) / 2]; });
// Separador (zona verde entre las dos calzadas)
export const medianM = (() => {
  const e = Math.hypot(W3.at(-1)[0] - E3[0][0], W3.at(-1)[1] - E3[0][1]) < Math.hypot(W3.at(-1)[0] - E3.at(-1)[0], W3.at(-1)[1] - E3.at(-1)[1]) ? E3 : E3.slice().reverse();
  return [...W3, ...e];
})();
export const paseoCurve = makeCurve(smooth(centerRaw.filter((_, i) => i % 7 === 0).slice(1, -1), 8));
export const paseoPts = paseoCurve.spaced(500);
export const PASEO_LEN = paseoCurve.length;
export const PATH_W = SENDERO_ANCHO;

// Tarima y camino de carpas en el tramo con más espacio a lado y lado (el orden y la tarima salen de data/plano.js)
export const TENT_W = CARPA.ancho, TENT_D = CARPA.fondo, ROW_GAP = CARPA.separacion, STAGE_W = TARIMA.ancho, STAGE_D = TARIMA.fondo;
const STAGE_END = PLANO.tarima === 'final';
export const tentCount = CARPAS.length;
// Medidas a lo largo del sendero, en metros desde la tarima (m = 0 en su borde de atrás):
//   tarima → carpa frente a la tarima (en medio) → dos filas (la izquierda abre con el puesto independiente)
//   → carpa final (en medio, la Y) → inscritos sin carpa en el plano
const anchoDe = () => TENT_W;                        // todas las carpas miden lo mismo; sus 1 a 4 puestos se reparten adentro
const by = (l) => CARPAS.filter(c => c.lugar === l);
const frente = by('frente')[0], indep = by('independiente')[0], fin = by('final')[0], extras = by('extra');
const princ = by('principal')[0], indepD = by('independiente_der')[0];
const slots = [];                                    // { c, m (centro), lado: -1 izquierda · 1 derecha · 0 en medio, mira: 1 lejos de la tarima · -1 hacia ella }
let m = STAGE_D + 2;
if (frente) { slots.push({ c:frente, m:m + TENT_D / 2, lado:0, mira:1 }); m += TENT_D + 3; } else m += 4;
export const firstRowAt = m;
let izq = m, der = m;
const fila = (c, lado) => { const w = anchoDe(c); if (lado < 0) { slots.push({ c, m:izq + w / 2, lado }); izq += w + ROW_GAP; } else { slots.push({ c, m:der + w / 2, lado }); der += w + ROW_GAP; } };
if (indep) fila(indep, -1);
// A la derecha de la tarima (a la altura de la carpa 15): los puestos independientes.
// La carpa principal no va aparte: es la tarima misma (sus puestos se ubican sobre el escenario, más abajo)
let r0 = STAGE_D + 2;
for (const c of [indepD]) if (c) { const w = anchoDe(c); slots.push({ c, m:r0 + w / 2, lado:1 }); r0 += w + ROW_GAP; }
der = Math.max(izq, r0);                               // la fila derecha arranca a la altura de la carpa 16
for (const c of CARPAS) if (c.lugar === 'izquierda') fila(c, -1); else if (c.lugar === 'derecha') fila(c, 1);
m = Math.max(izq, der) - ROW_GAP;
if (fin) { slots.push({ c:fin, m:m + 2 + TENT_D / 2, lado:0, mira:-1 }); m += TENT_D + 4; }
if (extras.length) { izq = der = m + 2; extras.forEach((c, i) => fila(c, i % 2 ? 1 : -1)); m = Math.max(izq, der) - ROW_GAP; }
export const rows = Math.ceil(slots.length / 2), rowLen = TENT_W + ROW_GAP, lineLen = m + 1;
// Espacio libre a lado y lado del sendero: hasta las calzadas y hasta las calles que cruzan el separador (Calle 8)
const sepRoads = roadM.filter(r => r.sep), crossRoads = roadM.filter(r => !r.sep && !r.priv && r.m.some(p => lineDist(p, SEPARADOR.oeste) < 90));
export const roomAt = (u) => {
  const p = paseoCurve.pointAt(clamp(u, 0, 1)), q = [p.x, p.z];
  let m = 1e9;
  for (const r of sepRoads) m = Math.min(m, lineDist(q, r.pts) - r.w / 2 - .5);
  for (const r of crossRoads) m = Math.min(m, lineDist(q, r.pts) - r.w / 2 - 3);
  return m;
};
export let startU = .1, bestMin = -1;
for (let u = .03; u + lineLen / PASEO_LEN <= .97; u += .005) {
  let mn = 1e9; for (let k = 0; k <= 20; k++) mn = Math.min(mn, roomAt(u + lineLen / PASEO_LEN * k / 20));
  if (mn > bestMin) { bestMin = mn; startU = u; }
}
// mover_metros del plano: corre toda la feria, sin salirse del separador
startU = clamp(startU + (+PLANO.mover_metros || 0) / PASEO_LEN, .02, .98 - lineLen / PASEO_LEN);
export const uAt = (meters) => startU + meters / PASEO_LEN;
export const frame = (u) => { const p = paseoCurve.pointAt(u), t = paseoCurve.tangentAt(u); return { p, t, n:{ x:-t.z, y:0, z:t.x } }; };
// Marco a `d` metros de la tarima, con t apuntando lejos de ella (con la tarima al final se recorre al revés)
const at = (d) => {
  const f = frame(uAt(STAGE_END ? lineLen - d : d));
  return STAGE_END ? { p:f.p, t:{ x:-f.t.x, y:0, z:-f.t.z }, n:{ x:-f.n.x, y:0, z:-f.n.z } } : f;
};
export const stageF = at(STAGE_D / 2);
export const STAGE = { name:'Tarima central', pos:stageF.p, t:stageF.t, top:withY(stageF.p, 8.5) };
// Carpas: las de las filas miran al sendero; la de frente a la tarima y la del final, en medio, miran a lo largo
export const TENTS = [];
// Reparte los puestos de una carpa: cada puesto mide lo mismo (slot.x = centro a lo largo de la carpa, slot.w = ancho).
// Con 3 o 4 puestos los logos van en zigzag (alto, bajo…) para que no se tapen entre vecinos.
function ubicarPuestos(t, c, alFrente, alto, altoZig) {
  const w = t.w, pw = w / Math.max(1, c.puestos.length), zig = c.puestos.length >= 3;
  t.puestos = c.puestos.map((p, k) => ({ ...p, x:-w / 2 + pw * (k + .5), w:pw }));
  t.puestos.forEach((p, k) => { if (!p.shop) return;
    const s = p.shop;
    s.tent = t; t.shops.push(s);
    s.slot = { x:p.x, w:p.w };
    s.pos = vadd(vadd(t.c, t.tan, p.x), t.front, alFrente);
    s.top = withY(s.pos, zig && k % 2 ? altoZig : alto);
    s.latlon = mToLatLon(s.pos.x, s.pos.z);
  });
}
for (const { c, m: d, lado, mira } of slots) {
  const f = at(d), w = anchoDe(c);
  const t = lado ? { idx:CARPAS.indexOf(c), num:c.num, label:c.label, lugar:c.lugar, w, c:vadd(f.p, f.n, lado * (PATH_W / 2 + .8 + TENT_D / 2)), tan:f.t, front:{ x:-lado * f.n.x, y:0, z:-lado * f.n.z }, side:lado }
    : { idx:CARPAS.indexOf(c), num:c.num, label:c.label, lugar:c.lugar, w, c:f.p, tan:f.n, front:{ x:mira * f.t.x, y:0, z:mira * f.t.z }, side:0 };
  t.shops = []; t.top = withY(t.c, 4.6);
  ubicarPuestos(t, c, TENT_D / 2 - .4, 3.3, 4.5);
  TENTS.push(t);
}
// Carpa principal = la tarima (carpa grande con el escenario): sus puestos van a lo ancho, al frente del escenario
if (princ) {
  const f = stageF, w = STAGE_W - 1.5;
  const t = { idx:CARPAS.indexOf(princ), num:princ.num, label:princ.label, lugar:'principal', enTarima:true, w,
    c:f.p, tan:{ x:f.t.z, y:0, z:-f.t.x }, front:{ x:f.t.x, y:0, z:f.t.z }, side:0 };
  t.shops = []; t.top = withY(vadd(f.p, f.t, STAGE_D / 2 - 1.2), 9.8);
  ubicarPuestos(t, princ, STAGE_D / 2 - 1.2, 7.6, 8.8);
  TENTS.push(t);
}
TENTS.sort((a, b) => a.idx - b.idx);
const along = (d) => frame(uAt(STAGE_END ? lineLen - d : d));
export const FERIA_START = along(firstRowAt), FERIA_MID = along(lineLen / 2), FERIA_END = along(STAGE_END ? 0 : lineLen);
export const feriaPts = paseoCurve.spaced(400).filter((_, i, a) => { const u = i / (a.length - 1); return u >= startU - .02 && u <= uAt(lineLen) + .02; });

