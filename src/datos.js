// Emprendimientos: se leen de data/emprendimientos.json.
// La carpa, su lugar y el número de puesto salen de data/plano.js (si un negocio no está en el plano,
// queda en carpas al final, después de la 31).
import data from './data/emprendimientos.json';
import { PLANO } from './data/plano.js';
import { CATS } from './config.js';

const byId = new Map(data.map(d => [d.id, d]));
const used = new Set();
const MAX = 4;                                       // puestos por carpa

// Un puesto del plano → { shop } (inscrito), { reservado:'Nombre' } (aún sin inscribir) o { libre:true }
function puesto(v, donde) {
  if (!v) return { libre:true };
  if (v.startsWith('nuevo:')) return { reservado:v.slice(6).trim() };
  const d = byId.get(v);
  if (!d) { console.warn(`Plano (${donde}): no existe el negocio "${v}"; se deja el puesto reservado. Revisa el id en emprendimientos.json o escribe "nuevo:${v}".`); return { reservado:v }; }
  if (used.has(v)) { console.warn(`Plano (${donde}): "${d.name}" ya tiene puesto en otra carpa; aquí queda el puesto reservado.`); return { reservado:d.name }; }
  used.add(v); return { shop:d };
}
const carpa = (lista, lugar, num, label, max = MAX) => {
  const ids = lista || [];
  if (ids.length > max) console.warn(`Plano: la carpa ${label} tiene ${ids.length} puestos; caben ${max} como máximo.`);
  return { lugar, num, label, puestos:ids.slice(0, max).map(v => puesto(v, label)) };
};

// Orden de las carpas (también el orden de los números de puesto): derecha 1…, frente a la tarima,
// puesto independiente, izquierda, final y, después, los inscritos que no están en el plano
const der = PLANO.derecha || [], izq = PLANO.izquierda || [];
let n = 0;
const lista = [];
der.forEach(g => { n++; lista.push(carpa(g, 'derecha', n, `Carpa ${n}`)); });
if (PLANO.frente_tarima?.length) { n++; lista.push(carpa(PLANO.frente_tarima, 'frente', n, `Carpa ${n}`)); }
if (PLANO.independiente?.length) lista.push(carpa(PLANO.independiente, 'independiente', 'I', 'Puestos independientes'));
izq.forEach(g => { n++; lista.push(carpa(g, 'izquierda', n, `Carpa ${n}`)); });
if (PLANO.final?.length) { n++; lista.push(carpa(PLANO.final, 'final', n, `Carpa ${n}`)); }
if (PLANO.principal?.length) lista.push(carpa(PLANO.principal, 'principal', 'P', 'Carpa principal', 6));   // la tarima: le caben hasta 6
if (PLANO.independiente_derecha?.length) lista.push(carpa(PLANO.independiente_derecha, 'independiente_der', 'I', 'Puestos independientes'));
const missing = data.filter(d => !used.has(d.id));
if (missing.length) console.warn(`Plano: ${missing.length} negocio(s) inscritos sin carpa quedan al final (carpas ${n + 1} en adelante):`, missing.map(d => d.id).join(', '));
for (let i = 0; i < missing.length; i += 2) { n++; lista.push({ lugar:'extra', num:n, label:`Carpa ${n}`, puestos:missing.slice(i, i + 2).map(d => ({ shop:d })) }); }

let k = 0;
for (const c of lista) for (const p of c.puestos) if (p.shop) {
  const s = { social:{}, fotos:[], ...p.shop, num:++k };
  if (!CATS[s.cat]) { console.warn(`Categoría desconocida "${s.cat}" en ${s.id}; se usa "servicios".`); s.cat = 'servicios'; }
  if (!s.color) s.color = '#0f766e';
  p.shop = s;
}
// Carpas con sus puestos (inscritos, reservados o libres), en el orden de arriba
export const CARPAS = lista;
export const SHOPS = lista.flatMap(c => c.puestos.filter(p => p.shop).map(p => p.shop));
