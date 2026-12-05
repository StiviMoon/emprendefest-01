// La franja libre incluye el pasillo entre ambas filas y deja espacio alrededor
// de los techos para que una fachada cercana no tape el puesto en la vista inclinada.
import { TENTS, STAGE, STAGE_D, STAGE_W, TENT_D, TENT_W, PATH_W, inPoly, segDist } from './geo.js';
import { EDIFICIOS } from './ciudad.js';

const margen = 6;
const zonas = TENTS.map(t => ({
  centro:[t.c.x, t.c.z],
  radio:Math.hypot(TENT_W / 2, TENT_D / 2 + PATH_W / 2) + margen,
}));
zonas.push({ centro:[STAGE.pos.x, STAGE.pos.z], radio:Math.hypot(STAGE_D, STAGE_W) / 2 + margen });

export function invadeRecinto(huella) {
  const xs = huella.map(p => p[0]), zs = huella.map(p => p[1]);
  const oeste = Math.min(...xs), este = Math.max(...xs), sur = Math.min(...zs), norte = Math.max(...zs);
  return zonas.some(({ centro, radio }) => {
    const [x, z] = centro;
    if (x + radio < oeste || x - radio > este || z + radio < sur || z - radio > norte) return false;
    return inPoly(centro, huella) || huella.some((p, i) => segDist(centro, p, huella[(i + 1) % huella.length]) <= radio);
  });
}

export const edificiosDelMapa = EDIFICIOS.filter(e => !invadeRecinto(e.pts));

export function torreEnRecinto(t) {
  const c = Math.cos(t.rot), s = Math.sin(t.rot);
  return invadeRecinto([[-1,-1], [1,-1], [1,1], [-1,1]].map(([a,b]) => [
    t.x + a * t.len / 2 * c + b * t.wid / 2 * s,
    t.z - a * t.len / 2 * s + b * t.wid / 2 * c,
  ]));
}
