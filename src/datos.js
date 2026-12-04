// Emprendimientos: se leen de data/emprendimientos.json.
// La carpa y el número de puesto salen de data/plano.js (si un negocio no está en el plano, se agrega al final).
import data from './data/emprendimientos.json';
import { PLANO } from './data/plano.js';
import { CATS } from './config.js';

const byId = new Map(data.map(d => [d.id, d]));
const used = new Set();
const groups = [];
for (const ids of PLANO.carpas || []) {
  const g = [];
  for (const id of ids.slice(0, 3)) {
    if (!byId.has(id)) { console.warn(`Plano: no existe el negocio "${id}" (revisa el id en emprendimientos.json).`); continue; }
    if (used.has(id)) { console.warn(`Plano: "${id}" está en dos carpas; se deja en la primera.`); continue; }
    used.add(id); g.push(byId.get(id));
  }
  if (ids.length > 3) console.warn(`Plano: una carpa tiene ${ids.length} negocios; caben 3 como máximo.`);
  groups.push(g);
}
const missing = data.filter(d => !used.has(d.id));
if (missing.length && PLANO.carpas?.length) console.warn(`Plano: ${missing.length} negocio(s) sin carpa se agregan al final:`, missing.map(d => d.id).join(', '));
for (let i = 0; i < missing.length; i += 2) groups.push(missing.slice(i, i + 2));

let n = 0;
// Una lista por carpa, en el orden del plano (puede haber carpas vacías)
export const TENT_GROUPS = groups.map(g => g.map(d => {
  const s = { social:{}, fotos:[], ...d, num:++n };
  if (!CATS[s.cat]) { console.warn(`Categoría desconocida "${s.cat}" en ${s.id}; se usa "servicios".`); s.cat = 'servicios'; }
  if (!s.color) s.color = '#0f766e';
  return s;
}));
export const SHOPS = TENT_GROUPS.flat();
