// Página de estadísticas: pide la clave, lee /api/estadisticas y pinta el resumen.
import './estadisticas.css';

const $ = (id) => document.getElementById(id);
const nf = new Intl.NumberFormat('es-CO');
const num = (n) => n ? nf.format(n) : '<span class="cero">0</span>';
const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
const fecha = (ymd) => new Intl.DateTimeFormat('es-CO', { weekday:'short', day:'numeric', month:'short', timeZone:'UTC' }).format(new Date(ymd + 'T12:00:00Z'));

const COLS = [
  { k:'nombre', t:'Emprendimiento', txt:true },
  { k:'tarjeta', t:'Tarjeta' },
  { k:'ver', t:'Página' },
  { k:'whatsapp', t:'WhatsApp' },
  { k:'llegar', t:'Cómo llegar' },
  { k:'redes', t:'Redes' },
  { k:'promedio', t:'Calificación' },
];
let datos = null, orden = { k:'ver', dir:-1 };
let clave = sessionStorage.getItem('feria-estadisticas') || '';

async function cargar() {
  const msg = $('msg'); msg.hidden = true;
  const btns = [$('refresh'), $('login').querySelector('button')];
  btns.forEach(b => b.disabled = true);
  try {
    const r = await fetch('api/estadisticas', { headers: { Authorization: `Bearer ${clave}` }, cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
    datos = d;
    sessionStorage.setItem('feria-estadisticas', clave);
    $('login').hidden = true; $('panel').hidden = false;
    pintar();
  } catch (e) {
    $('login').hidden = false; $('panel').hidden = true;
    msg.textContent = e.message === 'Failed to fetch' ? 'Sin conexión. Intenta de nuevo.' : e.message;
    msg.hidden = false;
    if (/clave/i.test(e.message)) { sessionStorage.removeItem('feria-estadisticas'); $('clave').focus(); }
  } finally { btns.forEach(b => b.disabled = false); }
}

function pintar() {
  const d = datos, tot = (k) => d.dias.reduce((a, x) => a + x[k], 0);
  $('upd').textContent = 'Actualizado ' + new Intl.DateTimeFormat('es-CO', { dateStyle:'medium', timeStyle:'short', timeZone:'America/Bogota' }).format(new Date(d.actualizado));
  $('tiles').innerHTML = [
    [d.visitantes, 'Visitantes distintos'],
    [tot('abrir'), 'Visitas al mapa'],
    [tot('ver'), 'Vitrinas abiertas'],
    [tot('whatsapp'), 'Toques a WhatsApp'],
    [tot('llegar'), 'Toques a «Cómo llegar»'],
  ].map(([n, t]) => `<div class="tile"><b>${nf.format(n)}</b><span>${t}</span></div>`).join('');

  $('tDias').innerHTML = '<caption class="sr">Visitas por día</caption>' + (d.dias.length
    ? `<thead><tr><th scope="col" class="txt">Día</th><th scope="col">Visitantes</th><th scope="col">Visitas al mapa</th><th scope="col">Vitrinas</th><th scope="col">WhatsApp</th><th scope="col">Cómo llegar</th><th scope="col">Redes</th></tr></thead><tbody>`
      + d.dias.slice().reverse().map(x => `<tr><th scope="row" class="txt">${esc(fecha(x.fecha))}</th><td>${num(x.visitantes)}</td><td>${num(x.abrir)}</td><td>${num(x.ver)}</td><td>${num(x.whatsapp)}</td><td>${num(x.llegar)}</td><td>${num(x.redes)}</td></tr>`).join('') + '</tbody>'
    : '<tbody><tr><td class="empty txt">Todavía no hay visitas registradas.</td></tr></tbody>');
  pintarNegocios();
}

function pintarNegocios() {
  const lista = datos.negocios.slice().sort((a, b) => {
    const va = a[orden.k] ?? -1, vb = b[orden.k] ?? -1;
    const c = typeof va === 'string' ? va.localeCompare(vb, 'es') : va - vb;
    return c * orden.dir || a.nombre.localeCompare(b.nombre, 'es');
  });
  const head = COLS.map(c => {
    const sort = orden.k === c.k ? ` aria-sort="${orden.dir > 0 ? 'ascending' : 'descending'}"` : '';
    const flecha = orden.k === c.k ? (orden.dir > 0 ? ' ↑' : ' ↓') : '';
    return `<th scope="col"${c.txt ? ' class="txt"' : ''}${sort}><button type="button" data-k="${c.k}">${c.t}${flecha}</button></th>`;
  }).join('');
  $('tNeg').innerHTML = `<caption class="sr">Visitas por emprendimiento</caption><thead><tr><th scope="col" class="rank">#</th>${head}</tr></thead><tbody>`
    + lista.map((n, i) => `<tr><td class="rank">${i + 1}</td><th scope="row" class="txt">${esc(n.nombre)}</th><td>${num(n.tarjeta)}</td><td>${num(n.ver)}</td><td>${num(n.whatsapp)}</td><td>${num(n.llegar)}</td><td>${num(n.redes)}</td>`
      + `<td>${n.votos ? `<span class="stars" aria-hidden="true">★</span> ${nf.format(n.promedio)} <span class="cero">(${nf.format(n.votos)} ${n.votos === 1 ? 'voto' : 'votos'})</span>` : '<span class="cero">Sin votos</span>'}</td></tr>`).join('')
    + '</tbody>';
  $('tNeg').querySelectorAll('th button').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.k;
    orden = { k, dir: orden.k === k ? -orden.dir : (k === 'nombre' ? 1 : -1) };
    pintarNegocios();
    $('tNeg').querySelector(`th button[data-k="${k}"]`).focus();
  }));
}

// CSV para Excel: separador «;», BOM para las tildes y defensa contra fórmulas.
function csv() {
  const celda = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const filas = [['Emprendimiento', 'Tarjeta', 'Página', 'WhatsApp', 'Cómo llegar', 'Redes', 'Calificación', 'Votos'],
    ...datos.negocios.map(n => [n.nombre, n.tarjeta, n.ver, n.whatsapp, n.llegar, n.redes, n.promedio == null ? '' : String(n.promedio).replace('.', ','), n.votos])];
  const blob = new Blob(['﻿' + filas.map(f => f.map(celda).join(';')).join('\r\n')], { type:'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href:URL.createObjectURL(blob), download:`feria-guabinas-${datos.actualizado.slice(0, 10)}.csv` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$('login').addEventListener('submit', (e) => { e.preventDefault(); clave = $('clave').value.trim(); cargar(); });
$('refresh').addEventListener('click', cargar);
$('csv').addEventListener('click', csv);
$('salir').addEventListener('click', () => { sessionStorage.removeItem('feria-estadisticas'); clave = ''; datos = null; $('clave').value = ''; $('panel').hidden = true; $('login').hidden = false; $('clave').focus(); });
if (clave) cargar();
