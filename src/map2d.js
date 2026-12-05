import { edificiosDelMapa, torreEnRecinto } from './recinto.js';
// Plano 2D en SVG, sin librerías. Se muestra de inmediato y es el respaldo si el 3D no carga.
import { FILAS_PANELES, INDUSTRIA, CONJUNTOS, OBRAS, SOLAR, SUBESTACION, SUELO } from './ciudad.js';
import { SHOPS } from './datos.js';
import { E3, FERIA_END, FERIA_MID, FERIA_START, PASEO_LEN, PATH_W, ROW_GAP, STAGE, STAGE_D, STAGE_W, TENTS, TENT_D, TENT_W, W3, bestMin, centerRaw, clamp, crSample, ease, feriaPts, firstRowAt, frame, inPoly, inTower, lineDist, lineLen, makeCurve, medianM, parkM, paseoCurve, paseoPts, reduceMotion, roadM, roomAt, rowLen, rows, segDist, smooth, stageF, startU, tentCount, towerRects, uAt, vadd, withY } from './geo.js';

/* =====================================================================
   11. PLANO 2D (liviano, sin librerías). Se ve siempre de primero y es el respaldo si el 3D no carga.
   ===================================================================== */
export function create2D(ctx) {
  const { host } = ctx;
  let vw = 0, vh = 0;
  const syncSize = () => { const z = ctx.size(); vw = z.vw; vh = z.vh; };
  syncSize();
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent?.appendChild(e); return e; };
  const pts = (arr) => arr.map(([x, z]) => `${x.toFixed(2)},${z.toFixed(2)}`).join(' ');
  const mat = (beta, p) => `matrix(${Math.cos(beta)} ${-Math.sin(beta)} ${Math.sin(beta)} ${Math.cos(beta)} ${p.x} ${p.z})`;   // eje local z hacia (sin β, cos β)
  const svgEl = el('svg', { class:'plano', 'aria-label':'Plano de la feria' });
  const g = el('g', {}, svgEl);
  // Suelo real (ESA WorldCover): monte y tierra como manchas suaves. El color sale del tema (CSS), por eso cada
  // cobertura es una máscara en blanco y negro sobre un rectángulo con su color.
  if (SUELO) {
    const defs = el('defs', {}, svgEl), W = SUELO.ancho * SUELO.paso, H = SUELO.alto * SUELO.paso;
    for (const [letra, cls] of [['b', 'p-forest'], ['t', 'p-bare']]) {
      const cv = document.createElement('canvas'); cv.width = SUELO.ancho; cv.height = SUELO.alto;
      const c2 = cv.getContext('2d'), img = c2.createImageData(SUELO.ancho, SUELO.alto), code = letra.charCodeAt(0);
      for (let i = 0; i < SUELO.grid.length; i++) { const on = SUELO.grid[i] === code ? 255 : 0; img.data.set([on, on, on, 255], i * 4); }
      c2.putImageData(img, 0, 0);
      const mask = el('mask', { id:'m-' + cls, maskUnits:'userSpaceOnUse', x:SUELO.x0, y:SUELO.z0, width:W, height:H }, defs);
      el('image', { href:cv.toDataURL(), x:SUELO.x0, y:SUELO.z0, width:W, height:H, preserveAspectRatio:'none' }, mask);
      el('rect', { x:SUELO.x0, y:SUELO.z0, width:W, height:H, class:cls, mask:`url(#m-${cls})` }, g);
    }
  }
  for (const p of SOLAR) el('polygon', { points:pts(p), class:'p-solar' }, g);
  for (const p of SUBESTACION) el('polygon', { points:pts(p), class:'p-substation' }, g);
  for (const p of INDUSTRIA) el('polygon', { points:pts(p), class:'p-industry' }, g);
  for (const p of parkM) el('polygon', { points:pts(p), class:'p-park' }, g);
  el('polygon', { points:pts(medianM), class:'p-median' }, g);
  // Calles: las vías internas de los conjuntos (privadas) más delgadas y sin borde
  for (const r of roadM) if (!r.priv) el('polyline', { points:pts(r.pts), class:'p-curb', 'stroke-width':r.w + 4 }, g);
  for (const r of roadM) el('polyline', { points:pts(r.pts), class:r.priv ? 'p-road p-priv' : 'p-road', 'stroke-width':r.w }, g);
  for (const e of edificiosDelMapa) el('polygon', { points:pts(e.pts), class:e.kind === 'bodega' ? 'p-shed' : e.kind === 'panel' ? 'p-panel' : 'p-house' }, g);
  for (const t of FILAS_PANELES) el('rect', { x:-t.len / 2, y:-t.wid / 2, width:t.len, height:t.wid, class:'p-panel', transform:`translate(${t.x} ${t.z}) rotate(${-t.rot * 180 / Math.PI})` }, g);
  for (const t of OBRAS) el('rect', { x:-t.len / 2, y:-t.wid / 2, width:t.len, height:t.wid, class:'p-works', transform:`translate(${t.x} ${t.z}) rotate(${-t.rot * 180 / Math.PI})` }, g);
  for (const t of towerRects.filter(t => !torreEnRecinto(t))) el('rect', { x:-t.len / 2, y:-t.wid / 2, width:t.len, height:t.wid, rx:1, class:'p-block', transform:`translate(${t.x} ${t.z}) rotate(${-t.rot * 180 / Math.PI})` }, g);
  const routeEl = el('polyline', { class:'p-route', visibility:'hidden' }, g);
  el('polyline', { points:pts(paseoPts), class:'p-paseo', 'stroke-width':PATH_W }, g);
  { // tarima
    const st = el('g', { transform:mat(Math.atan2(STAGE.t.x, STAGE.t.z), STAGE.pos) }, g);
    el('rect', { x:-STAGE_W / 2, y:-STAGE_D / 2, width:STAGE_W, height:STAGE_D, rx:.6, class:'p-stage' }, st);
    el('rect', { x:-STAGE_W / 2 + 1.5, y:-STAGE_D / 2 + .2, width:STAGE_W - 3, height:.6, class:'p-screen' }, st);
  }
  for (const t of TENTS) {
    if (t.enTarima) continue;                       // la carpa principal es la tarima
    const beta = Math.atan2(t.front.x, t.front.z), tg = el('g', { transform:mat(beta, t.c) }, g);
    el('rect', { x:-t.w / 2, y:-TENT_D / 2, width:t.w, height:TENT_D, rx:.35, class:'p-tent' }, tg);
    const n = t.puestos.length;                    // 1 a 4 puestos repartidos en la carpa
    for (let j = 1; j < n; j++) { const x = -t.w / 2 + t.w * j / n; el('line', { x1:x, y1:-TENT_D / 2, x2:x, y2:TENT_D / 2, class:'p-tentline' }, tg); }
    const xAxis = { x:Math.cos(beta), z:-Math.sin(beta) };
    for (const s of t.shops) {
      const x = (s.pos.x - t.c.x) * xAxis.x + (s.pos.z - t.c.z) * xAxis.z, w = s.slot.w - .5;
      s.svg = el('rect', { x:x - w / 2, y:TENT_D / 2 - 1.15, width:w, height:.9, rx:.2, fill:s.color, class:'p-counter' }, tg);
    }
  }
  const ring = el('circle', { r:1.9, class:'p-ring', visibility:'hidden' }, g);

  // Vista: el camino queda vertical, con la tarima arriba
  const th = Math.PI / 2 - Math.atan2(FERIA_MID.t.z, FERIA_MID.t.x), cs = Math.cos(th), sn = Math.sin(th);
  const view = { cx:0, cz:0, s:4 };
  const MIN_S = .2;                               // píxeles por metro al alejar del todo: cabe toda Ciudad Guabinas
  let anim = null, running = false;
  const toScreen = (p, v = view) => { const dx = p.x - v.cx, dz = p.z - v.cz; return { x:vw / 2 + v.s * (dx * cs - dz * sn), y:vh / 2 + v.s * (dx * sn + dz * cs) }; };
  const fromScreenDelta = (ddx, ddy, s) => ({ x:(ddx * cs + ddy * sn) / s, z:(-ddx * sn + ddy * cs) / s });
  function centerFor(p, s, bottomPx) {          // centro que deja el punto p en medio del espacio libre
    const fa = ctx.freeArea(bottomPx), off = vh / 2 - (fa.top + (vh - fa.bottom)) / 2, d = fromScreenDelta(-(fa.left || 0) / 2, off, s);
    return { cx:p.x + d.x, cz:p.z + d.z };
  }
  function flyTo(to, ms = 600) {
    const target = { cx:to.cx ?? view.cx, cz:to.cz ?? view.cz, s:clamp(to.s ?? view.s, MIN_S, 40) };
    if (reduceMotion || ms === 0) { Object.assign(view, target); return; }
    anim = { from:{ ...view }, to:target, t0:performance.now(), ms };
  }
  function fitAll(instant) {
    const fa = ctx.freeArea(), avail = Math.max(120, vh - fa.top - fa.bottom - 40);
    const s = clamp(Math.min((vw - 40) / 34, avail / (lineLen + 10)), MIN_S, 40);
    const mid = frame(uAt(lineLen / 2)).p;
    flyTo({ ...centerFor(mid, s), s }, instant ? 0 : 600);
  }
  function apply() {
    g.setAttribute('transform', `translate(${vw / 2} ${vh / 2}) scale(${view.s}) rotate(${th * 180 / Math.PI}) translate(${-view.cx} ${-view.cz})`);
  }
  function loop(now) {
    if (!running) return;
    requestAnimationFrame(loop);
    syncSize();
    if (anim) {
      const k = Math.min(1, (now - anim.t0) / anim.ms), e = ease(k);
      for (const key of ['cx', 'cz', 's']) view[key] = anim.from[key] + (anim.to[key] - anim.from[key]) * e;
      if (k >= 1) anim = null;
    }
    apply();
    ctx.layoutPins(p => { const q = toScreen(p); return { x:q.x, y:q.y, ok:q.x > -60 && q.x < vw + 60 && q.y > -60 && q.y < vh + 60, depth:-q.y / vh }; },
      { near:view.s > 7, compact:view.s < 2.6 });
  }
  // Gestos: un dedo mueve, dos dedos acercan; rueda del mouse en escritorio
  const ptrs = new Map(); let gest = null, tap = null;
  svgEl.addEventListener('pointerdown', e => {
    svgEl.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x:e.clientX, y:e.clientY }); anim = null;
    ctx.onMapTouch();
    tap = ptrs.size === 1 ? { x:e.clientX, y:e.clientY, t:performance.now() } : null;
    gest = null;
  });
  svgEl.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    const prev = ptrs.get(e.pointerId), cur = { x:e.clientX, y:e.clientY };
    if (ptrs.size === 1) {
      const d = fromScreenDelta(cur.x - prev.x, cur.y - prev.y, view.s); view.cx -= d.x; view.cz -= d.z;
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.entries()].map(([id, p]) => id === e.pointerId ? cur : p);
      const dist = Math.hypot(a.x - b.x, a.y - b.y), mid = { x:(a.x + b.x) / 2, y:(a.y + b.y) / 2 };
      if (gest) zoomAt(dist / gest.dist, mid);
      gest = { dist };
    }
    ptrs.set(e.pointerId, cur);
  });
  const up = e => {
    if (tap && ptrs.size === 1 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8 && performance.now() - tap.t < 350) ctx.exitFocus();
    ptrs.delete(e.pointerId); tap = null; gest = null;
  };
  svgEl.addEventListener('pointerup', up); svgEl.addEventListener('pointercancel', up);
  svgEl.addEventListener('wheel', e => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * .0015), { x:e.clientX, y:e.clientY }); }, { passive:false });
  function zoomAt(f, at) {                       // acerca manteniendo fijo el punto bajo los dedos
    const rect = svgEl.getBoundingClientRect(), sx = at.x - rect.left - vw / 2, sy = at.y - rect.top - vh / 2;
    const ns = clamp(view.s * f, MIN_S, 40), before = fromScreenDelta(sx, sy, view.s), after = fromScreenDelta(sx, sy, ns);
    view.cx += before.x - after.x; view.cz += before.z - after.z; view.s = ns;
  }
  host.appendChild(svgEl);
  return {
    kind:'2d',
    show() { svgEl.style.display = ''; if (!running) { running = true; requestAnimationFrame(loop); } },
    hide() { svgEl.style.display = 'none'; running = false; },
    resize() { syncSize(); apply(); },
    home(instant) { fitAll(instant); },
    refit() { fitAll(false); },
    mark(id) {
      const s = SHOPS.find(x => x.id === id);
      if (!s) { ring.setAttribute('visibility', 'hidden'); return; }
      ring.setAttribute('cx', s.pos.x); ring.setAttribute('cy', s.pos.z); ring.setAttribute('visibility', 'visible');
    },
    route(p) {
      if (!p) { routeEl.setAttribute('visibility', 'hidden'); return; }
      routeEl.setAttribute('points', pts(p)); routeEl.setAttribute('visibility', 'visible');
    },
    frameBetween(a, b, bottomPx = null) {
      const fa = ctx.freeArea(bottomPx), avail = Math.max(120, vh - fa.top - fa.bottom - 60);
      const span = Math.hypot(a.x - b.x, a.z - b.z) + 60, sc = clamp(Math.min((vw - (fa.left || 0) - 60) / span, avail / span), MIN_S, 12);
      flyTo({ ...centerFor({ x:(a.x + b.x) / 2, z:(a.z + b.z) / 2 }, sc, bottomPx), s:sc }, 700);
    },
    focus(s, { bottomPx = null, instant = false } = {}) { const sc = Math.max(view.s, 12); flyTo({ ...centerFor(s.pos, sc, bottomPx), s:sc }, instant ? 0 : 550); },
    focusPoint(p, kind) { const sc = Math.max(view.s, kind === 'stage' ? 9 : 12); flyTo({ ...centerFor(p, sc), s:sc }); },
    zoom(f) { const fa = ctx.freeArea(); zoomAt(1 / f, { x:host.getBoundingClientRect().left + vw / 2, y:host.getBoundingClientRect().top + (fa.top + vh - fa.bottom) / 2 }); },
    compass() {}, setView() {},
  };
}

