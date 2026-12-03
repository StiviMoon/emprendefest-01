// GET  /api/calificaciones → { "<id>": { s: suma, n: votos }, … } de todos los emprendimientos.
// POST /api/calificaciones { id, estrellas, dispositivo } → guarda o cambia el voto de ese celular.
import { pipeline, disponible, comoObjeto, SCRIPT_VOTAR } from './_lib/redis.js';
import { P, IDS, DISPOSITIVO, json, leerJSON, dentroDelLimite } from './_lib/comun.js';

const RESUMEN = `${P}calificaciones`;

export async function GET() {
  if (!disponible()) return json({ error: 'Calificaciones compartidas sin configurar' }, 503);
  try {
    const [raw] = await pipeline([['HGETALL', RESUMEN]]);
    const plano = comoObjeto(raw), out = {};
    for (const [campo, v] of Object.entries(plano)) {
      const [id, k] = campo.split(':');
      if (!IDS.has(id) || (k !== 's' && k !== 'n')) continue;
      (out[id] ||= { s: 0, n: 0 })[k] = Number(v) || 0;
    }
    // La CDN de Vercel guarda la respuesta 15 s: miles de visitantes cuestan una lectura cada 15 s.
    return json(out, 200, { 'Cache-Control': 'public, max-age=0, s-maxage=15, stale-while-revalidate=60' });
  } catch (e) {
    console.error('calificaciones GET', e);
    return json({ error: 'No se pudieron leer las calificaciones' }, 502);
  }
}

export async function POST(request) {
  if (!disponible()) return json({ error: 'Calificaciones compartidas sin configurar' }, 503);
  const b = await leerJSON(request);
  const estrellas = Number(b?.estrellas);
  if (!b || !IDS.has(b.id) || !Number.isInteger(estrellas) || estrellas < 1 || estrellas > 5 || !DISPOSITIVO.test(String(b.dispositivo))) {
    return json({ error: 'Datos inválidos' }, 400);
  }
  try {
    if (!(await dentroDelLimite(request, 'voto', 60))) return json({ error: 'Demasiados votos seguidos. Intenta en un minuto.' }, 429);
    const [[s, n]] = await pipeline([['EVAL', SCRIPT_VOTAR, 2, `${P}votos:${b.id}`, RESUMEN, b.dispositivo, estrellas, b.id]]);
    return json({ id: b.id, s: Number(s) || 0, n: Number(n) || 0 });
  } catch (e) {
    console.error('calificaciones POST', e);
    return json({ error: 'No se pudo guardar el voto' }, 502);
  }
}
