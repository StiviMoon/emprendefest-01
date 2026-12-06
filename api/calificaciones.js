// GET  /api/calificaciones → { "<id>": { s: suma, n: votos }, … } de todos los emprendimientos.
// POST /api/calificaciones { id, estrellas, dispositivo } → guarda o cambia el voto de ese celular
//      y copia el total de ese emprendimiento a la hoja «Calificaciones» del Google Sheets del sorteo.
// POST /api/calificaciones { sincronizar: true } con «Authorization: Bearer <SORTEO_SCRIPT_TOKEN>»
//      → vuelca a la hoja los totales de todos los emprendimientos (para los votos de antes).
import { timingSafeEqual } from 'node:crypto';
import { pipeline, disponible, comoObjeto, SCRIPT_VOTAR } from './_lib/redis.js';
import { P, IDS, NOMBRES, DISPOSITIVO, json, leerJSON, dentroDelLimite } from './_lib/comun.js';
import { hojaConfigurada, enviarCalificaciones } from './_lib/hoja.js';

const RESUMEN = `${P}calificaciones`;

async function leerResumen() {
  const [raw] = await pipeline([['HGETALL', RESUMEN]]);
  const plano = comoObjeto(raw), out = {};
  for (const [campo, v] of Object.entries(plano)) {
    const [id, k] = campo.split(':');
    if (!IDS.has(id) || (k !== 's' && k !== 'n')) continue;
    (out[id] ||= { s: 0, n: 0 })[k] = Number(v) || 0;
  }
  return out;
}

export async function GET() {
  if (!disponible()) return json({ error: 'Calificaciones compartidas sin configurar' }, 503);
  try {
    // La CDN de Vercel guarda la respuesta 15 s: miles de visitantes cuestan una lectura cada 15 s.
    return json(await leerResumen(), 200, { 'Cache-Control': 'public, max-age=0, s-maxage=15, stale-while-revalidate=60' });
  } catch (e) {
    console.error('calificaciones GET', e);
    return json({ error: 'No se pudieron leer las calificaciones' }, 502);
  }
}

function autorizado(request) {
  const token = process.env.SORTEO_SCRIPT_TOKEN;
  const dado = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token || !dado) return false;
  const a = Buffer.from(dado), b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function sincronizar(request) {
  if (!autorizado(request)) return json({ error: 'No autorizado' }, 401);
  if (!hojaConfigurada()) return json({ error: 'Falta SORTEO_SCRIPT_URL o SORTEO_SCRIPT_TOKEN en Vercel' }, 503);
  try {
    const filas = Object.entries(await leerResumen())
      .filter(([, v]) => v.n > 0)
      .map(([id, v]) => ({ id, nombre: NOMBRES[id], s: v.s, n: v.n }));
    if (filas.length) await enviarCalificaciones(filas, 9000);
    return json({ ok: true, emprendimientos: filas.length });
  } catch (e) {
    console.error('calificaciones sincronizar', e);
    return json({ error: `No se pudo copiar a la hoja: ${e.message}` }, 502);
  }
}

export async function POST(request) {
  if (!disponible()) return json({ error: 'Calificaciones compartidas sin configurar' }, 503);
  const b = await leerJSON(request);
  if (b?.sincronizar === true) return sincronizar(request);
  const estrellas = Number(b?.estrellas);
  if (!b || !IDS.has(b.id) || !Number.isInteger(estrellas) || estrellas < 1 || estrellas > 5 || !DISPOSITIVO.test(String(b.dispositivo))) {
    return json({ error: 'Datos inválidos' }, 400);
  }
  let s, n;
  try {
    if (!(await dentroDelLimite(request, 'voto', 60))) return json({ error: 'Demasiados votos seguidos. Intenta en un minuto.' }, 429);
    const [[rs, rn]] = await pipeline([['EVAL', SCRIPT_VOTAR, 2, `${P}votos:${b.id}`, RESUMEN, b.dispositivo, estrellas, b.id]]);
    s = Number(rs) || 0; n = Number(rn) || 0;
  } catch (e) {
    console.error('calificaciones POST', e);
    return json({ error: 'No se pudo guardar el voto' }, 502);
  }
  // El voto ya quedó en Redis: si la hoja falla, el visitante no lo nota y la próxima
  // votación (o una sincronización) deja la fila al día.
  if (hojaConfigurada()) {
    try {
      await enviarCalificaciones([{ id: b.id, nombre: NOMBRES[b.id], s, n }]);
    } catch (e) {
      console.error(`calificaciones hoja (${b.id}: ${s}/${n})`, e);
    }
  }
  return json({ id: b.id, s, n });
}
