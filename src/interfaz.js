// Interfaz de la app: marcadores, buscador, categorías, carrusel, tarjeta pequeña,
// página de detalle, calificaciones y arranque de los mapas (plano 2D primero, 3D después).
import { FERIA, CATS } from './config.js';
import { SHOPS } from './datos.js';
import { logoImg, coverImg, soloLogo } from './imagenes.js';
import { contar, leerCalificaciones, enviarVoto } from './servidor.js';
import { create2D } from './map2d.js';
import { CONJUNTOS, rutaAPie } from './ciudad.js';
import { mToLatLon } from './data/zona.js';
import { E3, FERIA_END, FERIA_MID, FERIA_START, PASEO_LEN, PATH_W, ROW_GAP, STAGE, STAGE_D, STAGE_W, TENTS, TENT_D, TENT_W, W3, bestMin, centerRaw, clamp, crSample, ease, feriaPts, firstRowAt, frame, inPoly, inTower, lineDist, lineLen, makeCurve, medianM, parkM, paseoCurve, paseoPts, reduceMotion, roadM, roomAt, rowLen, rows, segDist, smooth, stageF, startU, tentCount, towerRects, uAt, vadd, withY } from './geo.js';

/* =====================================================================
   7. MARCADORES (comunes al mapa 3D y al plano 2D)
   Cerca: uno por emprendimiento. Lejos: uno por carpa con sus dos logos.
   Los que se tapan entre sí o quedan debajo de los controles se ocultan.
   ===================================================================== */
const host = document.getElementById('scene'), overlay = document.getElementById('overlay');
let vw = host.clientWidth || innerWidth, vh = host.clientHeight || innerHeight;
let MAP = null;                                     // el mapa activo: plano 2D o 3D
const pins = [];
function makePin(cls, label, onClick) {
  const b = document.createElement('button'); b.className = 'pin ' + cls; b.setAttribute('aria-label', label);
  b.addEventListener('click', e => { e.stopPropagation(); onClick(); });
  overlay.appendChild(b); return b;
}
const stagePin = makePin('stage', 'Tarima central', () => { exitFocus(); MAP?.focusPoint(STAGE.pos, 'stage'); });
stagePin.innerHTML = `<span class="head"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zm-7 8h2a5 5 0 0 0 10 0h2a7 7 0 0 1-6 6.9V21h-2v-3.1A7 7 0 0 1 5 11z"/></svg>Tarima central</span><span class="tail"></span>`;
pins.push({ el:stagePin, v:STAGE.top, kind:'stage' });
for (const t of TENTS) {
  t.el = makePin('tent', t.label, () => MAP?.focusPoint(t.c, 'tent'));
  pins.push({ el:t.el, v:t.top, kind:'tent', tent:t });
}
for (const s of SHOPS) { s.el = makePin(s.destacado ? 'destacado' : '', s.name, () => select(s.id)); pins.push({ el:s.el, v:s.top, kind:'shop', shop:s }); }
const IC_CONJ = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 21V5.5L11 3v18zm9 0V9l7 2v10zM6.5 8h2v2h-2zm0 4h2v2h-2zm0 4h2v2h-2zm9-2h2v2h-2zm0 3h2v2h-2z"/></svg>';
for (const c of CONJUNTOS) {
  c.el = makePin('conj', `Conjunto ${c.nombre}`, () => selectConj(c.id));
  c.el.innerHTML = `<span class="head">${IC_CONJ}<span class="name"></span></span><span class="tail"></span>`;
  c.el.querySelector('.name').textContent = c.nombre;
  pins.push({ el:c.el, v:{ x:c.x, y:4, z:c.z }, kind:'conj', conj:c });
}
function paintPins() {
  for (const t of TENTS) t.el.innerHTML = `<span class="head">${t.shops.map(s => `<span class="lg">${logoImg(s)}</span>`).join('')}<span class="name">${t.num}</span></span><span class="tail"></span>`;
  for (const s of SHOPS) s.el.innerHTML = `<span class="head"><span class="lg">${logoImg(s)}</span><span class="name">${esc(s.name)}</span></span><span class="tail"></span>`;
  for (const p of pins) p.size = null;
}
// project(v) -> { x, y, ok, depth } en píxeles de pantalla
function layoutPins(project, { near, compact, az = null }) {
  const focus = app.classList.contains('focus'), shopFocus = focus && !conjId;
  const topBar = focus && !isDesktop() ? 4 : document.querySelector('.top').getBoundingClientRect().bottom - 4;
  const ui = focus || app.classList.contains('sheet-high') ? [] : [...document.querySelectorAll('.views,.fab-col,.mstatus')].map(e => e.getBoundingClientRect()).filter(r => r.width > 0);
  const bottomLimit = focus ? activeCard().getBoundingClientRect().top - 4 : vh - (isDesktop() ? 0 : sheetVisible());
  const visible = [];
  for (const p of pins) {
    let want;
    if (p.kind === 'stage') want = true;
    else if (p.kind === 'tent') want = !near && p.tent.shops.some(s => !s.hidden);
    else if (p.kind === 'conj') want = p.conj.id === conjId || (!near && !shopFocus);
    else want = !p.shop.hidden && (near || p.shop.destacado || p.shop.id === selectedId || p.shop.id === previewId);   // los destacados se ven siempre
    if (!want) { p.el.classList.add('off'); continue; }
    const q = project(p.v);
    if (!q.ok) { p.el.classList.add('off'); continue; }
    if (p.kind === 'tent') p.el.classList.toggle('compact', compact);
    if (!p.size || p.sizeKey !== p.el.className) { p.size = [p.el.offsetWidth, p.el.offsetHeight]; p.sizeKey = p.el.className; }
    const prio = (p.kind === 'shop' && (p.shop.id === selectedId || p.shop.id === previewId)) || (p.kind === 'conj' && p.conj.id === conjId) ? -2
      : p.kind === 'stage' ? -1 : p.kind === 'shop' && p.shop.destacado ? -1.5 : p.kind === 'conj' ? q.depth + 1 : q.depth;
    visible.push({ p, x:q.x, y:q.y, prio, w:p.size[0], h:p.size[1] });
  }
  visible.sort((a, b) => a.prio - b.prio);
  const placed = [];
  for (const v of visible) {
    const r = { l:v.x - v.w / 2, r:v.x + v.w / 2, t:v.y - v.h, b:v.y };
    const blocked = r.t < topBar || r.b > bottomLimit || r.l < 2 || r.r > vw - 2 || ui.some(q => r.l < q.right && r.r > q.left && r.t < q.bottom && r.b > q.top) || placed.some(q => r.l < q.r - 4 && r.r > q.l + 4 && r.t < q.b - 4 && r.b > q.t + 4);
    if (blocked && v.prio > -2) { v.p.el.classList.add('off'); continue; }
    placed.push(r);
    v.p.el.classList.remove('off');
    v.p.el.style.transform = `translate(${r.l.toFixed(1)}px,${r.t.toFixed(1)}px)`;
    v.p.el.style.zIndex = String(1000 - placed.length);
  }
  if (az !== null) compassSvg.style.transform = `rotate(${(az * 180 / Math.PI).toFixed(1)}deg)`;
}
// Espacio libre del mapa (entre la barra superior y la tarjeta o la lista de abajo)
function freeArea(bottomPx = null) {
  const focus = app.classList.contains('focus');
  const bottom = bottomPx ?? (isDesktop() ? 0 : focus ? activeCard().offsetHeight + 24 : sheetVisible());
  // En pantalla ancha el buscador sigue a la vista en el enfoque; en el celular se esconde
  const top = focus && !isDesktop() ? 0 : document.querySelector('.top').getBoundingClientRect().bottom;
  const left = isDesktop() ? sheet.getBoundingClientRect().right : 0;    // en pantalla ancha la hoja va a la izquierda
  return { top, bottom, left };
}


/* =====================================================================
   8. CALIFICACIONES compartidas entre visitantes (api/calificaciones.js)
   Cada celular tiene un voto por emprendimiento y puede cambiarlo. Si la API no responde,
   el voto queda guardado en el celular y se envía cuando vuelva la señal.
   ===================================================================== */
const leer = (k) => { try { const v = JSON.parse(localStorage.getItem(k) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
let myVotes = leer('feria-votos');            // mi último voto por emprendimiento
let sentVotes = leer('feria-votos-enviados'); // lo que el servidor ya tiene de este celular
let shared = null;                            // { id: { s, n } } de todos; null = sin servidor
function tally(id) {
  const mine = myVotes[id] || 0;
  if (!shared) return mine ? { n:1, avg:mine } : { n:0, avg:0 };
  const base = shared[id] || { s:0, n:0 }, sent = sentVotes[id] || 0;
  // El total del servidor ya incluye lo enviado; se cambia por el voto actual por si aún no llega.
  let n = base.n - (sent ? 1 : 0) + (mine ? 1 : 0), s = base.s - sent + mine;
  if (n < (mine ? 1 : 0) || s < 0) { n = mine ? 1 : 0; s = mine; }
  return { n, avg:n ? s / n : 0 };
}
async function syncVote(id) {
  const n = myVotes[id];
  if (!shared || !n || sentVotes[id] === n) return;
  try {
    const r = await enviarVoto(id, n);
    shared = { ...shared, [id]: { s:r.s, n:r.n } };
    sentVotes = { ...sentVotes, [id]: n }; guardar('feria-votos-enviados', sentVotes);
    refreshRatings();
  } catch (e) {
    if (e.status === 429) toast('Muchos votos seguidos. Lo intentamos en un momento.');
    if (e.status === 400) { sentVotes = { ...sentVotes, [id]: n }; guardar('feria-votos-enviados', sentVotes); }
  }
}
const syncAllVotes = () => Object.keys(myVotes).forEach(syncVote);
function vote(id, n) {
  myVotes = { ...myVotes, [id]: n }; guardar('feria-votos', myVotes);
  toast('Gracias por calificar.');
  refreshRatings();
  syncVote(id);
}
async function loadShared() {
  try { shared = await leerCalificaciones(); refreshRatings(); syncAllVotes(); } catch { /* sigue con los votos locales */ }
}
loadShared();
setInterval(() => { if (document.visibilityState === 'visible') loadShared(); }, 60000);
addEventListener('online', loadShared);
const starRow = (avg) => { const f = Math.round(avg); return `<span class="st">${'★'.repeat(f)}<i>${'★'.repeat(5 - f)}</i></span>`; };
const starsHTML = (id) => { const t = tally(id); return t.n ? `<span class="stars">${starRow(t.avg)}<b>${t.avg.toFixed(1)}</b>(${t.n})</span>` : ''; };
function refreshRatings() {
  document.querySelectorAll('[data-stars]').forEach(el => el.innerHTML = starsHTML(el.dataset.stars));
  if (selectedId) paintRate(SHOPS.find(s => s.id === selectedId));
}

/* =====================================================================
   9. INTERFAZ
   ===================================================================== */
const $ = (id) => document.getElementById(id);
const sheet = $('sheet'), compassSvg = $('compass').querySelector('svg'), app = $('app');
const isDesktop = () => matchMedia('(min-width:760px)').matches;
let activeCat = 'todo', selectedId = null;
const svg = (inner) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${inner}</svg>`;
const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
const place = (s) => `Puesto ${s.num} · ${s.tent.label}`;

function card(s) {
  const b = document.createElement('button'); b.className = 'card'; b.dataset.id = s.id;
  b.innerHTML = `<span class="lgc">${logoImg(s)}</span><div><b>${esc(s.name)}</b>${s.tagline ? `<span class="tag">${esc(s.tagline)}</span>` : ''}<span class="meta"><span>${place(s)}<span class="cat"> · ${CATS[s.cat].label}</span></span><span data-stars="${s.id}">${starsHTML(s.id)}</span></span></div>`;
  b.addEventListener('click', () => { if (!dragMoved) select(s.id); });
  return b;
}
const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const matches = (s, q) => !q || norm([s.name, CATS[s.cat].label, s.catForm, s.tagline, s.desc, 'puesto ' + s.num, s.tent.label].join(' ')).includes(norm(q));
const visibleShops = () => { const q = $('q').value.trim(); return SHOPS.filter(s => (activeCat === 'todo' || s.cat === activeCat) && matches(s, q)); };
function renderBrowse() {
  const vis = visibleShops();
  if (previewId && !vis.some(x => x.id === previewId)) { previewId = null; markSel(null); }
  for (const s of SHOPS) s.hidden = !vis.includes(s);
  $('count').textContent = activeCat === 'todo' && !$('q').value.trim()
    ? `${SHOPS.length} emprendimientos · ${TENTS.length} carpas · Tarima central`
    : `${vis.length} de ${SHOPS.length} emprendimientos`;
  const car = $('carousel'), list = $('list'); car.replaceChildren(); list.replaceChildren();
  const fc = document.createDocumentFragment(), fl = document.createDocumentFragment();
  vis.forEach(s => { fc.appendChild(card(s)); fl.appendChild(card(s)); });
  car.appendChild(fc); list.appendChild(fl);
  if (!vis.length) { const p = document.createElement('p'); p.className = 'note'; p.textContent = 'Ningún emprendimiento coincide. Prueba con otra palabra o elige "Todos".'; car.appendChild(p); list.appendChild(p.cloneNode(true)); }
  if (sheetState === 'peek') applySheet();
}
function renderChips() {
  const chips = $('chips'); chips.replaceChildren();
  const counts = {}; SHOPS.forEach(s => counts[s.cat] = (counts[s.cat] || 0) + 1);
  for (const [k, label, color] of [['todo', 'Todos', null], ...Object.entries(CATS).map(([k, v]) => [k, v.label, `var(--cat-${k})`])]) {
    const b = document.createElement('button'); b.className = 'chip'; b.setAttribute('aria-pressed', String(k === activeCat));
    b.innerHTML = (color ? `<span class="dot" style="background:${color}"></span>` : '') + label + (k !== 'todo' ? ` <span class="n">${counts[k] || 0}</span>` : '');
    b.addEventListener('click', () => {
      activeCat = k; renderChips(); renderBrowse();
      if (!selectedId) MAP?.refit();
    });
    chips.appendChild(b);
  }
}

/* ---- Vitrina ---- */
const IC = {
  route:'<path d="M12 2 4 21l8-4 8 4z"/>',
  wa:'<path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3zm4.6 12.6c-.2.6-1.2 1.1-1.7 1.2-.4 0-.9.1-3-.8-2.5-1-4.1-3.6-4.2-3.8-.1-.2-1-1.3-1-2.5s.6-1.8.9-2c.2-.2.5-.3.6-.3h.5c.1 0 .4 0 .6.4l.8 1.9c.1.2.1.4 0 .5l-.4.6-.3.4c-.1.1-.2.3 0 .5.1.2.6 1 1.3 1.6.9.8 1.6 1 1.9 1.1.2.1.4.1.5-.1l.7-.9c.2-.2.3-.2.6-.1l1.8.9c.2.1.4.2.4.3.1.1.1.6-.1 1.2z"/>',
  ig:'<path d="M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zm0 2a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V7a3 3 0 0 0-3-3zm5 3.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM17.3 5.5a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4z"/>',
  fb:'<path d="M14 8V6.5c0-.7.2-1.2 1.2-1.2H17V2h-2.8C11.4 2 10.5 3.7 10.5 6.3V8H8v3.3h2.5V22H14V11.3h2.7L17 8z"/>',
  tt:'<path d="M16.6 2c.3 2.3 1.8 3.8 4 4v3.2c-1.5 0-2.8-.4-4-1.2v6.4A6.4 6.4 0 1 1 10.2 8v3.3a3.2 3.2 0 1 0 3.2 3.1V2z"/>',
  star:'<path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z"/>',
  close:'<path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
};
const SOC = {
  instagram:{ label:'Instagram', ic:IC.ig, bg:'#d6336c', url:h => `https://www.instagram.com/${encodeURIComponent(h)}/`, show:h => '@' + h },
  facebook: { label:'Facebook',  ic:IC.fb, bg:'#1877f2', url:h => `https://www.facebook.com/search/top?q=${encodeURIComponent(h)}`, show:h => h },
  tiktok:   { label:'TikTok',    ic:IC.tt, bg:'#111111', url:h => `https://www.tiktok.com/@${encodeURIComponent(h)}`, show:h => '@' + h },
  web:      { label:'Sitio web', ic:'<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-3a15 15 0 0 0-1.3-3.9A8 8 0 0 1 18.9 8zM12 4a13 13 0 0 1 1.9 4h-3.8A13 13 0 0 1 12 4zM4.3 14a8 8 0 0 1 0-4h3.4a16 16 0 0 0 0 4zm.8 2h3a15 15 0 0 0 1.3 3.9A8 8 0 0 1 5.1 16zm3-8h-3a8 8 0 0 1 4.3-3.9A15 15 0 0 0 8.1 8zM12 20a13 13 0 0 1-1.9-4h3.8A13 13 0 0 1 12 20zm2.3-6H9.7a14 14 0 0 1 0-4h4.6a14 14 0 0 1 0 4zm.3 5.9a15 15 0 0 0 1.3-3.9h3a8 8 0 0 1-4.3 3.9zm1.7-5.9a16 16 0 0 0 0-4h3.4a8 8 0 0 1 0 4z"/>', bg:'#475569', url:h => h, show:h => h.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') },
};
SOC.facebook.url = h => /^https?:/.test(h) ? h : `https://www.facebook.com/search/top?q=${encodeURIComponent(h)}`;
SOC.facebook.show = h => /^https?:/.test(h) ? 'Facebook' : h;
const mainSocial = (s) => ['instagram', 'tiktok', 'facebook', 'web'].find(k => s.social[k]);
function renderDetail(s, keepScroll = false) {
  const [lat, lon] = s.latlon;
  const maps = `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lon.toFixed(6)}&travelmode=walking`;
  const wa = `https://wa.me/${s.phone.replace(/\D/g, '')}?text=${encodeURIComponent(FERIA.mensajeWhatsApp(s.name))}`;
  const body = $('pageBody'), y = body.scrollTop;
  $('pageTitle').textContent = s.name;
  $('detail').innerHTML = `
    <div class="cover${soloLogo(s) ? ' solo-logo' : ''}${s.fotos.length || s.logo ? ' zoomable' : ''}"${s.fotos.length || s.logo ? ' data-visor="0"' : ''}>${coverImg(s)}
      <span class="big-logo${s.logo ? ' zoomable' : ''}"${s.logo ? ' data-visor="logo"' : ''}>${logoImg(s)}</span>
    </div>
    <div class="d-head">
      <h2>${esc(s.name)}</h2>
      ${s.tagline ? `<p class="d-tag">${esc(s.tagline)}</p>` : ''}
      <div class="d-sub"><span>${CATS[s.cat].label} · ${place(s)}</span><span data-stars="${s.id}">${starsHTML(s.id)}</span></div>
    </div>
    <div class="actions${mainSocial(s) ? '' : ' n3'}">
      <a class="act primary" href="${maps}" target="_blank" rel="noopener">${svg(IC.route)}<span>Cómo llegar</span></a>
      <a class="act" href="${wa}" target="_blank" rel="noopener">${svg(IC.wa)}<span>WhatsApp</span></a>
      ${mainSocial(s) ? (k => `<a class="act" href="${esc(SOC[k].url(s.social[k]))}" target="_blank" rel="noopener">${svg(SOC[k].ic)}<span>${SOC[k].label}</span></a>`)(mainSocial(s)) : ''}
      <button class="act" id="goRate">${svg(IC.star)}<span>Calificar</span></button>
    </div>
    ${s.desc ? `<p class="d-desc" id="dDesc">${esc(s.desc)}</p><button class="d-more" id="dMore" aria-expanded="false" aria-controls="dDesc" hidden>Ver más</button>` : ''}
    ${s.fotos.length > 1 ? `<div class="sec"><h3>Fotos</h3><div class="gallery">${s.fotos.map((f, i) => `<img class="zoomable" data-visor="${i}" src="${esc(f)}" alt="Foto ${i + 1} de ${esc(s.name)}" loading="lazy">`).join('')}</div></div>` : ''}
    ${s.price ? `<div class="sec"><h3>Precio de referencia</h3><span class="price">${esc(s.price)}</span></div>` : ''}
    <div class="sec"><h3>Redes sociales</h3><div class="socials">
      ${s.socialNote ? `<span class="soc plain"><span class="si" style="background:#94a3b8">${svg(IC.ig)}</span><span>${esc(s.socialNote)}</span></span>` : ''}
      ${Object.entries(s.social).map(([k, h]) => `<a class="soc" href="${esc(SOC[k].url(h))}" target="_blank" rel="noopener"><span class="si" style="background:${SOC[k].bg}">${svg(SOC[k].ic)}</span><span>${esc(SOC[k].show(h))}</span></a>`).join('')}
      <a class="soc" href="${wa}" target="_blank" rel="noopener"><span class="si" style="background:#25a35a">${svg(IC.wa)}</span><span>${s.phoneShow}</span></a>
    </div></div>
    <div class="sec" id="rateSec"><h3>Califica</h3><div class="rate" id="rateBox"></div></div>
    `;
  paintRate(s);
  const desc = $('dDesc'), more = $('dMore');
  if (desc) {
    desc.classList.add('clamp');
    more.hidden = desc.scrollHeight <= desc.clientHeight + 2;
    more.addEventListener('click', () => {
      const abierto = !desc.classList.toggle('clamp');
      more.textContent = abierto ? 'Ver menos' : 'Ver más'; more.setAttribute('aria-expanded', String(abierto));
    });
  }
  // scrollIntoView también desplaza #app (overflow:hidden se puede mover por código) y deja
  // la página corrida con el carrusel encima: se desplaza solo #pageBody.
  $('goRate').addEventListener('click', () => {
    const sec = $('rateSec'); if (!sec) return;
    const top = body.scrollTop + sec.getBoundingClientRect().top - body.getBoundingClientRect().top - Math.max(0, (body.clientHeight - sec.offsetHeight) / 2);
    body.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
  });
  body.scrollTop = keepScroll ? y : 0;
}
function paintRate(s) {
  const box = $('rateBox'); if (!box) return;
  const mine = myVotes[s.id] || 0;
  box.innerHTML = `<div class="rate-btns" role="radiogroup" aria-label="Tu calificación">${[1,2,3,4,5].map(n => `<button role="radio" aria-checked="${n === mine}" aria-label="${n} ${n === 1 ? 'estrella' : 'estrellas'}" class="${n <= mine ? 'on' : ''}" data-n="${n}">${svg(IC.star)}</button>`).join('')}</div>
    <p>${mine ? `Calificaste con ${mine} de 5.` : 'Toca una estrella para calificar.'}</p>`;
  box.querySelectorAll('[data-n]').forEach(b => b.addEventListener('click', () => vote(s.id, +b.dataset.n)));
}

function renderPeek(s) {
  $('peekCard').innerHTML = `
    <div class="peek-banner${soloLogo(s) ? ' solo-logo' : ''}">${coverImg(s)}
      <span class="count">${navIndex(s.id) + 1} / ${navList().length}</span>
      <button class="close" id="peekClose" aria-label="Cerrar">${svg(IC.close)}</button>
      <span class="peek-logo">${logoImg(s)}</span>
    </div>
    <div class="peek-body"><b>${esc(s.name)}</b>${s.tagline ? `<span class="tagline">${esc(s.tagline)}</span>` : ''}<span class="meta"><span>${CATS[s.cat].label} · ${place(s)}</span><span data-stars="${s.id}">${starsHTML(s.id)}</span></span></div>
    <button class="peek-more" id="peekMore">Conocer más<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
    <div class="hint" aria-hidden="true">${dots(navIndex(s.id), navList().length)}</div>`;
  $('peekClose').addEventListener('click', e => { e.stopPropagation(); exitFocus(); });
  $('peekMore').addEventListener('click', e => { e.stopPropagation(); openDetail(s.id); });
}
const frameShop = (s, opts) => MAP?.focus(s, opts);
const navList = () => visibleShops();
const navIndex = (id) => navList().findIndex(x => x.id === id);
function dots(i, n) {
  const max = 7, start = Math.max(0, Math.min(n - max, i - 3));
  return Array.from({ length:Math.min(n, max) }, (_, k) => `<i class="${start + k === i ? 'on' : ''}"></i>`).join('');
}
function markSel(id) {
  SHOPS.forEach(x => x.el.classList.toggle('sel', x.id === id));
  MAP?.mark(id);
}
function select(id, { fly = true, along = false } = {}) {
  const s = SHOPS.find(x => x.id === id); if (!s) return;
  if (conjId) closeConj(false);
  selectedId = id; previewId = null;
  contar('tarjeta', id);
  markSel(id);
  $('results').hidden = true; $('q').blur();
  renderPeek(s);
  app.classList.add('focus');
  if (fly) requestAnimationFrame(() => frameShop(s, { along }));
}
function exitFocus() {
  if (conjId) { closeConj(); return; }
  if (detailOpen()) closeDetailPage();
  if (!selectedId) return;
  const last = selectedId;
  selectedId = null; app.classList.remove('focus');
  previewId = last; markSel(last);
  scrollCarouselTo(last);
}
const closeDetail = exitFocus;

/* ---- Página de detalle con enlace propio (#e-<id>) ---- */
const detailOpen = () => $('detailPage').classList.contains('open');
let pushedHash = false;
let detailId = null;
function showDetailPage(s) {
  detailId = s.id; $('pageBody').scrollTop = 0;
  contar('ver', s.id);
  renderDetail(s);
  $('detailPage').classList.add('open'); $('detailPage').setAttribute('aria-hidden', 'false');
  setTimeout(() => $('pageBack').focus({ preventScroll:true }), 320);
}
function closeDetailPage() { $('detailPage').classList.remove('open'); $('detailPage').setAttribute('aria-hidden', 'true'); }
function openDetail(id) {
  const s = SHOPS.find(x => x.id === id); if (!s) return;
  if (selectedId !== id) select(id);
  showDetailPage(s);
  if (location.hash !== '#e-' + id) { pushedHash = true; location.hash = 'e-' + id; }
}
function leaveDetail() {
  if (pushedHash && location.hash.startsWith('#e-')) { pushedHash = false; history.back(); }
  else { closeDetailPage(); if (location.hash.startsWith('#e-')) history.replaceState(null, '', location.pathname + location.search); }
}
$('pageBack').addEventListener('click', leaveDetail);
// Qué botón de la página tocó cada visitante (para las estadísticas de la feria)
$('detail').addEventListener('click', e => {
  const a = e.target.closest('a[href]'); if (!a || !detailId) return;
  const h = a.getAttribute('href');
  contar(h.startsWith('https://wa.me/') ? 'whatsapp' : h.startsWith('https://www.google.com/maps/') ? 'llegar' : 'redes', detailId);
});
function routeFromHash() {
  const m = /^#e-([a-z0-9]+)$/.exec(location.hash), s = m && SHOPS.find(x => x.id === m[1]);
  if (s) { if (selectedId !== s.id) select(s.id); if (!detailOpen() || detailId !== s.id) showDetailPage(s); }
  else if (detailOpen()) closeDetailPage();
}
addEventListener('hashchange', routeFromHash);

/* ---- Tarjeta pequeña: deslizar a los lados = anterior / siguiente; hacia abajo = cerrar ---- */
function stepFocus(dir) {
  const list = navList(), i = navIndex(selectedId), next = list[i + dir];
  const card = $('peekCard');
  if (!next) { toast(dir > 0 ? 'Este es el último emprendimiento.' : 'Este es el primero.'); return false; }
  if (reduceMotion) { select(next.id, { along:true }); return true; }
  card.classList.add('slide'); card.style.transform = `translateX(${dir > 0 ? -115 : 115}%)`; card.style.opacity = '0';
  setTimeout(() => {
    select(next.id, { along:true });
    card.classList.remove('slide'); card.classList.add('dragging');
    card.style.transform = `translateX(${dir > 0 ? 115 : -115}%)`;
    void card.offsetWidth;
    card.classList.remove('dragging'); card.style.transform = ''; card.style.opacity = '';
  }, 170);
  return true;
}
{
  const card = $('peekCard'); let d = null;
  const reset = () => { card.classList.remove('dragging'); card.style.transform = ''; };
  card.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; d = { x0:e.clientX, y0:e.clientY, id:e.pointerId, dx:0, dy:0, axis:null }; });
  card.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    d.dx = e.clientX - d.x0; d.dy = e.clientY - d.y0;
    if (!d.axis && Math.hypot(d.dx, d.dy) > 8) { d.axis = Math.abs(d.dx) > Math.abs(d.dy) ? 'x' : 'y'; card.setPointerCapture?.(d.id); card.classList.add('dragging'); }
    if (d.axis === 'x') card.style.transform = `translateX(${d.dx}px) rotate(${d.dx / 60}deg)`;
    if (d.axis === 'y') card.style.transform = `translateY(${Math.max(0, d.dy)}px)`;
  });
  card.addEventListener('pointerup', () => {
    if (!d) return; const { axis, dx, dy } = d; d = null;
    if (axis === 'x' && Math.abs(dx) > 60) { card.classList.remove('dragging'); if (!stepFocus(dx < 0 ? 1 : -1)) reset(); return; }
    reset();
    if (axis === 'y' && dy > 60) exitFocus();
    else if (!axis && selectedId) openDetail(selectedId);
  });
  card.addEventListener('pointercancel', () => { d = null; reset(); });
}

/* ---- Carrusel: al deslizarlo, el mapa va al emprendimiento que queda al frente ---- */
let previewId = null, autoScroll = false, carTimer = null;
function scrollCarouselTo(id) {
  const c = $('carousel'), el = id && c.querySelector(`[data-id="${id}"]`); if (!el) return;
  autoScroll = true; c.scrollTo({ left:el.offsetLeft - c.offsetLeft - 16, behavior:reduceMotion ? 'auto' : 'smooth' });
  setTimeout(() => autoScroll = false, 600);
}
$('carousel').addEventListener('scroll', () => {
  clearTimeout(carTimer);
  carTimer = setTimeout(() => {
    if (autoScroll || selectedId || isDesktop()) return;
    const c = $('carousel'); let best = null, bd = 1e9;
    for (const el of c.querySelectorAll('.card')) { const d = Math.abs(el.offsetLeft - c.offsetLeft - 16 - c.scrollLeft); if (d < bd) { bd = d; best = el; } }
    const s = best && SHOPS.find(x => x.id === best.dataset.id);
    if (!s || s.id === previewId) return;
    previewId = s.id; markSel(s.id);
    frameShop(s, { along:true, bottomPx:sheetVisible() + 12 });
  }, 120);
}, { passive:true });

addEventListener('keydown', e => {
  if (conjId && e.key === 'Escape') { closeConj(); return; }
  if (visorOpen()) { if (e.key === 'Escape') closeVisor(); else if (e.key === 'ArrowRight') stepVisor(1); else if (e.key === 'ArrowLeft') stepVisor(-1); return; }
  if (e.key === 'Escape') { if (detailOpen()) leaveDetail(); else exitFocus(); }
});

/* ---- #app nunca se desplaza: si el foco o un scroll por código lo mueve, vuelve a 0 ---- */
app.addEventListener('scroll', () => { if (app.scrollTop || app.scrollLeft) { app.scrollTop = 0; app.scrollLeft = 0; } });

/* ---- Visor de fotos: tocar portada, logo o foto la abre completa ----
   Deslizar a los lados = otra foto; hacia abajo, tocar afuera, X, Esc o atrás = cerrar. */
const visor = $('visor'), visorImg = $('visorImg');
let visorFotos = [], visorI = 0, visorName = '', visorPushed = false;
const visorOpen = () => !visor.hidden;
function paintVisor() {
  visorImg.src = visorFotos[visorI];
  visorImg.alt = visorFotos.length > 1 ? `Foto ${visorI + 1} de ${visorFotos.length} de ${visorName}` : `Foto de ${visorName}`;
  $('visorCount').textContent = visorFotos.length > 1 ? `${visorI + 1} / ${visorFotos.length}` : '';
  $('visorPrev').hidden = visorI === 0; $('visorNext').hidden = visorI >= visorFotos.length - 1;
}
function openVisor(fotos, i, name) {
  if (!fotos.length) return;
  visorFotos = fotos; visorI = clamp(i, 0, fotos.length - 1); visorName = name;
  paintVisor(); visorImg.style.transform = ''; visorImg.style.opacity = '';
  visor.hidden = false;
  history.pushState({ visor:true }, ''); visorPushed = true;
  $('visorClose').focus({ preventScroll:true });
}
function hideVisor() { visor.hidden = true; visorImg.removeAttribute('src'); }
function closeVisor() {
  if (!visorOpen()) return;
  if (visorPushed) { visorPushed = false; history.back(); } // popstate lo cierra
  else hideVisor();
}
addEventListener('popstate', () => { if (visorOpen()) { visorPushed = false; hideVisor(); } });
function stepVisor(dir) {
  const j = visorI + dir; if (j < 0 || j >= visorFotos.length) return false;
  visorI = j; paintVisor(); return true;
}
$('visorClose').addEventListener('click', closeVisor);
$('visorPrev').addEventListener('click', e => { e.stopPropagation(); stepVisor(-1); });
$('visorNext').addEventListener('click', e => { e.stopPropagation(); stepVisor(1); });
{
  let d = null;
  const reset = () => { visor.classList.remove('dragging'); visorImg.style.transform = ''; visorImg.style.opacity = ''; };
  visor.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; d = { x0:e.clientX, y0:e.clientY, id:e.pointerId, dx:0, dy:0, axis:null, onImg:e.target === visorImg }; });
  visor.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    d.dx = e.clientX - d.x0; d.dy = e.clientY - d.y0;
    if (!d.axis && Math.hypot(d.dx, d.dy) > 8) { d.axis = Math.abs(d.dx) > Math.abs(d.dy) ? 'x' : 'y'; visor.setPointerCapture?.(d.id); visor.classList.add('dragging'); }
    if (d.axis === 'x') visorImg.style.transform = `translateX(${d.dx}px)`;
    if (d.axis === 'y') { const y = Math.max(0, d.dy); visorImg.style.transform = `translateY(${y}px)`; visorImg.style.opacity = String(Math.max(.4, 1 - y / 400)); }
  });
  visor.addEventListener('pointerup', () => {
    if (!d) return; const { axis, dx, dy, onImg } = d; d = null;
    reset();
    if (axis === 'x' && Math.abs(dx) > 50) stepVisor(dx < 0 ? 1 : -1);
    else if (axis === 'y' && dy > 90) closeVisor();
    else if (!axis && !onImg) closeVisor();
  });
  visor.addEventListener('pointercancel', () => { d = null; reset(); });
}
$('detail').addEventListener('click', e => {
  const z = e.target.closest('[data-visor]'); if (!z || !detailId) return;
  const s = SHOPS.find(x => x.id === detailId); if (!s) return;
  if (z.dataset.visor === 'logo') openVisor([s.logo], 0, s.name);
  else openVisor(s.fotos.length ? s.fotos : [s.logo].filter(Boolean), +z.dataset.visor, s.name);
});

/* ---- Conjuntos residenciales: tarjeta con la ruta a pie hasta la feria ---- */
let conjId = null;
const activeCard = () => $(conjId ? 'conjCard' : 'peekCard');
const routes = new Map();               // ruta a pie por conjunto (se calcula al tocarlo, una vez)
function routeFor(c) {
  if (routes.has(c.id)) return routes.get(c.id);
  // Hasta la entrada más cercana de la feria (el principio o el final de la fila de carpas)
  const ends = [FERIA_START.p, FERIA_END.p].map(p => ({ p, r:rutaAPie([c.x, c.z], [p.x, p.z]) }));
  const ok = ends.filter(e => e.r).sort((a, b) => a.r.metros - b.r.metros)[0];
  const best = ok ? { pts:ok.r.pts, metros:ok.r.metros, to:ok.p, exacta:true }
    : (() => { const e = ends.sort((a, b) => Math.hypot(a.p.x - c.x, a.p.z - c.z) - Math.hypot(b.p.x - c.x, b.p.z - c.z))[0].p;
        return { pts:null, metros:Math.hypot(e.x - c.x, e.z - c.z) * 1.3, to:e, exacta:false }; })();
  routes.set(c.id, best); return best;
}
const IC_WALK = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="13" cy="4" r="2"/><path d="M10.2 8.6 7 10.4V14h2v-2.4l1.4-.8L9 21h2.2l1.3-6 2 2v5h2v-6.2l-2.1-2.1.6-3.1A6 6 0 0 0 19 12v-2a4 4 0 0 1-3.3-1.8l-1-1.6a2 2 0 0 0-2.5-.8z"/></svg>';
function renderConj(c) {
  const r = routeFor(c), min = Math.max(1, Math.round(r.metros / 75));      // 75 m por minuto a pie (4,5 km/h)
  const km = r.metros >= 1000 ? `${(r.metros / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(r.metros / 10) * 10} m`;
  const [la, lo] = [c.lat, c.lon], [fla, flo] = mToLatLon(r.to.x, r.to.z);
  const maps = `https://www.google.com/maps/dir/?api=1&origin=${la.toFixed(6)},${lo.toFixed(6)}&destination=${fla.toFixed(6)},${flo.toFixed(6)}&travelmode=walking`;
  $('conjCard').innerHTML = `
    <div class="conj-head">
      <span class="conj-ic">${IC_CONJ}</span>
      <div class="conj-txt"><small>Conjunto residencial</small><b>${esc(c.nombre)}</b><span>${esc(c.direccion)}</span></div>
      <button class="conj-close" id="conjClose" aria-label="Cerrar">${svg(IC.close)}</button>
    </div>
    <p class="conj-walk">${IC_WALK}<span><b>${r.exacta ? '' : '~'}${min} min</b> caminando hasta la feria · ${km}</span></p>
    <a class="peek-more" href="${maps}" target="_blank" rel="noopener">${svg(IC.route)}<span>Cómo llegar a la feria</span></a>`;
  $('conjClose').addEventListener('click', e => { e.stopPropagation(); closeConj(); });
}
function selectConj(id) {
  const c = CONJUNTOS.find(x => x.id === id); if (!c) return;
  if (detailOpen()) closeDetailPage();
  if (selectedId) { selectedId = null; markSel(null); }
  conjId = id; previewId = null;
  for (const x of CONJUNTOS) x.el.classList.toggle('sel', x.id === id);
  $('results').hidden = true; $('q').blur();
  // Si llegó desde el buscador, el texto no debe quedar filtrando los emprendimientos
  if ($('q').value) { $('q').value = ''; $('clearQ').hidden = true; renderBrowse(); }
  renderConj(c);
  app.classList.add('focus', 'focus-conj');
  const r = routeFor(c);
  MAP?.route(r.pts);
  requestAnimationFrame(() => MAP?.frameBetween({ x:c.x, z:c.z }, r.to, $('conjCard').offsetHeight + 24));
}
function closeConj(refit = true) {
  if (!conjId) return;
  const c = CONJUNTOS.find(x => x.id === conjId);
  conjId = null; c?.el.classList.remove('sel');
  app.classList.remove('focus', 'focus-conj');
  MAP?.route(null);
  if (refit) MAP?.refit();
}
{ // Deslizar la tarjeta del conjunto hacia abajo la cierra
  const card = $('conjCard'); let d = null;
  card.addEventListener('pointerdown', e => { if (e.target.closest('a,button')) return; d = { y0:e.clientY, id:e.pointerId, dy:0 }; });
  card.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    d.dy = Math.max(0, e.clientY - d.y0);
    if (d.dy > 6) { card.classList.add('dragging'); card.style.transform = `translateY(${d.dy}px)`; }
  });
  const end = () => { if (!d) return; const dy = d.dy; d = null; card.classList.remove('dragging'); card.style.transform = ''; if (dy > 60) closeConj(); };
  card.addEventListener('pointerup', end); card.addEventListener('pointercancel', end);
}

/* ---- Búsqueda ---- */
$('q').addEventListener('input', () => {
  const q = $('q').value.trim(); $('clearQ').hidden = !q; renderBrowse();
  const res = $('results');
  if (!q) { res.hidden = true; return; }
  const hits = visibleShops().slice(0, 30), nq = norm(q);
  const conjHits = CONJUNTOS.filter(c => norm('conjunto ' + c.nombre + ' ' + c.direccion).includes(nq)).slice(0, 6);
  res.replaceChildren();
  if (!hits.length && !conjHits.length) res.innerHTML = `<div class="empty">Nadie ofrece “${esc(q)}”. Prueba con otra palabra.</div>`;
  conjHits.forEach(c => {
    const b = document.createElement('button');
    b.innerHTML = `<span class="r-conj">${IC_CONJ}</span><span><b>Conjunto ${esc(c.nombre)}</b><small>${esc(c.direccion)}</small></span>`;
    b.addEventListener('click', () => selectConj(c.id)); res.appendChild(b);
  });
  hits.forEach(s => {
    const b = document.createElement('button');
    b.innerHTML = `<span style="width:36px;height:36px;border-radius:10px;overflow:hidden;flex:none;display:block">${logoImg(s)}</span><span><b>${esc(s.name)}</b><small>${esc(s.tagline || place(s))}</small></span>`;
    b.querySelector('img').style.cssText = 'width:100%;height:100%;display:block';
    b.addEventListener('click', () => select(s.id)); res.appendChild(b);
  });
  res.hidden = false;
});
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') { const h = visibleShops(), nq = norm($('q').value.trim()), c = CONJUNTOS.find(x => norm(x.nombre) === nq); if (c) selectConj(c.id); else if (h[0]) select(h[0].id); } if (e.key === 'Escape') $('results').hidden = true; });
$('clearQ').addEventListener('click', () => { $('q').value = ''; $('q').dispatchEvent(new Event('input')); });

/* ---- Tarjeta inferior con arrastre ---- */
let sheetState = 'peek', sheetTy = 0, dragMoved = false;
const BROWSE = ['peek', 'list'];
function visFor(state) {
  const Hs = sheet.offsetHeight;
  if (state === 'peek') return Math.min(Hs, $('sheetTop').offsetHeight + $('peekArea').offsetHeight);
  return Hs;
}
const sheetVisible = () => isDesktop() ? 0 : sheet.offsetHeight - sheetTy;
function applySheet(animate = true) {
  sheet.dataset.state = sheetState;
  const Hs = sheet.offsetHeight;
  sheetTy = isDesktop() ? 0 : Math.max(0, Hs - visFor(sheetState));
  sheet.classList.toggle('dragging', !animate);
  sheet.style.transform = `translateY(${sheetTy}px)`;
  sheet.classList.toggle('scroll', sheetState === 'list');
  document.documentElement.style.setProperty('--sheet-vis', sheetVisible() + 'px');
  app.classList.toggle('sheet-high', sheetVisible() > vh * .62);
  if (!animate) requestAnimationFrame(() => sheet.classList.remove('dragging'));
}
function setSheet(state) { sheetState = state; if (state === 'peek') $('sheetBody').scrollTop = 0; applySheet(); }
{
  let d = null;
  sheet.addEventListener('pointerdown', e => {
    if (isDesktop()) return;
    const inTop = !!e.target.closest('#sheetTop'), scrollable = sheet.classList.contains('scroll');
    if (!inTop && scrollable && $('sheetBody').scrollTop > 2) return;
    d = { y0:e.clientY, x0:e.clientX, ty0:sheetTy, id:e.pointerId, active:false, inTop, t0:performance.now() };
    dragMoved = false;
  });
  sheet.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    const dy = e.clientY - d.y0, dx = e.clientX - d.x0;
    if (!d.active) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) { d = null; return; }
      if (Math.abs(dy) < 8) return;
      if (!d.inTop && sheet.classList.contains('scroll') && dy < 0) { d = null; return; }
      d.active = true; dragMoved = true; sheet.setPointerCapture(d.id); sheet.classList.add('dragging');
    }
    const Hs = sheet.offsetHeight;
    sheetTy = clamp(d.ty0 + dy, 0, Hs - 90);
    sheet.style.transform = `translateY(${sheetTy}px)`;
    document.documentElement.style.setProperty('--sheet-vis', (Hs - sheetTy) + 'px');
  });
  const end = e => {
    if (!d) return;
    const wasActive = d.active, dy = e.clientY - d.y0, v = dy / Math.max(1, performance.now() - d.t0); d = null;
    if (!wasActive) return;
    sheet.classList.remove('dragging');
    const vis = sheet.offsetHeight - sheetTy, opts = BROWSE;
    let target;
    if (Math.abs(v) > .5) target = v < 0 ? opts[1] : (vis > visFor(opts[0]) + 40 ? opts[0] : 'close');
    else target = opts.reduce((a, b) => Math.abs(visFor(a) - vis) < Math.abs(visFor(b) - vis) ? a : b);
    setSheet(target === 'close' ? opts[0] : target);
    setTimeout(() => dragMoved = false, 60);
  };
  sheet.addEventListener('pointerup', end); sheet.addEventListener('pointercancel', end);
  $('grab').addEventListener('click', () => { if (!dragMoved) setSheet(sheetState === 'peek' ? 'list' : 'peek'); });
}

/* ---- Sin barras visibles: la rueda del mouse también mueve las filas horizontales ---- */
document.addEventListener('wheel', e => {
  const fila = e.target.closest?.('.chips,.carousel,.gallery');
  if (!fila || Math.abs(e.deltaX) >= Math.abs(e.deltaY) || fila.scrollWidth <= fila.clientWidth) return;
  const antes = fila.scrollLeft; fila.scrollLeft += e.deltaY;
  if (fila.scrollLeft !== antes) e.preventDefault();
}, { passive:false });

/* ---- Vistas y controles ---- */
document.querySelectorAll('.views button').forEach(b => b.addEventListener('click', () => { closeDetail(); MAP?.setView(b.dataset.view); }));
$('zoomIn').addEventListener('click', () => MAP?.zoom(.72));
$('zoomOut').addEventListener('click', () => MAP?.zoom(1 / .72));
$('compass').addEventListener('click', () => MAP?.compass());
let toastTimer;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 2600); }

/* =====================================================================
   13. ARRANQUE: la interfaz y el plano 2D aparecen de inmediato; el 3D llega después
   ===================================================================== */
let M2 = null, M3 = null, loading3D = false, lastError = '';
const ctx = {
  host, size:() => ({ vw, vh }), freeArea, layoutPins, exitFocus,
  onMapTouch:() => { $('results').hidden = true; },
  selected:() => selectedId || previewId,
  onLost:() => onMap3DLost(), onRestored:() => onMap3DRestored(),
};
addEventListener('error', e => { lastError = e.message || 'Error de la página'; });
addEventListener('unhandledrejection', e => { lastError = (e.reason && (e.reason.message || String(e.reason))) || 'Error de la página'; });

function status(kind, text = '', reason = '', action = null) {
  const box = $('mstatus');
  if (!kind) { box.hidden = true; return; }
  box.hidden = false; box.dataset.kind = kind; box.classList.remove('mini');
  $('mstatusText').textContent = text;
  if (reason.length > 110) reason = reason.slice(0, 107) + '…';
  $('mstatusWhy').textContent = reason ? 'Motivo: ' + reason : '';
  clearTimeout(status.t);
  if (kind === 'error') status.t = setTimeout(() => { box.classList.add('mini'); $('mstatusText').textContent = 'Estás viendo el plano 2D'; }, 7000);
  $('mstatusWhy').hidden = !reason;
  const b = $('mstatusBtn'); b.hidden = !action; if (action) b.textContent = action.label;
  b.onclick = action ? action.run : null;
}
function useMap(m) {
  if (!m || MAP === m) return;
  const prev = MAP; MAP = m;
  app.classList.toggle('mode-2d', m.kind === '2d');
  m.resize(); m.show(); prev?.hide();
  const id = selectedId || previewId, s = id && SHOPS.find(x => x.id === id);
  const c = conjId && CONJUNTOS.find(x => x.id === conjId);
  if (c) { const r = routeFor(c); m.route(r.pts); m.frameBetween({ x:c.x, z:c.z }, r.to, $('conjCard').offsetHeight + 24); return; }
  if (s) { m.mark(id); m.focus(s, { along:!selectedId, bottomPx:selectedId ? null : sheetVisible() + 12, instant:true }); }
  else m.home(true);
}
function hasWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl')); }
  catch { return false; }
}
async function loadThree() {
  try {
    const [THREE, mc, mod] = await Promise.all([import('three'), import('three/examples/jsm/controls/MapControls.js'), import('./map3d.js')]);
    return [THREE, mc.MapControls, mod.create3D];
  } catch (e) { throw new Error('No se pudo descargar el mapa 3D' + (e?.message ? ` (${e.message})` : '')); }
}
async function start3D() {
  if (M3) { useMap(M3); status(null); return; }
  if (loading3D) return;
  if (!hasWebGL()) { status('error', 'Este navegador no puede mostrar el mapa 3D. Te mostramos el plano.', 'WebGL no disponible'); return; }
  loading3D = true; let timedOut = false;
  status('loading', 'Cargando mapa 3D…');
  const timer = setTimeout(() => {
    timedOut = true;
    status('error', 'El mapa 3D está tardando. Te mostramos el plano.', 'La librería 3D no respondió en 12 s');
  }, 12000);
  try {
    const [THREE, MapControls, create3D] = await loadThree();
    M3 = create3D(THREE, MapControls, ctx);
    clearTimeout(timer);
    if (timedOut && MAP === M2) status('ready', 'El mapa 3D ya está listo.', '', { label:'Ver en 3D', run:() => { useMap(M3); status(null); } });
    else { useMap(M3); status(null); }
  } catch (e) {
    clearTimeout(timer);
    status('error', 'No se pudo cargar el mapa 3D. Te mostramos el plano.', (e && e.message) || lastError || 'Error desconocido', { label:'Reintentar', run:start3D });
  } finally { loading3D = false; }
}
function onMap3DLost() {
  if (MAP === M3) useMap(M2);
  status('error', 'El celular pausó el mapa 3D. Te mostramos el plano.', 'Se perdió el contexto WebGL', { label:'Reintentar', run:() => { useMap(M3); status(null); } });
}
function onMap3DRestored() { status('ready', 'El mapa 3D volvió.', '', { label:'Ver en 3D', run:() => { useMap(M3); status(null); } }); }

function resizeAll() {
  vw = host.clientWidth || innerWidth; vh = host.clientHeight || innerHeight;
  applySheet(false);
  MAP?.resize();
}
renderChips(); renderBrowse(); paintPins();
resizeAll();
new ResizeObserver(resizeAll).observe(host);
M2 = create2D(ctx); useMap(M2);
routeFromHash();
requestAnimationFrame(() => applySheet(false));
start3D();
contar('abrir');
window.__feria = { select, SHOPS, TENTS, mode:() => MAP && MAP.kind, setView:(v) => MAP?.setView(v), info:() => M3?.info?.(), hora:(h) => M3?.hora?.(h) };
