import { json, leerJSON, dentroDelLimite } from './_lib/comun.js';
import { disponible } from './_lib/redis.js';

export async function POST(request) {
  const { SORTEO_SCRIPT_URL: url, SORTEO_SCRIPT_TOKEN: token } = process.env;
  if (!url || !token) return json({ ok:false }, 503);
  const b = await leerJSON(request, 2048);
  const nombre = typeof b?.nombre === 'string' && b.nombre.trim();
  const celular = typeof b?.celular === 'string' && b.celular.replace(/[ ()-]/g, '');
  const correo = typeof b?.correo === 'string' ? b.correo.trim() : '';
  if (!nombre || nombre.length > 100 || !/^\+?\d{7,15}$/.test(celular) ||
      (typeof b.edad !== 'string' && typeof b.edad !== 'number') || !/^[1-9]\d{0,2}$/.test(b.edad) || +b.edad < 1 || +b.edad > 120 ||
      correo.length > 254 || (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) ||
      !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(b.solicitud)) return json({ ok:false }, 400);
  try {
    if (disponible() && !await dentroDelLimite(request,'sorteo',30)) return json({ ok:false },429);
    const r = await fetch(url, { method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ token, solicitud:b.solicitud, nombre, celular, edad:+b.edad, correo }), signal:AbortSignal.timeout(8500) });
    if (r.ok && (await r.json()).ok === true) return json({ ok:true });
  } catch {
    // El navegador reintenta con el mismo identificador ante una respuesta perdida.
  }
  return json({ ok:false },503);
}
