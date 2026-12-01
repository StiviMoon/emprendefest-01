// Emprendimientos: se leen de data/emprendimientos.json.
// El orden del archivo define el número de puesto y la carpa (1 y 2 → carpa 1, 3 y 4 → carpa 2…).
import data from './data/emprendimientos.json';
import { CATS } from './config.js';

export const SHOPS = data.map((d, i) => {
  const s = { social:{}, fotos:[], ...d, num:i + 1 };
  if (!CATS[s.cat]) { console.warn(`Categoría desconocida "${s.cat}" en ${s.id}; se usa "servicios".`); s.cat = 'servicios'; }
  if (!s.color) s.color = '#0f766e';
  return s;
});
