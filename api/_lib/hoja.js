// Conversación con el Apps Script del Google Sheets del sorteo (integraciones/sorteo).
// Ahí se guardan las inscripciones al sorteo y los votos de estrellas (pestañas «Votos» y «Calificaciones»).

export const hojaConfigurada = () => Boolean(process.env.SORTEO_SCRIPT_URL && process.env.SORTEO_SCRIPT_TOKEN);

/** Envía { tipo, … } al script con el secreto. Devuelve su respuesta si ok === true; si no, lanza. */
export async function llamarHoja(datos, espera = 8500) {
  const { SORTEO_SCRIPT_URL: url, SORTEO_SCRIPT_TOKEN: token } = process.env;
  if (!url || !token) throw new Error('SORTEO_SCRIPT_URL o SORTEO_SCRIPT_TOKEN sin configurar');
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...datos, token }),
    signal: AbortSignal.timeout(espera),
  });
  if (!r.ok) throw new Error(`Apps Script respondió ${r.status} a «${datos.tipo}»`);
  const d = await r.json();
  if (d.ok !== true) throw new Error(`Apps Script rechazó «${datos.tipo}» (token, acceso de la hoja, títulos o datos)`);
  return d;
}
