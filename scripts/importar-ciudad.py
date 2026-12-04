"""Descarga las calles, edificios, suelo y comercios de Ciudad Guabinas y los deja en src/data/ciudad.json.

Uso:
  npm run ciudad            (python3 scripts/importar-ciudad.py)

Fuentes (el mapa muestra el crédito: no lo quites):
- Calles, parques, zonas industriales y edificios marcados a mano: OpenStreetMap (ODbL), API Overpass.
- Huellas de edificios: Microsoft Global ML Building Footprints (ODbL) y Google Open Buildings
  (CC BY 4.0 / ODbL), esta última a través de Overture Maps.
- Torres construidas después de 2023, la subestación y el parque solar: scripts/trazado-2025.osm, calcado sobre
  la imagen Esri World Imagery de marzo de 2025. Está listo para subir a OpenStreetMap (ver docs/ARQUITECTURA.md);
  cuando OSM ya tiene un edificio en ese sitio, se usa el de OSM y el calco se ignora.
- Cobertura del suelo (bosque, potrero, tierra): ESA WorldCover 2021, 10 m (CC BY 4.0).
- Comercios con nombre: Overture Maps Places (CDLA Permissive 2.0).

Overture se consulta con duckdb (una sola vez: queda en scripts/.cache/). Si no lo tienes:
  python3 -m venv scripts/.venv && scripts/.venv/bin/pip install duckdb
  scripts/.venv/bin/python scripts/importar-ciudad.py

Coordenadas de salida: metros desde el origen de src/data/zona.js (x = este, z = sur), con 0,1 m.
Las descargas se guardan en scripts/.cache/ (no se suben): bórrala para bajar datos nuevos.

El separador de la Carrera 20B, donde va la feria, son dos vías de un solo sentido de OSM
(CALZADA_OESTE y CALZADA_ESTE, por su id). Si OSM las cambia, el script se detiene y dice cuál falta.
"""
import gzip, io, json, math, pathlib, struct, sys, time, urllib.parse, urllib.request, zlib
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / 'scripts' / '.cache'
OUT = ROOT / 'src' / 'data' / 'ciudad.json'
TRAZADO = ROOT / 'scripts' / 'trazado-2025.osm'
CONJUNTOS = ROOT / 'src' / 'data' / 'conjuntos.json'

LAT0, LON0 = 3.5565539, -76.5025484          # mismo origen que src/data/zona.js
M_LAT = 110574.0
M_LON = 111320.0 * math.cos(math.radians(LAT0))
# Caja (sur, oeste, norte, este): los conjuntos más ~600 m alrededor, para que al alejar no se vea vacío
BBOX = (3.5475, -76.5155, 3.5730, -76.4935)
MS_QUADKEY = '032232031'                      # baldosa de Microsoft que cubre Yumbo (nivel 9)
OVERTURE = '2026-11-18.0'                     # versión de Overture Maps
WORLDCOVER = ('https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/'
              'ESA_WorldCover_10m_2021_v200_N03W078_Map.tif')
PASO_SUELO = 10                               # metros por celda del suelo

CALZADA_OESTE = [1477023042]                                    # Carrera 20B, sentido sur → norte
CALZADA_ESTE = [1175766727, 1385690199, 1385690198, 755861561]  # Carrera 20B, sentido norte → sur

# Ancho de calzada (m) y tipo por clase de vía de OSM; las demás (andenes, senderos) no se dibujan
VIAS = {
    'primary': (11, 'principal'), 'primary_link': (7, 'principal'),
    'secondary': (9, 'principal'), 'secondary_link': (7, 'principal'),
    'tertiary': (8, 'secundaria'), 'tertiary_link': (6, 'secundaria'),
    'unclassified': (7, 'secundaria'), 'residential': (7, 'secundaria'), 'living_street': (6, 'secundaria'),
    'service': (4.5, 'privada'),
}
# Solo parques y canchas: los polígonos de monte (natural=scrub, meadow) de OSM son anteriores a varios
# conjuntos (cubren Cocora, Barú y Guatapé, que ya están construidos). El monte sale de WorldCover.
VERDES = {('leisure', 'park'), ('leisure', 'pitch'), ('leisure', 'garden'), ('leisure', 'playground'),
          ('landuse', 'grass'), ('landuse', 'recreation_ground')}
# Clases de ESA WorldCover → letra en ciudad.json (suelo.d)
SUELO = {10: 'b', 20: 'm', 30: 'p', 40: 'c', 50: 'u', 60: 't', 80: 'a', 90: 'h', 95: 'h'}


def a_metros(lat, lon):
    return [round((lon - LON0) * M_LON, 1), round((LAT0 - lat) * M_LAT, 1)]


def descargar(url, destino, datos=None, intentos=6):
    """Descarga con reintentos (Overpass suele estar saturado). Devuelve los bytes guardados."""
    if destino.exists():
        return destino.read_bytes()
    espera = 20
    for k in range(intentos):
        try:
            req = urllib.request.Request(url, data=datos, headers={'User-Agent': 'feria-guabinas-mapa'})
            with urllib.request.urlopen(req, timeout=240) as r:
                cuerpo = r.read()
            if datos and not cuerpo.lstrip().startswith(b'{'):
                raise ValueError('Overpass respondió algo que no es JSON (servidor ocupado)')
            CACHE.mkdir(parents=True, exist_ok=True)
            destino.write_bytes(cuerpo)
            return cuerpo
        except (OSError, ValueError) as e:
            print(f'  intento {k + 1} de {intentos} falló ({e}); reintento en {espera} s')
            time.sleep(espera)
            espera *= 2
    sys.exit(f'No se pudo descargar {url}. Revisa la conexión y vuelve a correr el script.')


def osm():
    s, w, n, e = BBOX
    caja = f'({s},{w},{n},{e})'
    q = (f'[out:json][timeout:180];(way{caja}["highway"];way{caja}["leisure"];way{caja}["landuse"];'
         f'way{caja}["natural"];way{caja}["building"];way{caja}["power"];);out geom tags;')
    print('OpenStreetMap: calles, zonas y edificios…')
    cuerpo = descargar('https://overpass-api.de/api/interpreter', CACHE / 'osm.json',
                       datos=urllib.parse.urlencode({'data': q}).encode())
    return json.loads(cuerpo)['elements']


def microsoft():
    print('Microsoft: huellas de edificios…')
    lista = descargar('https://minedbuildings.z5.web.core.windows.net/global-buildings/dataset-links.csv',
                      CACHE / 'ms-enlaces.csv').decode()
    url = next((l.split(',')[2] for l in lista.splitlines() if l.startswith(f'Colombia,{MS_QUADKEY},')), None)
    if not url:
        sys.exit(f'Microsoft ya no publica la baldosa {MS_QUADKEY} de Colombia: revisa ms-enlaces.csv.')
    crudo = descargar(url, CACHE / f'ms-{MS_QUADKEY}.csv.gz')
    s, w, n, e = BBOX
    out = []
    with gzip.open(io.BytesIO(crudo), 'rt') as f:
        for linea in f:
            if not linea.lstrip().startswith('{'):
                continue
            anillo = json.loads(linea)['geometry']['coordinates'][0]
            lon = sum(p[0] for p in anillo) / len(anillo)
            lat = sum(p[1] for p in anillo) / len(anillo)
            if s < lat < n and w < lon < e:
                out.append([a_metros(p[1], p[0]) for p in anillo[:-1]])
    return out


def overture():
    """Huellas de Google Open Buildings y comercios con nombre, de Overture Maps (con duckdb, una vez)."""
    destino = CACHE / f'overture-{OVERTURE}.json'
    if not destino.exists():
        try:
            import duckdb
        except ImportError:
            sys.exit('Falta duckdb para bajar Overture (Google Open Buildings y comercios). Instálalo así:\n'
                     '  python3 -m venv scripts/.venv && scripts/.venv/bin/pip install duckdb\n'
                     '  scripts/.venv/bin/python scripts/importar-ciudad.py')
        print('Overture: huellas de Google y comercios (tarda unos minutos)…')
        s, w, n, e = BBOX
        con = duckdb.connect()
        con.sql("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET s3_region='us-west-2';")
        caja = f'bbox.xmin<{e} AND bbox.xmax>{w} AND bbox.ymin<{n} AND bbox.ymax>{s}'
        base = f's3://overturemaps-us-west-2/release/{OVERTURE}'
        edif = con.sql(f"""SELECT ST_AsGeoJSON(geometry) FROM read_parquet('{base}/theme=buildings/type=building/*',
            hive_partitioning=1) WHERE {caja} AND sources[1].dataset = 'Google Open Buildings'""").fetchall()
        lug = con.sql(f"""SELECT names.primary, basic_category, confidence, addresses[1].freeform, ST_X(geometry), ST_Y(geometry)
            FROM read_parquet('{base}/theme=places/type=place/*', hive_partitioning=1) WHERE {caja}""").fetchall()
        CACHE.mkdir(parents=True, exist_ok=True)
        destino.write_text(json.dumps({'google': [json.loads(g[0]) for g in edif], 'lugares': lug}))
    datos = json.loads(destino.read_text())
    google = []
    for g in datos['google']:
        anillos = g['coordinates'] if g['type'] == 'Polygon' else g['coordinates'][0]
        google.append([a_metros(p[1], p[0]) for p in anillos[0][:-1]])
    return google, datos['lugares']


def trazado():
    """Polígonos de scripts/trazado-2025.osm (formato de JOSM) con sus etiquetas."""
    raiz = ET.parse(TRAZADO).getroot()
    nodos = {n.get('id'): a_metros(float(n.get('lat')), float(n.get('lon'))) for n in raiz.iter('node')}
    out = []
    for w in raiz.iter('way'):
        ids = [nd.get('ref') for nd in w.iter('nd')]
        tags = {tg.get('k'): tg.get('v') for tg in w.iter('tag')}
        out.append((tags, [nodos[i] for i in ids[:-1]]))
    return out


def worldcover():
    """Clase de suelo cada PASO_SUELO m, leyendo del GeoTIFF de ESA solo los bloques que tocan la caja."""
    def rango(a, n):
        return descargar_rango(WORLDCOVER, a, n)
    cab = rango(0, 65536)
    bo = '<' if cab[:2] == b'II' else '>'
    pos = struct.unpack(bo + 'I', cab[4:8])[0]
    n = struct.unpack(bo + 'H', cab[pos:pos + 2])[0]
    tags = {}
    for i in range(n):
        e = cab[pos + 2 + i * 12: pos + 14 + i * 12]
        tag, tipo, cnt = struct.unpack(bo + 'HHI', e[:8])
        tam = {3: 2, 4: 4, 12: 8, 16: 8}.get(tipo, 1) * cnt
        crudo = e[8:8 + tam] if tam <= 4 else rango(struct.unpack(bo + 'I', e[8:12])[0], tam)
        fmt = {3: 'H', 4: 'I', 12: 'd', 16: 'Q'}.get(tipo)
        if fmt:
            tags[tag] = struct.unpack(bo + fmt * cnt, crudo)
    ancho, bloque, inicio, largo = tags[256][0], tags[322][0], tags[324], tags[325]
    paso, (_, _, _, lon0, lat0, _) = tags[33550][0], tags[33922]
    por_fila = math.ceil(ancho / bloque)
    cache = {}

    def clase(lat, lon):
        c, f = int((lon - lon0) / paso), int((lat0 - lat) / paso)
        k = (f // bloque) * por_fila + c // bloque
        if k not in cache:
            cache[k] = zlib.decompress(rango(inicio[k], largo[k]))
        return cache[k][(f % bloque) * bloque + c % bloque]

    s, w, n, e = BBOX
    x0, z1 = a_metros(s, w)
    x1, z0 = a_metros(n, e)
    cols, filas = int((x1 - x0) // PASO_SUELO), int((z1 - z0) // PASO_SUELO)
    letras = []
    for j in range(filas):
        for i in range(cols):
            x, z = x0 + (i + .5) * PASO_SUELO, z0 + (j + .5) * PASO_SUELO
            letras.append(SUELO.get(clase(LAT0 - z / M_LAT, LON0 + x / M_LON), 'p'))
    rle, k = [], 0
    while k < len(letras):          # «b12p3»: 12 celdas de bosque y 3 de potrero
        m = k
        while m < len(letras) and letras[m] == letras[k]:
            m += 1
        rle.append(letras[k] + (str(m - k) if m - k > 1 else ''))
        k = m
    return {'x0': x0, 'z0': z0, 'paso': PASO_SUELO, 'ancho': cols, 'alto': filas, 'd': ''.join(rle)}


def descargar_rango(url, a, n):
    destino = CACHE / f'worldcover-{a}-{n}.bin'
    if destino.exists():
        return destino.read_bytes()
    for k in range(5):
        try:
            req = urllib.request.Request(url, headers={'Range': f'bytes={a}-{a + n - 1}', 'User-Agent': 'feria-guabinas-mapa'})
            with urllib.request.urlopen(req, timeout=90) as r:
                cuerpo = r.read()
            CACHE.mkdir(parents=True, exist_ok=True)
            destino.write_bytes(cuerpo)
            return cuerpo
        except OSError as e:
            print(f'  WorldCover: intento {k + 1} falló ({e}); reintento')
            time.sleep(5 * (k + 1))
    sys.exit('No se pudo bajar ESA WorldCover. Revisa la conexión y vuelve a correr el script.')


def simplificar(pts, tol=0.6):
    """Ramer–Douglas–Peucker: quita puntos que se desvían menos de tol metros."""
    if len(pts) < 3:
        return pts
    a, b = pts[0], pts[-1]
    dx, dz = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dz) or 1e-9
    k, dmax = 0, -1
    for i in range(1, len(pts) - 1):
        d = abs((pts[i][0] - a[0]) * dz - (pts[i][1] - a[1]) * dx) / L
        if d > dmax:
            k, dmax = i, d
    if dmax <= tol:
        return [a, b]
    return simplificar(pts[:k + 1], tol)[:-1] + simplificar(pts[k:], tol)


def simplificar_anillo(pol, tol=0.5):
    """Simplifica un polígono cerrado (sin repetir el primer punto): se parte en el vértice más lejano
    del primero, porque con los dos extremos iguales la recta de referencia mide cero."""
    k = max(range(len(pol)), key=lambda i: math.dist(pol[0], pol[i]))
    return simplificar(pol[:k + 1], tol)[:-1] + simplificar(pol[k:] + [pol[0]], tol)[:-1]


def densificar(pts, paso):
    """Agrega puntos cada `paso` metros (para que el recorte por caja no se coma tramos largos)."""
    out = [pts[0]]
    for a, b in zip(pts, pts[1:]):
        n = max(1, math.ceil(math.dist(a, b) / paso))
        out += [[round(a[0] + (b[0] - a[0]) * k / n, 1), round(a[1] + (b[1] - a[1]) * k / n, 1)] for k in range(1, n + 1)]
    return out


def simplificar_fijos(pts, fijos, tol=0.6):
    """Simplifica una vía sin quitar los cruces (puntos compartidos con otra vía): sin ellos la red
    de calles quedaría partida y la ruta a pie hasta la feria no encontraría camino."""
    out, ini = [pts[0]], 0
    for i in range(1, len(pts)):
        if i == len(pts) - 1 or tuple(pts[i]) in fijos:
            out += simplificar(pts[ini:i + 1], tol)[1:]
            ini = i
    return out


def recortar(pts, margen=150):
    """Tramos de la vía dentro de la caja (con margen en metros): las vías largas de OSM (la Calle 10
    sigue hasta Yumbo y Cali) se cortan donde salen del barrio."""
    s, w, n, e = BBOX
    x0, z1 = a_metros(s, w)
    x1, z0 = a_metros(n, e)
    dentro_ = lambda p: x0 - margen <= p[0] <= x1 + margen and z0 - margen <= p[1] <= z1 + margen
    tramos, cur = [], []
    for p in pts:
        if dentro_(p):
            cur.append(p)
        else:
            if len(cur) >= 2:
                tramos.append(cur)
            cur = []
    if len(cur) >= 2:
        tramos.append(cur)
    return tramos


def segmento(p, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    l2 = dx * dx + dz * dz
    k = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) if l2 else 0
    return math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dz)


def area(pol):
    return abs(sum(pol[i][0] * pol[i - 1][1] - pol[i - 1][0] * pol[i][1] for i in range(len(pol)))) / 2


def rectangulo(pol):
    """Rectángulo de área mínima que contiene el polígono: centro, giro (rad), largo y ancho."""
    mejor = None
    for i in range(len(pol)):
        a, b = pol[i - 1], pol[i]
        ang = math.atan2(b[1] - a[1], b[0] - a[0])
        c, s = math.cos(ang), math.sin(ang)
        us = [p[0] * c + p[1] * s for p in pol]
        vs = [-p[0] * s + p[1] * c for p in pol]
        L, W = max(us) - min(us), max(vs) - min(vs)
        if mejor is None or L * W < mejor[0]:
            um, vm = (max(us) + min(us)) / 2, (max(vs) + min(vs)) / 2
            mejor = (L * W, [round(um * c - vm * s, 1), round(um * s + vm * c, 1)], ang, L, W)
    _, centro, ang, L, W = mejor
    if W > L:                                    # el largo va siempre por el eje x de la torre
        ang, L, W = ang + math.pi / 2, W, L
    return centro, ang, L, W


def dentro(p, pol):
    c = False
    j = len(pol) - 1
    for i in range(len(pol)):
        (xi, zi), (xj, zj) = pol[i], pol[j]
        if (zi > p[1]) != (zj > p[1]) and p[0] < (xj - xi) * (p[1] - zi) / (zj - zi) + xi:
            c = not c
        j = i
    return c


def cadena(por_id, ids, nombre):
    pts = []
    for i in ids:
        if i not in por_id:
            sys.exit(f'OSM ya no tiene la vía {i} de la {nombre}: búscala en openstreetmap.org y '
                     'actualiza CALZADA_OESTE / CALZADA_ESTE en este script.')
        g = por_id[i]
        if pts and math.dist(pts[-1], g[0]) > 3:
            sys.exit(f'Las vías de la {nombre} no siguen una tras otra en {i}: revisa el orden de los ids.')
        pts += g[1:] if pts else g
    return pts


def caja_de(pol):
    xs, zs = [p[0] for p in pol], [p[1] for p in pol]
    return min(xs), min(zs), max(xs), max(zs)


class Capa:
    """Edificios ya aceptados, con índice por celdas de 40 m para saber si uno nuevo los pisa."""
    def __init__(self):
        self.celdas = {}

    def _claves(self, b):
        return [(i, j) for i in range(int(b[0] // 40), int(b[2] // 40) + 1) for j in range(int(b[1] // 40), int(b[3] // 40) + 1)]

    def agregar(self, pol):
        b = caja_de(pol)
        for k in self._claves(b):
            self.celdas.setdefault(k, []).append((b, pol))

    def pisa(self, pol, margen=3):
        """True si el centro del polígono, o un tercio de sus puntos, cae dentro de uno ya aceptado."""
        cx, cz = sum(p[0] for p in pol) / len(pol), sum(p[1] for p in pol) / len(pol)
        pruebas = [[cx, cz]] + pol
        cand = {id(x): x for k in self._claves(caja_de(pol)) for x in self.celdas.get(k, [])}.values()
        for b, otro in cand:
            if not (b[0] - margen < cx < b[2] + margen and b[1] - margen < cz < b[3] + margen) and \
                    not any(b[0] < p[0] < b[2] and b[1] < p[1] < b[3] for p in pol):
                continue
            if dentro([cx, cz], otro) or sum(dentro(p, otro) for p in pruebas) >= len(pruebas) / 3:
                return True
        return False


def torres_de(pol, A):
    """Una huella de torre (o fila de torres pegadas) → rectángulos de ~40 m como máximo."""
    centro, ang, L, W = rectangulo(pol)
    n = max(1, round(L / 40)) if L > 52 else 1
    out = []
    for k in range(n):
        f = (k + .5) / n - .5
        c = [round(centro[0] + math.cos(ang) * f * L, 1), round(centro[1] + math.sin(ang) * f * L, 1)]
        out.append([c[0], c[1], round(ang, 4), round(L / n, 1), round(W, 1)])
    return out


def main():
    elementos = osm()
    huellas_ms = microsoft()
    google, lugares = overture()
    calcado = trazado()
    suelo = worldcover()
    conjuntos = [a_metros(c['lat'], c['lon']) for c in json.loads(CONJUNTOS.read_text())]

    por_id, calles, verdes, industria = {}, [], [], []
    usos, osm_edif, solar, subestacion, paneles, lineas = {}, [], [], [], [], []
    for el in elementos:
        if 'highway' in el.get('tags', {}) and el.get('geometry'):
            for k, p in enumerate(el['geometry']):
                q = tuple(a_metros(p['lat'], p['lon']))
                usos[q] = usos.get(q, 0) + (2 if k in (0, len(el['geometry']) - 1) else 1)
    fijos = {q for q, n in usos.items() if n >= 2}
    for el in elementos:
        t, geo = el.get('tags', {}), el.get('geometry')
        if not geo:
            continue
        pts = [a_metros(p['lat'], p['lon']) for p in geo]
        cerrado = pts[0] == pts[-1]
        if 'highway' in t:
            por_id[el['id']] = pts
            clase = t['highway']
            if clase not in VIAS or t.get('service') in ('parking_aisle', 'drive-through') or t.get('area') == 'yes':
                continue
            ancho, tipo = VIAS[clase]
            if t.get('oneway') == 'yes' and tipo != 'privada':
                ancho = min(ancho, 7)
            for tramo in recortar(densificar(pts, 20)):
                calles.append({'id': el['id'], 'n': t.get('name', ''), 't': tipo, 'w': ancho, 'p': simplificar_fijos(tramo, fijos)})
        elif 'building' in t and cerrado:
            osm_edif.append((t, pts[:-1]))
        elif t.get('power') == 'plant' and t.get('plant:source') == 'solar' and cerrado:
            solar.append(simplificar_anillo(pts[:-1], 0.8))
        elif t.get('power') in ('line', 'minor_line'):
            for tramo in recortar(pts, 0):      # cada punto de la línea es una torre de energía
                lineas.append(tramo)
        elif t.get('power') == 'generator' and t.get('generator:source') == 'solar' and cerrado:
            paneles.append(simplificar_anillo(pts[:-1], 0.8))
        elif t.get('power') == 'substation' and cerrado:
            subestacion.append(simplificar_anillo(pts[:-1], 0.8))
        elif any((k, t.get(k)) in VERDES for k in ('leisure', 'landuse', 'natural')) and cerrado:
            verdes.append(simplificar_anillo(pts[:-1], 0.8))
        elif t.get('landuse') in ('industrial', 'commercial') and cerrado:
            industria.append(simplificar_anillo(pts[:-1], 0.8))

    oeste = cadena(por_id, CALZADA_OESTE, 'Carrera 20B (calzada oeste)')
    este = cadena(por_id, CALZADA_ESTE, 'Carrera 20B (calzada este)')
    # En Ciudad Guabinas las dos calzadas del separador se conocen como Carrera 20B (OSM dice «Carrera 20»)
    separador = set(CALZADA_OESTE + CALZADA_ESTE)
    for c in calles:
        if c['id'] in separador:
            c['n'], c['t'], c['sep'] = 'Carrera 20B', 'principal', 1
        del c['id']

    # Lo calcado en 2025 que OSM aún no tiene (parque solar, subestación, torres)
    capa = Capa()
    for _, pol in osm_edif:
        capa.agregar(pol)
    trazado_edif = []
    for tags, pol in calcado:
        if tags.get('power') == 'plant':
            if not solar:
                solar.append(pol)
        elif tags.get('power') == 'generator':
            if not any(dentro(z[0], pol) for z in paneles):    # OSM ya trae las filas: el calco no hace falta
                paneles.append(pol)
        elif tags.get('power') == 'substation':
            if not subestacion:
                subestacion.append(pol)
        elif not capa.pisa(pol):
            trazado_edif.append((tags, pol))
    for _, pol in trazado_edif:
        capa.agregar(pol)

    # Prioridad: OSM > calcado > Microsoft > Google (el de menos prioridad se descarta si pisa a otro)
    fuentes = [(t, p, 'osm') for t, p in osm_edif] + [(t, p, 'trazado') for t, p in trazado_edif]
    for pol in huellas_ms:
        if not capa.pisa(pol):
            capa.agregar(pol)
            fuentes.append(({}, pol, 'ms'))
    for pol in google:
        if area(pol) >= 30 and not capa.pisa(pol):
            capa.agregar(pol)
            fuentes.append(({}, pol, 'google'))

    # Filas de paneles: las de OSM van como rectángulos (centro, giro, largo, ancho); un área grande sin filas
    # mapeadas (el calco) se llena de filas en el 3D
    filas, areas_paneles = [], []
    for pol in paneles:
        if area(pol) < 2500:
            c, ang, L, W = rectangulo(pol)
            filas.append([c[0], c[1], round(ang, 3), round(L, 1), round(W, 1)])
        else:
            areas_paneles.append(pol)
    cerca_conjunto = lambda c: any(math.dist(c, q) < 320 for q in conjuntos)
    # Junto a la subestación o el parque solar no hay torres: lo que hay son casetas de control y bodegas
    def en_zona_energia(c):
        for z in solar + subestacion:
            if dentro(c, z) or min(math.dist(c, z[i]) for i in range(len(z))) < 60 or \
                    any(segmento(c, z[i - 1], z[i]) < 40 for i in range(len(z))):
                return True
        return False
    edificios = []
    for tags, pol, fuente in fuentes:
        pol = simplificar_anillo(pol)
        if len(pol) < 3:
            continue
        A = area(pol)
        if A < 25:
            continue
        cx = sum(p[0] for p in pol) / len(pol)
        cz = sum(p[1] for p in pol) / len(pol)
        centro, ang, L, W = rectangulo(pol)
        b = tags.get('building')
        if any(dentro([cx, cz], z) for z in solar) and b not in ('apartments', 'residential', 'house'):
            if filas:                            # OSM ya trae las filas de paneles: la huella automática sobra
                continue
            tipo = 'panel'                       # filas de paneles: las huellas automáticas las toman por bodegas
        elif b == 'construction':
            tipo = 'obra'
        elif b in ('apartments', 'residential'):
            tipo = 'torre'
        elif b in ('industrial', 'warehouse', 'factory', 'commercial', 'retail') or \
                any(dentro([cx, cz], z) for z in industria) or (A >= 600 and W > 24) or A >= 3000:
            tipo = 'bodega'
        # Torre de Guabinas: 9-24 m de fondo y desde 18 m de largo, cerca de un conjunto. Las filas de torres
        # pegadas (hasta 160 m) también son torres: se parten en tramos de ~40 m.
        elif A >= 260 and 9 <= W <= 24 and 18 <= L <= 160 and A / (L * W) > .6 and cerca_conjunto([cx, cz]) \
                and not en_zona_energia([cx, cz]):
            tipo = 'torre'
        elif A >= 600:
            tipo = 'bodega'
        else:
            tipo = 'casa'
        if tipo in ('torre', 'obra'):
            for r in torres_de(pol, A):
                edificios.append({'k': tipo, 'p': pol, 'r': r, 's': fuente})
                pol = None                     # la huella se dibuja una vez (en 2D); el 3D usa los rectángulos
        else:
            edificios.append({'k': tipo, 'p': pol, 's': fuente})
    for e in edificios:
        if e['p'] is None:
            del e['p']

    # Comercios con nombre y ubicación razonable (Overture da muchos con la dirección mal puesta)
    comercios = []
    for nombre, cat, conf, dire, lon, lat in lugares:
        if not nombre or (conf or 0) < .5:
            continue
        x, z = a_metros(lat, lon)
        comercios.append({'n': nombre.strip(), 'c': cat or '', 'x': x, 'z': z, 'dir': (dire or '').strip()})

    datos = {
        'fuente': ('OpenStreetMap (ODbL), Microsoft Global ML Building Footprints (ODbL), Google Open Buildings '
                   '(CC BY 4.0) vía Overture Maps, ESA WorldCover 2021 (CC BY 4.0), Overture Places (CDLA Permissive 2.0), '
                   'y calco propio sobre Esri World Imagery 2025 (scripts/trazado-2025.osm)'),
        'importado': time.strftime('%Y-%m-%d'),
        'origen': [LAT0, LON0],
        'separador': {'oeste': oeste, 'este': este},
        'calles': calles, 'verdes': verdes, 'industria': industria,
        'solar': solar, 'filas_paneles': filas, 'paneles': areas_paneles, 'subestacion': subestacion,
        'lineas': lineas, 'edificios': edificios, 'comercios': comercios, 'suelo': suelo,
    }
    OUT.write_text(json.dumps(datos, ensure_ascii=False, separators=(',', ':')))
    n = {k: sum(1 for e in edificios if e['k'] == k) for k in ('torre', 'obra', 'casa', 'bodega', 'panel')}
    f = {k: sum(1 for e in edificios if e['s'] == k) for k in ('osm', 'trazado', 'ms', 'google')}
    print(f'Listo: {len(calles)} calles, {len(verdes)} zonas verdes, {len(industria)} industriales, '
          f'{n["torre"]} torres, {n["obra"]} en obra, {n["casa"]} casas, {n["bodega"]} bodegas, {n["panel"]} paneles, '
          f'{len(filas)} filas de paneles, {len(comercios)} comercios; por fuente {f} → {OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
