// Ciudad Guabinas con datos reales, común al plano 2D y al mapa 3D (sin librerías):
// - data/ciudad.json (lo genera scripts/importar-ciudad.py): calles, parques y zonas de OpenStreetMap; edificios
//   de OSM, Microsoft, Google Open Buildings y el calco de 2025 (scripts/trazado-2025.osm); suelo de ESA WorldCover;
//   comercios de Overture;
// - data/conjuntos.json: los conjuntos con su ubicación de Google Maps (editable a mano);
// - data/pisos.json: pisos aproximados de las torres por zona (estimados por la fachada en la imagen; editable).
// Un conjunto sin huellas cerca (ninguno hoy, pero puede pasar con uno nuevo) recibe torres representativas.
import CIUDAD from './data/ciudad.json';
import LISTA from './data/conjuntos.json';
import PISOS from './data/pisos.json';
import { latLonToM } from './data/zona.js';

export const CREDITO = '© OpenStreetMap · Microsoft · Google · ESA WorldCover · Overture';

/* ---------- Ayudas de geometría (propias: geo.js importa este módulo) ---------- */
const segDist = (p, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};
const lineDist = (p, pts) => { let d = 1e9; for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segDist(p, pts[i], pts[i + 1])); return d; };
// Parte los tramos largos para que ninguno pase de `step` metros (vías, índices y recorridos más parejos)
export function densify(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  return out;
}
// Índice por celdas: add(cosa, a, b, radio) la guarda en las celdas que toca el tramo a→b; at(p) devuelve lo cercano
export function cellIndex(size = 32) {
  const m = new Map(), none = [], key = (i, j) => i * 65536 + j;
  return {
    add(item, a, b, r) {
      const i0 = Math.floor((Math.min(a[0], b[0]) - r) / size), i1 = Math.floor((Math.max(a[0], b[0]) + r) / size);
      const j0 = Math.floor((Math.min(a[1], b[1]) - r) / size), j1 = Math.floor((Math.max(a[1], b[1]) + r) / size);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = key(i, j); let c = m.get(k); if (!c) m.set(k, c = []); c.push(item); }
    },
    at(p) { return m.get(key(Math.floor(p[0] / size), Math.floor(p[1] / size))) || none; },
  };
}

/* ---------- Calles ---------- */
// kind: 'principal' (Calle 10, Carrera 20B), 'secundaria' (calles de barrio) o 'privada' (vías internas de conjuntos)
export const CALLES = CIUDAD.calles.map(c => ({
  name:c.n, w:c.w, kind:c.t, main:c.t === 'principal', priv:c.t === 'privada', sep:!!c.sep, pts:c.p, m:densify(c.p, 4),
}));
export const SEPARADOR = { oeste:CIUDAD.separador.oeste, este:CIUDAD.separador.este };
export const VERDES = CIUDAD.verdes;
export const INDUSTRIA = CIUDAD.industria;
// Bloques de torres pegadas: las huellas automáticas (Microsoft, Google) a veces juntan varias torres de un
// conjunto en un solo polígono ancho, y el importador lo toma por bodega (una caja plana). Si queda junto a un
// conjunto y fuera de la zona industrial, se rellena con torres (torresDeBloque, más abajo).
const inPolyC = (p, pol) => { let c = false; for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) { const [xi, zi] = pol[i], [xj, zj] = pol[j]; if ((zi > p[1]) !== (zj > p[1]) && p[0] < (xj - xi) * (p[1] - zi) / (zj - zi) + xi) c = !c; } return c; };
const PIN_CONJUNTOS = LISTA.map(c => latLonToM(c.lat, c.lon));
const esBloque = (e) => e.k === 'bodega' && e.p && (e.s === 'ms' || e.s === 'google') && (() => {
  const c = [e.p.reduce((a, q) => a + q[0], 0) / e.p.length, e.p.reduce((a, q) => a + q[1], 0) / e.p.length];
  return PIN_CONJUNTOS.some(q => Math.hypot(q[0] - c[0], q[1] - c[1]) < 120) && !CIUDAD.industria.some(z => inPolyC(c, z));
})();
const BLOQUES = CIUDAD.edificios.filter(esBloque);
// Separador de la Carrera 20B (zona verde entre las dos calzadas): ahí va la feria, así que no lleva edificios
const SEP_POL = (() => {
  const o = SEPARADOR.oeste, e = SEPARADOR.este, d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  return [...o, ...(d(o.at(-1), e[0]) < d(o.at(-1), e.at(-1)) ? e : e.slice().reverse())];
})();
const enSeparador = (e) => e.p && inPolyC([e.p.reduce((a, q) => a + q[0], 0) / e.p.length, e.p.reduce((a, q) => a + q[1], 0) / e.p.length], SEP_POL);
// Casas, bodegas y filas de paneles solares con su huella real (polígono); torres y obras van como rectángulos
export const EDIFICIOS = CIUDAD.edificios.filter(e => e.p && e.k !== 'torre' && e.k !== 'obra' && !BLOQUES.includes(e) && !enSeparador(e)).map((e, indice) => ({ kind:e.k, pts:e.p, indice }));
// Pisos por zona (data/pisos.json): la primera zona que contiene la torre manda; fuera de todas, null (el 3D
// usa su lista de pisos aproximados)
const ZONAS_PISOS = PISOS.map(z => { const [x, zz] = latLonToM(z.lat, z.lon); return { x, z:zz, r:z.radio, pisos:z.pisos }; });
const pisosEn = (x, z) => (ZONAS_PISOS.find(q => Math.hypot(q.x - x, q.z - z) < q.r) || {}).pisos || null;
// Torre: centro (x, z), giro (rot: el largo va por (cos rot, −sin rot)), largo y ancho en metros
const torre = ([x, z, ang, len, wid], extra = {}) => ({ x, z, rot:-ang, len, wid, floors:pisosEn(x, z), ...extra });
// Rectángulo de área mínima que contiene el polígono: centro, giro del largo, largo y ancho (como el importador)
function rectMin(pol) {
  let best = null;
  for (let i = 0; i < pol.length; i++) {
    const a = pol[(i + pol.length - 1) % pol.length], b = pol[i], ang = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(ang), s = Math.sin(ang);
    const us = pol.map(q => q[0] * c + q[1] * s), vs = pol.map(q => -q[0] * s + q[1] * c);
    const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
    if (!best || (u1 - u0) * (v1 - v0) < best.A) {
      const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
      best = { A:(u1 - u0) * (v1 - v0), c:[um * c - vm * s, um * s + vm * c], ang, L:u1 - u0, W:v1 - v0 };
    }
  }
  return best;
}
// Torres dentro de un bloque: cuadrícula de torres de ~24 × 15 m alineada con el bloque (a lo largo o de través);
// quedan las que caben dentro de la huella (de 9 puntos de prueba puede fallar uno: las huellas automáticas
// tienen bordes irregulares). Gana la cuadrícula que pone más torres.
const BT = { L:24, W:15, gapL:4, gapW:7 };
function torresDeBloque(pol) {
  const R = rectMin(pol);
  const fits = (x, z, a) => {
    const U = [Math.cos(a), Math.sin(a)], V = [-Math.sin(a), Math.cos(a)];
    let miss = 0;
    for (const u of [-.5, 0, .5]) for (const v of [-.5, 0, .5]) {
      const du = u * (BT.L - 2), dv = v * (BT.W - 2);
      if (!inPolyC([x + U[0] * du + V[0] * dv, z + U[1] * du + V[1] * dv], pol) && ++miss > 1) return false;
    }
    return true;
  };
  let best = [];
  for (const turn of [0, 1]) {
    const a = R.ang + turn * Math.PI / 2, BL = turn ? R.W : R.L, BW = turn ? R.L : R.W;
    const U = [Math.cos(a), Math.sin(a)], V = [-Math.sin(a), Math.cos(a)], su = BT.L + BT.gapL, sv = BT.W + BT.gapW;
    for (const ou of [0, .2, .4, .6, .8]) for (const ov of [0, .2, .4, .6, .8]) {
      const out = [];
      for (let u = -BL / 2 + BT.L / 2 - ou * su; u <= BL / 2; u += su) for (let v = -BW / 2 + BT.W / 2 - ov * sv; v <= BW / 2; v += sv) {
        const x = R.c[0] + U[0] * u + V[0] * v, z = R.c[1] + U[1] * u + V[1] * v;
        if (fits(x, z, a)) out.push([x, z, a, BT.L, BT.W]);
      }
      if (out.length > best.length) best = out;
    }
  }
  // Bloque raro donde no cabe ninguna torre entera: una sola, del tamaño del bloque
  return best.length ? best : [[R.c[0], R.c[1], R.ang, Math.min(R.L, 40), Math.min(R.W, 18)]];
}
export const TORRES_REALES = [
  ...CIUDAD.edificios.filter(e => e.k === 'torre').map(e => torre(e.r, { real:true })),
  ...BLOQUES.flatMap(e => torresDeBloque(e.p).map(r => torre(r, { real:true, bloque:true }))),
];
// Edificios en obra negra (Filandia en marzo de 2025): estructura de concreto sin terminar y una grúa
export const OBRAS = CIUDAD.edificios.filter(e => e.k === 'obra').map(e => torre(e.r, { floors:7 }));
export const SOLAR = CIUDAD.solar || [];
// Áreas cubiertas de filas de paneles sin huella propia (power=generator en OSM): el 3D las llena de filas
export const PANELES = CIUDAD.paneles || [];
// Filas de paneles mapeadas en OSM: rectángulos como las torres
export const FILAS_PANELES = (CIUDAD.filas_paneles || []).map(r => torre(r));
export const SUBESTACION = CIUDAD.subestacion || [];
// Líneas de alta tensión de OSM: cada punto es una torre metálica
export const LINEAS = CIUDAD.lineas || [];
// Comercios con nombre (Overture): solo los que tienen tienda a la calle
const TIENDA = /restaurant|coffee|food|eatery|bakery|bar$|store|shop|salon|barber|beauty|clinic|pharmacy|gym|service/;
export const COMERCIOS = (CIUDAD.comercios || []).filter(c => TIENDA.test(c.c) && !/conjunto|apartamento|yumbo valle|cali yum/i.test(c.n));

/* ---------- Suelo (ESA WorldCover, celdas de 10 m) ---------- */
// b bosque, m matorral, p potrero, c cultivo, u urbano, t tierra o cantera, a agua, h humedal
export const SUELO = (() => {
  const s = CIUDAD.suelo; if (!s) return null;
  const g = new Uint8Array(s.ancho * s.alto); let k = 0;
  for (const [, l, n] of s.d.matchAll(/([a-z])(\d*)/g)) { const c = l.charCodeAt(0), m = n ? +n : 1; g.fill(c, k, k + m); k += m; }
  const at = (x, z) => {
    const i = Math.floor((x - s.x0) / s.paso), j = Math.floor((z - s.z0) / s.paso);
    return i < 0 || j < 0 || i >= s.ancho || j >= s.alto ? '' : String.fromCharCode(g[j * s.ancho + i]);
  };
  return { ...s, grid:g, at, maxX:s.x0 + s.ancho * s.paso, maxZ:s.z0 + s.alto * s.paso };
})();

const roadIdx = cellIndex();
for (const c of CALLES) for (let i = 0; i < c.m.length - 1; i++) roadIdx.add({ c, a:c.m[i], b:c.m[i + 1] }, c.m[i], c.m[i + 1], c.w / 2 + 30);
const clearOfRoads = (p, pad, privPad) => roadIdx.at(p).every(g => segDist(p, g.a, g.b) > g.c.w / 2 + (g.c.priv ? privPad : pad));

/* ---------- Conjuntos y sus torres ---------- */
const corners = (t, pad = 0) => {
  const ax = Math.cos(t.rot), az = -Math.sin(t.rot), bx = Math.sin(t.rot), bz = Math.cos(t.rot), a = t.len / 2 + pad, b = t.wid / 2 + pad;
  return [[a, b], [a, -b], [-a, -b], [-a, b], [a, 0], [-a, 0], [0, b], [0, -b], [0, 0]].map(([u, v]) => [t.x + ax * u + bx * v, t.z + az * u + bz * v]);
};
const inRect = (p, t, pad) => {
  const dx = p[0] - t.x, dz = p[1] - t.z, c = Math.cos(t.rot), s = Math.sin(t.rot);
  return Math.abs(dx * c - dz * s) < t.len / 2 + pad && Math.abs(dx * s + dz * c) < t.wid / 2 + pad;
};
const overlaps = (a, b, pad) => corners(a).some(p => inRect(p, b, pad)) || corners(b).some(p => inRect(p, a, pad));
const polyBox = (pts) => pts.reduce((b, [x, z]) => [Math.min(b[0], x), Math.min(b[1], z), Math.max(b[2], x), Math.max(b[3], z)], [1e9, 1e9, -1e9, -1e9]);
const buildIdx = cellIndex();
for (const e of EDIFICIOS) { const b = polyBox(e.pts); buildIdx.add(b, [b[0], b[1]], [b[2], b[3]], 0); }
const hitsBuilding = (t, pad) => corners(t, pad).some(([x, z]) => buildIdx.at([x, z]).some(b => x > b[0] && x < b[2] && z > b[1] && z < b[3]));
const nearMedian = (p) => lineDist(p, SEPARADOR.oeste) < 45 && lineDist(p, SEPARADOR.este) < 45;

const TW = 30, TD = 14;                    // torre típica de Ciudad Guabinas: ~30 × 14 m, 12 pisos
const MAX_TORRES = 6, RADIO = 95;
const placed = [...TORRES_REALES];
export const CONJUNTOS = LISTA.map(c => {
  const [x, z] = latLonToM(c.lat, c.lon);
  return { ...c, x, z, torres:[] };
});
for (const c of CONJUNTOS) {
  const p = [c.x, c.z];
  // Sus torres ya salen en las huellas o en el calco de 2025 (el pin de Google a veces cae en la portería o en la
  // sala de ventas, a 100-150 m de las torres; una obra cuenta aunque esté más lejos)
  c.real = TORRES_REALES.some(t => Math.hypot(t.x - c.x, t.z - c.z) < 130) || OBRAS.some(t => Math.hypot(t.x - c.x, t.z - c.z) < 250);
  if (c.real) continue;
  // Ejes de la cuadrícula: los de la calle (no privada) más cercana, para que las torres queden paralelas a ella
  let best = null, bd = 1e9;
  for (const k of CALLES) if (!k.priv) for (let i = 0; i < k.m.length - 1; i++) { const d = segDist(p, k.m[i], k.m[i + 1]); if (d < bd) { bd = d; best = [k.m[i], k.m[i + 1]]; } }
  const ang = best ? Math.atan2(best[1][1] - best[0][1], best[1][0] - best[0][0]) : 0;
  const U = [Math.cos(ang), Math.sin(ang)], V = [-Math.sin(ang), Math.cos(ang)];
  const cands = [];
  for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
    const q = [c.x + U[0] * a * (TW + 9) + V[0] * b * (TD + 16), c.z + U[1] * a * (TW + 9) + V[1] * b * (TD + 16)];
    const d = Math.hypot(q[0] - c.x, q[1] - c.z); if (d < RADIO) cands.push({ q, d });
  }
  cands.sort((m, n) => m.d - n.d);
  for (const { q } of cands) {
    if (c.torres.length >= MAX_TORRES) break;
    const t = { x:q[0], z:q[1], rot:-ang, len:TW, wid:TD, conjunto:c.id };
    // Andén, reja y antejardín hacia la calle; vía interna del conjunto a 3 m
    if (!corners(t).every(pt => clearOfRoads(pt, 7, 3)) || nearMedian(q)) continue;
    if (placed.some(o => overlaps(t, o, 6)) || hitsBuilding(t, 4)) continue;
    c.torres.push(t); placed.push(t);
  }
}
export const TORRES_CONJUNTOS = CONJUNTOS.flatMap(c => c.torres);

// Extensión de la ciudad (para la cámara, el suelo y los cerros)
// Los conjuntos y la feria (en el origen), con 250 m de margen para que se vea el entorno
export const LIMITES = (() => {
  const xs = [0, ...CONJUNTOS.map(c => c.x)], zs = [0, ...CONJUNTOS.map(c => c.z)], M = 250;
  const minX = Math.min(...xs) - M, maxX = Math.max(...xs) + M, minZ = Math.min(...zs) - M, maxZ = Math.max(...zs) + M;
  return { minX, maxX, minZ, maxZ, cx:(minX + maxX) / 2, cz:(minZ + maxZ) / 2, r:Math.hypot(maxX - minX, maxZ - minZ) / 2 };
})();

/* ---------- Ruta a pie por las calles (Dijkstra) ---------- */
// Grafo con los puntos de cada calle pública; los cruces son puntos compartidos (el importador los conserva).
const graph = (() => {
  const id = new Map(), P = [], adj = [];
  const node = ([x, z]) => { const k = Math.round(x * 2) + ',' + Math.round(z * 2); let i = id.get(k); if (i === undefined) { i = P.length; id.set(k, i); P.push([x, z]); adj.push([]); } return i; };
  const segs = [];
  for (const c of CALLES) {
    if (c.priv) continue;
    for (let i = 0; i < c.pts.length - 1; i++) {
      const a = node(c.pts[i]), b = node(c.pts[i + 1]), w = Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]);
      adj[a].push([b, w]); adj[b].push([a, w]); segs.push([a, b]);
    }
  }
  return { P, adj, segs };
})();
// Punto más cercano de la red: el tramo y dónde cae en él
function snap(p) {
  let best = null, bd = 1e9;
  for (const [a, b] of graph.segs) {
    const A = graph.P[a], B = graph.P[b], dx = B[0] - A[0], dz = B[1] - A[1], l2 = dx * dx + dz * dz;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - A[0]) * dx + (p[1] - A[1]) * dz) / l2)) : 0;
    const q = [A[0] + dx * t, A[1] + dz * t], d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d < bd) { bd = d; best = { a, b, q, d }; }
  }
  return best;
}
/** Camino a pie de `from` a `to` ([x, z] en metros): { pts, metros }. Sale y llega por la calle más cercana. */
export function rutaAPie(from, to) {
  const s = snap(from), e = snap(to), n = graph.P.length, S = n, E = n + 1;
  const pos = (i) => i === S ? s.q : i === E ? e.q : graph.P[i];
  const extra = new Map([[S, []], [E, []]]);
  const link = (v, end) => { for (const k of [end.a, end.b]) { const w = Math.hypot(graph.P[k][0] - end.q[0], graph.P[k][1] - end.q[1]); extra.get(v).push([k, w]); } };
  link(S, s); link(E, e);
  const sameSeg = (s.a === e.a && s.b === e.b) || (s.a === e.b && s.b === e.a);
  const edges = (i) => {
    const out = i < n ? graph.adj[i].slice() : extra.get(i).slice();
    if (i === s.a || i === s.b) out.push([S, Math.hypot(graph.P[i][0] - s.q[0], graph.P[i][1] - s.q[1])]);
    if (i === e.a || i === e.b) out.push([E, Math.hypot(graph.P[i][0] - e.q[0], graph.P[i][1] - e.q[1])]);
    if (i === S && sameSeg) out.push([E, Math.hypot(s.q[0] - e.q[0], s.q[1] - e.q[1])]);
    return out;
  };
  const dist = new Map([[S, 0]]), prev = new Map(), heap = [[0, S]];
  const push = (it) => { heap.push(it); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= it[0]) break; heap[i] = heap[p]; i = p; } heap[i] = it; };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; } heap[i] = last; } return top; };
  while (heap.length) {
    const [d, i] = pop();
    if (i === E) break;
    if (d > (dist.get(i) ?? 1e18)) continue;
    for (const [j, w] of edges(i)) { const nd = d + w; if (nd < (dist.get(j) ?? 1e18)) { dist.set(j, nd); prev.set(j, i); push([nd, j]); } }
  }
  if (!dist.has(E)) return null;
  const pts = [to]; for (let i = E; i !== undefined; i = prev.get(i)) pts.push(pos(i)); pts.push(from);
  pts.reverse();
  return { pts, metros:dist.get(E) + s.d + e.d };
}
