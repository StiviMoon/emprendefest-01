// POST /api/evento { evento, id?, dispositivo } → suma 1 al contador del día.
// Lo manda la app con navigator.sendBeacon. Solo cuenta: no guarda IP, nombre ni nada personal.
//   abrir     → alguien abrió el mapa (una vez por visita)
//   tarjeta   → tocó un emprendimiento en el mapa o en la lista
//   ver       → abrió la página del emprendimiento
//   whatsapp, llegar, redes → tocó ese botón en la página del emprendimiento
import { pipeline, disponible } from './_lib/redis.js';
import { P, IDS, DISPOSITIVO, json, leerJSON, hoyBogota, dentroDelLimite } from './_lib/comun.js';

export const EVENTOS = ['abrir', 'tarjeta', 'ver', 'whatsapp', 'llegar', 'redes'];

export async function POST(request) {
  if (!disponible()) return new Response(null, { status: 204 });   // sin Redis no se cuenta, sin errores
  const b = await leerJSON(request, 512);
  if (!b || !EVENTOS.includes(b.evento) || !DISPOSITIVO.test(String(b.dispositivo))) return json({ error: 'Datos inválidos' }, 400);
  const conNegocio = b.evento !== 'abrir';
  if (conNegocio && !IDS.has(b.id)) return json({ error: 'Emprendimiento desconocido' }, 400);
  try {
    if (!(await dentroDelLimite(request, 'evento', 600))) return json({ error: 'Demasiadas solicitudes' }, 429);
    const dia = hoyBogota();
    await pipeline([
      ['HINCRBY', `${P}conteo:${dia}`, conNegocio ? `${b.evento}:${b.id}` : b.evento, 1],
      ['PFADD', `${P}visitantes:${dia}`, b.dispositivo],
      ['PFADD', `${P}visitantes`, b.dispositivo],
      ['SADD', `${P}dias`, dia],
    ]);
    return new Response(null, { status: 204 });
  } catch (e) {
    console.error('evento', e);
    return json({ error: 'No se pudo registrar' }, 502);
  }
}
