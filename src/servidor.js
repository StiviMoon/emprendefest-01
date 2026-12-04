// Conversación con /api: calificaciones compartidas y contadores de visitas.
// Si la API no responde (sin señal, o publicada en un servidor sin /api), la app sigue igual
// con los votos guardados en el celular.

const API = 'api/';

/** Id aleatorio de este celular. No identifica a la persona: solo evita contar dos veces. */
export const dispositivo = (() => {
  try {
    let id = localStorage.getItem('feria-dispositivo');
    if (!id || !/^[a-z0-9-]{8,64}$/.test(id)) {
      id = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)).toLowerCase();
      localStorage.setItem('feria-dispositivo', id);
    }
    return id;
  } catch { return 'sin-almacenamiento-' + Math.random().toString(36).slice(2, 10); }
})();

/* ---- Contadores ----
   Cada evento cuenta una vez por visita y por emprendimiento: deslizar entre tarjetas o volver a la
   misma página no infla las cifras. */
const enviados = new Set();
try { JSON.parse(sessionStorage.getItem('feria-enviados') || '[]').forEach(k => enviados.add(k)); } catch {}
export function contar(evento, id = '') {
  const k = `${evento}:${id}`;
  if (enviados.has(k)) return;
  enviados.add(k);
  try { sessionStorage.setItem('feria-enviados', JSON.stringify([...enviados])); } catch {}
  const cuerpo = JSON.stringify(id ? { evento, id, dispositivo } : { evento, dispositivo });
  try {
    if (navigator.sendBeacon && navigator.sendBeacon(API + 'evento', new Blob([cuerpo], { type: 'text/plain' }))) return;
  } catch {}
  fetch(API + 'evento', { method: 'POST', body: cuerpo, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => {});
}

/* ---- Calificaciones ---- */
export async function leerCalificaciones() {
  const r = await fetch(API + 'calificaciones', { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = await r.json();
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('Respuesta inválida');
  return d;
}

/** Envía el voto. Devuelve { s, n } del negocio ya con este voto, o lanza si no se pudo. */
export async function enviarVoto(id, estrellas) {
  const r = await fetch(API + 'calificaciones', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, estrellas, dispositivo }),
  });
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
  return r.json();
}
