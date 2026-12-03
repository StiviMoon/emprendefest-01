// Luz del mapa 3D según la hora real en Yumbo: el sol sale por el oriente, cruza alto (casi ecuador)
// y se pone detrás de la cordillera, con atardecer y noche. No depende del modo claro/oscuro de la app.
// Para ver otra hora: ?hora=17.5 en la dirección, o __feria.hora(17.5) en la consola (null = hora real).

const LAT = 3.58, LON = -76.49, TZ = -5;           // Ciudad Guabinas; Colombia no cambia de hora
const rad = Math.PI / 180;

// Hora local de Colombia (aunque el teléfono tenga otra zona horaria) y día del año
export function horaLocal(date = new Date()) {
  const d = new Date(date.getTime() + TZ * 3600e3);
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  return { h:d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600, doy:Math.floor((d.getTime() - start) / 864e5) + 1 };
}

// Posición del sol (fórmulas de la NOAA): elevación en grados y dirección hacia el sol en el mundo
// del mapa (x = oriente, y = arriba, z = sur).
export function sol(h, doy) {
  const g = 2 * Math.PI / 365 * (doy - 1 + (h - 12) / 24);
  const eot = 229.18 * (.000075 + .001868 * Math.cos(g) - .032077 * Math.sin(g) - .014615 * Math.cos(2 * g) - .040849 * Math.sin(2 * g));
  const decl = .006918 - .399912 * Math.cos(g) + .070257 * Math.sin(g) - .006758 * Math.cos(2 * g) + .000907 * Math.sin(2 * g) - .002697 * Math.cos(3 * g) + .00148 * Math.sin(3 * g);
  const ha = ((h * 60 + eot + 4 * LON - 60 * TZ) / 4 - 180) * rad, lat = LAT * rad;
  const elev = Math.asin(Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha));
  const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat) - Math.tan(decl) * Math.cos(lat)) + Math.PI;   // desde el norte, hacia el oriente
  return { elev:elev / rad, dir:[Math.sin(az) * Math.cos(elev), Math.sin(elev), -Math.cos(az) * Math.cos(elev)] };
}

// Colores de los materiales de día y de noche (el resto se mezcla entre los dos)
export const PALETA = {
  dia:   { ground:'#c3c6ae', grass:'#86ad5e', grass2:'#8fb766', asphalt:'#62676b', marks:'#ffffff', sidewalk:'#d9d7d0', curb:'#efeee9',
           paseo:'#cdb89c', facade:'#ffffff', roof:'#a7a9a4', hedge:'#4d7a39', mountain:'#78a06a', shade:'#ffffff', tent:'#ffffff' },
  noche: { ground:'#3d403d', grass:'#2a4430', grass2:'#2d4833', asphalt:'#2a2f33', marks:'#9aa0a4', sidewalk:'#4f5456', curb:'#5f6466',
           paseo:'#57504a', facade:'#6a7279', roof:'#3b3f42', hedge:'#1f3524', mountain:'#1b2b26', shade:'#7d8890', tent:'#e8ecef' },
};

// Momentos del día según la altura del sol (grados). mix: 0 = paleta de noche, 1 = de día.
// lights: ventanas, postes y carpas encendidas (0 a 1).
const K = [
  { e:-14, mix:0,   top:'#03070f', sky:'#172431', hemi:'#7d8fb0', gnd:'#2a2c26', hi:1.1,  sun:'#aabbe0', si:.55, lights:1 },
  { e:-6,  mix:.14, top:'#0c1832', sky:'#3b3e5c', hemi:'#7c86ae', gnd:'#2e2d2c', hi:1.15, sun:'#a9b2dc', si:.45, lights:1 },
  { e:-1.5,mix:.45, top:'#2a4a7e', sky:'#d98b6a', hemi:'#b6a8c4', gnd:'#5a4a40', hi:1.35, sun:'#ff9a5a', si:.6,  lights:.8 },
  { e:3,   mix:.72, top:'#4f7bb5', sky:'#f2b27a', hemi:'#e6cbb4', gnd:'#8a7a60', hi:1.55, sun:'#ffb070', si:1.2, lights:.3 },
  { e:12,  mix:.92, top:'#6a9bd0', sky:'#f0dcbf', hemi:'#e9e7e1', gnd:'#b8b29a', hi:1.75, sun:'#ffdcae', si:1.7, lights:0 },
  { e:30,  mix:1,   top:'#7eaedb', sky:'#dde8ee', hemi:'#e4eef8', gnd:'#c9c4ae', hi:1.85, sun:'#fff3df', si:1.9, lights:0 },
];
const MOON = (() => { const v = [-110, 210, 70], l = Math.hypot(...v); return v.map(x => x / l); })();   // de noche, luz suave desde el occidente

const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const mixHex = (a, b, t) => '#' + hex(a).map((x, i) => Math.round(x + (hex(b)[i] - x) * t).toString(16).padStart(2, '0')).join('');

// Estado de la luz para una hora (decimal, hora de Colombia). Devuelve colores listos para three.js.
export function luz(h, doy) {
  const s = sol(h, doy), e = s.elev;
  let i = 0; while (i < K.length - 2 && e > K[i + 1].e) i++;
  const a = K[i], b = K[i + 1], t = Math.min(1, Math.max(0, (e - a.e) / (b.e - a.e)));
  const L = {};
  for (const k of ['mix', 'hi', 'si', 'lights']) L[k] = a[k] + (b[k] - a[k]) * t;
  for (const k of ['top', 'sky', 'hemi', 'gnd', 'sun']) L[k] = mixHex(a[k], b[k], t);
  L.colors = Object.fromEntries(Object.keys(PALETA.dia).map(k => [k, mixHex(PALETA.noche[k], PALETA.dia[k], L.mix)]));
  // Dirección de la luz: el sol (nunca más bajo de 7°, para que las sombras no se vuelvan infinitas) y de noche la luna
  const up = Math.max(e, 7) * rad, flat = Math.hypot(s.dir[0], s.dir[2]) || 1;
  const sunDir = [s.dir[0] / flat * Math.cos(up), Math.sin(up), s.dir[2] / flat * Math.cos(up)];
  const k = Math.min(1, Math.max(0, (e + 4) / 4));                      // de -4° a 0°: pasa de luna a sol
  const d = sunDir.map((x, j) => MOON[j] + (x - MOON[j]) * k), dl = Math.hypot(...d);
  L.dir = d.map(x => x / dl);
  L.elev = e;
  return L;
}
