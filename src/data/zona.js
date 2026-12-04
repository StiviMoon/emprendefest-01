// Origen del mapa y conversión entre metros y coordenadas GPS.
// x = metros hacia el este, z = metros hacia el sur, desde (LAT0, LON0), en el separador de la Carrera 20B.
// Las calles y edificios reales están en data/ciudad.json (scripts/importar-ciudad.py usa este mismo origen).

export const LAT0 = 3.5565539, LON0 = -76.5025484;
export const M_LAT = 110574, M_LON = 111320 * Math.cos(LAT0 * Math.PI / 180);
export const mToLatLon = (x, z) => [LAT0 - z / M_LAT, LON0 + x / M_LON];
export const latLonToM = (lat, lon) => [(lon - LON0) * M_LON, (LAT0 - lat) * M_LAT];
