// GET /api/estadisticas (cabecera Authorization: Bearer <FERIA_ESTADISTICAS_CLAVE>)
// Resumen para los organizadores: visitantes por día y qué emprendimientos se visitaron.
import { createHash, timingSafeEqual } from 'node:crypto';
import { pipeline, disponible, comoObjeto } from './_lib/redis.js';
import { P, IDS, NOMBRES, json, dentroDelLimite } from './_lib/comun.js';
import { EVENTOS } from './evento.js';

const digest = (t) => createHash('sha256').update(String(t)).digest();
function claveValida(request) {
  const clave = process.env.FERIA_ESTADISTICAS_CLAVE;
  if (!clave || clave.length < 12) return false;   // sin clave configurada (o muy corta), nadie entra
  const dada = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  return timingSafeEqual(digest(dada), digest(clave));
}

export async function GET(request) {
  if (!disponible()) return json({ error: 'Estadísticas sin configurar' }, 503);
  try {
    if (!(await dentroDelLimite(request, 'estadisticas', 20))) return json({ error: 'Demasiados intentos. Espera un minuto.' }, 429);
    if (!claveValida(request)) return json({ error: 'Clave incorrecta' }, 401);

    const [diasRaw] = await pipeline([['SMEMBERS', `${P}dias`]]);
    const dias = (diasRaw || []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    const res = await pipeline([
      ['PFCOUNT', `${P}visitantes`],
      ['HGETALL', `${P}calificaciones`],
      ...dias.flatMap(d => [['HGETALL', `${P}conteo:${d}`], ['PFCOUNT', `${P}visitantes:${d}`]]),
    ]);

    const negocios = {};
    for (const id of IDS) negocios[id] = { id, nombre: NOMBRES[id], ...Object.fromEntries(EVENTOS.filter(e => e !== 'abrir').map(e => [e, 0])), votos: 0, promedio: null };
    const cal = comoObjeto(res[1]);
    for (const id of IDS) {
      const n = Number(cal[`${id}:n`]) || 0;
      negocios[id].votos = n;
      negocios[id].promedio = n ? Math.round((Number(cal[`${id}:s`]) / n) * 10) / 10 : null;
    }

    const porDia = dias.map((fecha, i) => {
      const conteo = comoObjeto(res[2 + i * 2]);
      const fila = { fecha, visitantes: Number(res[3 + i * 2]) || 0, ...Object.fromEntries(EVENTOS.map(e => [e, 0])) };
      for (const [campo, v] of Object.entries(conteo)) {
        const [evento, id] = campo.split(':');
        if (!EVENTOS.includes(evento)) continue;
        fila[evento] += Number(v) || 0;
        if (id && negocios[id]) negocios[id][evento] += Number(v) || 0;
      }
      return fila;
    });

    return json({
      actualizado: new Date().toISOString(),
      visitantes: Number(res[0]) || 0,
      dias: porDia,
      negocios: Object.values(negocios).sort((a, b) => b.ver - a.ver || b.tarjeta - a.tarjeta || a.nombre.localeCompare(b.nombre, 'es')),
    });
  } catch (e) {
    console.error('estadisticas', e);
    return json({ error: 'No se pudieron leer las estadísticas' }, 502);
  }
}
