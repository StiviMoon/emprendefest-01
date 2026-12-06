// Las estrellas se guardan en el Google Sheets del sorteo (Apps Script en integraciones/sorteo):
// pestaña «Votos» (un voto por celular y emprendimiento) y «Calificaciones» (totales, de más a menos estrellas).
// GET  /api/calificaciones → { "<id>": { s: suma, n: votos }, … } de todos los emprendimientos.
// POST /api/calificaciones { id, estrellas, dispositivo } → guarda o cambia el voto de ese celular.
import { disponible } from './_lib/redis.js';
import { IDS, NOMBRES, DISPOSITIVO, json, leerJSON, dentroDelLimite } from './_lib/comun.js';
import { hojaConfigurada, llamarHoja } from './_lib/hoja.js';

const SIN_HOJA = { error: 'Calificaciones sin configurar: falta SORTEO_SCRIPT_URL o SORTEO_SCRIPT_TOKEN' };

export async function GET() {
  if (!hojaConfigurada()) return json(SIN_HOJA, 503);
  try {
    const { resumen } = await llamarHoja({ tipo: 'resumen' });
    const out = {};
    for (const [id, v] of Object.entries(resumen || {})) {
      if (IDS.has(id)) out[id] = { s: Number(v.s) || 0, n: Number(v.n) || 0 };
    }
    // La CDN de Vercel guarda la respuesta 30 s: miles de visitantes cuestan una lectura de la hoja cada 30 s.
    return json(out, 200, { 'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=120' });
  } catch (e) {
    console.error('calificaciones GET', e);
    return json({ error: 'No se pudieron leer las calificaciones de la hoja' }, 502);
  }
}

export async function POST(request) {
  if (!hojaConfigurada()) return json(SIN_HOJA, 503);
  const b = await leerJSON(request);
  const estrellas = Number(b?.estrellas);
  if (!b || !IDS.has(b.id) || !Number.isInteger(estrellas) || estrellas < 1 || estrellas > 5 || !DISPOSITIVO.test(String(b.dispositivo))) {
    return json({ error: 'Datos inválidos' }, 400);
  }
  try {
    if (disponible() && !(await dentroDelLimite(request, 'voto', 60))) return json({ error: 'Demasiados votos seguidos. Intenta en un minuto.' }, 429);
    const r = await llamarHoja({ tipo: 'votar', id: b.id, nombre: NOMBRES[b.id], estrellas, dispositivo: b.dispositivo });
    return json({ id: b.id, s: Number(r.s) || 0, n: Number(r.n) || 0 });
  } catch (e) {
    // El celular conserva el voto y lo reintenta al minuto (src/interfaz.js).
    console.error(`calificaciones POST (${b.id}: ${estrellas})`, e);
    return json({ error: 'No se pudo guardar el voto en la hoja' }, 502);
  }
}
