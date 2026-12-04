// Utilidades compartidas por las funciones de /api.
import { createHash } from 'node:crypto';
import data from '../../src/data/emprendimientos.json' with { type: 'json' };
import { pipeline } from './redis.js';

export const P = 'feria:';                          // prefijo de todas las claves
export const IDS = new Set(data.map(d => d.id));
export const NOMBRES = Object.fromEntries(data.map(d => [d.id, d.name]));

export const DISPOSITIVO = /^[a-z0-9-]{8,64}$/;     // id aleatorio que genera cada celular

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}

/** Lee el cuerpo como JSON sin pasar de `max` bytes. Acepta text/plain (sendBeacon). */
export async function leerJSON(request, max = 1024) {
  const txt = await request.text();
  if (txt.length > max) return null;
  try { const v = JSON.parse(txt); return v && typeof v === 'object' ? v : null; } catch { return null; }
}

/** Día de la feria en Colombia, AAAA-MM-DD. */
export function hoyBogota(fecha = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(fecha);
}

/** Límite por IP y por minuto, contra inundaciones. La IP se guarda resumida (hash), nunca tal cual. */
export async function dentroDelLimite(request, tipo, max) {
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || request.headers.get('x-real-ip') || 'local';
  const huella = createHash('sha256').update(ip).digest('hex').slice(0, 16);
  const clave = `${P}lim:${tipo}:${huella}:${Math.floor(Date.now() / 60000)}`;
  const [n] = await pipeline([['INCR', clave], ['EXPIRE', clave, 120]]);
  return n <= max;
}
