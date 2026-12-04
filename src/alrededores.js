// Barrio alrededor de la zona calcada del satélite: la cámara ve más allá del trazado, así que se
// prolongan las calles que llegan al borde y se llena el resto con manzanas como las de Ciudad Guabinas
// (conjuntos cerrados de torres, piscina y parqueadero) en una cuadrícula alineada con la Carrera 20B.
// Es decorativo: no son las calles ni los conjuntos reales de afuera del trazado.

export const GRID = { PU:128, PV:108, HW:5 };      // manzana a lo largo de la 20B, ancho, media calzada (m)

export function alrededores({ roads, area, margin, angle }) {
  const out = { minX:area.minX - margin, maxX:area.maxX + margin, minZ:area.minZ - margin, maxZ:area.maxZ + margin };
  const inArea = (p, pad = 0) => p[0] > area.minX - pad && p[0] < area.maxX + pad && p[1] > area.minZ - pad && p[1] < area.maxZ + pad;
  const inOut = (p, pad = 0) => p[0] > out.minX - pad && p[0] < out.maxX + pad && p[1] > out.minZ - pad && p[1] < out.maxZ + pad;
  const atEdge = ([x, y]) => x <= 2 || x >= 1234 || y <= 2 || y >= 910;   // en píxeles del trazado (1236 × 912)

  // 1. Calles que llegan al borde del trazado: siguen derecho hasta salir del barrio
  const ext = [];
  for (const o of roads) for (const end of [0, 1]) {
    const raw = o.r.pts[end ? o.r.pts.length - 1 : 0];
    if (!atEdge(raw)) continue;
    const m = o.r.m, a = end ? m[m.length - 1] : m[0], b = end ? m[m.length - 4] : m[3];
    const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, d = [(a[0] - b[0]) / l, (a[1] - b[1]) / l];
    const pts = [];
    for (let s = -3; s < 2000; s += 8) { const p = [a[0] + d[0] * s, a[1] + d[1] * s]; if (s > 0 && !inOut(p)) break; pts.push(p); }
    if (pts.length >= 3) ext.push({ m:pts, hw:o.hw, main:o.main, a, d });
  }
  // ¿Hay una calle prolongada casi paralela y cerca? (para no duplicar calles de la cuadrícula)
  const besideExt = (p, dir, dist) => ext.some(e => Math.abs(e.d[0] * dir[0] + e.d[1] * dir[1]) > .8
    && Math.abs((p[0] - e.a[0]) * e.d[1] - (p[1] - e.a[1]) * e.d[0]) < dist && (p[0] - e.a[0]) * e.d[0] + (p[1] - e.a[1]) * e.d[1] > -10);
  const nearExt = (p, pad) => ext.some(e => { const t = (p[0] - e.a[0]) * e.d[0] + (p[1] - e.a[1]) * e.d[1]; return t > -10 && Math.abs((p[0] - e.a[0]) * e.d[1] - (p[1] - e.a[1]) * e.d[0]) < e.hw + pad; });

  // 2. Cuadrícula alineada con la 20B (u a lo largo, v de través)
  const U = [Math.cos(angle), Math.sin(angle)], V = [-Math.sin(angle), Math.cos(angle)];
  const W = (u, v) => [U[0] * u + V[0] * v, U[1] * u + V[1] * v];
  const corners = [[out.minX, out.minZ], [out.maxX, out.minZ], [out.minX, out.maxZ], [out.maxX, out.maxZ]];
  const us = corners.map(p => p[0] * U[0] + p[1] * U[1]), vs = corners.map(p => p[0] * V[0] + p[1] * V[1]);
  const { PU, PV, HW } = GRID;
  const i0 = Math.floor(Math.min(...us) / PU), i1 = Math.ceil(Math.max(...us) / PU);
  const j0 = Math.floor(Math.min(...vs) / PV), j1 = Math.ceil(Math.max(...vs) / PV);

  const grid = [];
  const line = (from, to, at, along) => {                  // tramos de una línea de la cuadrícula fuera del trazado
    let run = [];
    const flush = () => { if (run.length >= 4) grid.push({ m:run, hw:HW, main:false }); run = []; };
    for (let s = from; s <= to; s += 10) {
      const p = along ? W(s, at) : W(at, s), dir = along ? U : V;
      if (inOut(p) && !inArea(p, 10) && !besideExt(p, dir, 26)) run.push(p); else flush();
    }
    flush();
  };
  for (let j = j0; j <= j1; j++) line(i0 * PU, i1 * PU, j * PV, true);
  for (let i = i0; i <= i1; i++) line(j0 * PV, j1 * PV, i * PU, false);

  // 3. Manzanas: fuera del trazado (con calles) o del todo dentro (sin calles nuevas, para llenar huecos)
  const cells = [];
  for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
    const cu = (i + .5) * PU, cv = (j + .5) * PV, c = W(cu, cv);
    const probe = [[0, 0], [-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5], [0, -.5], [0, .5], [-.5, 0], [.5, 0]].map(([a, b]) => W(cu + a * PU, cv + b * PV));
    if (!probe.every(p => inOut(p, PU * .6))) continue;          // las del borde también: tapan el campo vacío del horizonte
    // inner: manzana dentro del trazado (solo se llenan los huecos donde no hay nada calcado)
    const inner = probe.some(p => inArea(p, 6));
    if (inner && !probe.every(p => inArea(p, -4))) continue;
    cells.push({ c, rot:-angle, A:PU / 2 - HW, B:PV / 2 - HW, dist:Math.hypot(...c), inner });
  }
  return { ext, grid, cells, out, inArea, nearExt };
}
