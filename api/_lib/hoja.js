// Copia de las calificaciones en el Google Sheets del sorteo (pestaña «Calificaciones»).
// Usa el mismo Apps Script y el mismo secreto que la inscripción al sorteo (integraciones/sorteo).
// Redis sigue siendo la fuente de verdad: la hoja recibe los totales, no votos sueltos,
// así un visitante que cambia su voto no se cuenta dos veces.

export const hojaConfigurada = () => Boolean(process.env.SORTEO_SCRIPT_URL && process.env.SORTEO_SCRIPT_TOKEN);

/** filas: [{ id, nombre, s, n }]. Devuelve true si el script confirmó la escritura. */
export async function enviarCalificaciones(filas, espera = 3000) {
  const { SORTEO_SCRIPT_URL: url, SORTEO_SCRIPT_TOKEN: token } = process.env;
  if (!url || !token) throw new Error('SORTEO_SCRIPT_URL o SORTEO_SCRIPT_TOKEN sin configurar');
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, tipo: 'calificaciones', filas }),
    signal: AbortSignal.timeout(espera),
  });
  if (!r.ok) throw new Error(`Apps Script respondió ${r.status}`);
  const d = await r.json();
  if (d.ok !== true) throw new Error('Apps Script rechazó las calificaciones (token, acceso de la hoja o títulos)');
  return true;
}
