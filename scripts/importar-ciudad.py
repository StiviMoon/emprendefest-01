"""Descarga las calles y los edificios reales de Ciudad Guabinas y los deja en src/data/ciudad.json.

Uso:
  python3 scripts/importar-ciudad.py            (o: npm run ciudad)

Fuentes (las dos con licencia ODbL: el mapa muestra el crédito «© OpenStreetMap · Microsoft»):
- Calles, zonas verdes e industriales: OpenStreetMap (API Overpass).
- Huellas de edificios: Microsoft Global ML Building Footprints. Su imagen satelital es anterior a
  varios conjuntos nuevos: los que no salen ahí se dibujan con torres representativas (src/ciudad.js).

Coordenadas de salida: metros desde el origen de src/data/zona.js (x = este, z = sur), con 0,1 m.
Las descargas se guardan en scripts/.cache/ (no se suben): bórrala para bajar datos nuevos.

El separador de la Carrera 20B, donde va la feria, son dos vías de un solo sentido de OSM
(CALZADA_OESTE y CALZADA_ESTE, por su id). Si OSM las cambia, el script se detiene y dice cuál falta.
"""
import gzip, io, json, math, pathlib, sys, time, urllib.parse, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / 'scripts' / '.cache'
OUT = ROOT / 'src' / 'data' / 'ciudad.json'

LAT0, LON0 = 3.5565539, -76.5025484          # mismo origen que src/data/zona.js
M_LAT = 110574.0
M_LON = 111320.0 * math.cos(math.radians(LAT0))
# Caja de Ciudad Guabinas con margen (sur, oeste, norte, este): de Guatapé y Nuquí a Filandia y Tairona
BBOX = (3.5490, -76.5135, 3.5705, -76.4960)
MS_QUADKEY = '032232031'                      # baldosa de Microsoft que cubre Yumbo (nivel 9)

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
# conjuntos (cubren Cocora, Barú y Guatapé, que ya están construidos)
VERDES = {('leisure', 'park'), ('leisure', 'pitch'), ('leisure', 'garden'), ('leisure', 'playground'),
          ('landuse', 'grass'), ('landuse', 'recreation_ground')}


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
    q = (f'[out:json][timeout:120];(way{caja}["highway"];way{caja}["leisure"];way{caja}["landuse"];'
         f'way{caja}["natural"];);out geom;')
    print('OpenStreetMap: calles y zonas…')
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


def main():
    elementos = osm()
    huellas = microsoft()
    por_id, calles, verdes, industria = {}, [], [], []
    usos = {}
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
        elif any((k, t.get(k)) in VERDES for k in ('leisure', 'landuse', 'natural')) and pts[0] == pts[-1]:
            verdes.append(simplificar_anillo(pts[:-1], 0.8))
        elif t.get('landuse') in ('industrial', 'commercial') and pts[0] == pts[-1]:
            industria.append(simplificar_anillo(pts[:-1], 0.8))

    oeste = cadena(por_id, CALZADA_OESTE, 'Carrera 20B (calzada oeste)')
    este = cadena(por_id, CALZADA_ESTE, 'Carrera 20B (calzada este)')
    # En Ciudad Guabinas las dos calzadas del separador se conocen como Carrera 20B (OSM dice «Carrera 20»)
    separador = set(CALZADA_OESTE + CALZADA_ESTE)
    for c in calles:
        if c['id'] in separador:
            c['n'], c['t'], c['sep'] = 'Carrera 20B', 'principal', 1
        del c['id']

    # Edificios: torre (conjunto de apartamentos), bodega (zona industrial) o casa
    edificios = []
    for pol in huellas:
        pol = simplificar_anillo(pol)
        if len(pol) < 3:
            continue
        A = area(pol)
        if A < 25:
            continue
        cx = sum(p[0] for p in pol) / len(pol)
        cz = sum(p[1] for p in pol) / len(pol)
        centro, ang, L, W = rectangulo(pol)
        # Torre de Guabinas: 9-22 m de fondo y 18-75 m de largo. Lo más grande son naves industriales.
        if any(dentro([cx, cz], z) for z in industria) or (A >= 600 and (W > 22 or L > 75)):
            tipo = 'bodega'
        elif A >= 260 and 9 <= W <= 22 and 18 <= L <= 75 and A / (L * W) > .6:
            tipo = 'torre'
        else:
            tipo = 'casa'
        e = {'k': tipo, 'p': pol}
        if tipo == 'torre':
            e['r'] = [centro[0], centro[1], round(ang, 4), round(L, 1), round(W, 1)]
        edificios.append(e)

    datos = {
        'fuente': 'OpenStreetMap (ODbL) y Microsoft Global ML Building Footprints (ODbL)',
        'importado': time.strftime('%Y-%m-%d'),
        'origen': [LAT0, LON0],
        'separador': {'oeste': oeste, 'este': este},
        'calles': calles, 'verdes': verdes, 'industria': industria, 'edificios': edificios,
    }
    OUT.write_text(json.dumps(datos, ensure_ascii=False, separators=(',', ':')))
    n = {k: sum(1 for e in edificios if e['k'] == k) for k in ('torre', 'casa', 'bodega')}
    print(f'Listo: {len(calles)} calles, {len(verdes)} zonas verdes, {len(industria)} zonas industriales, '
          f'{n["torre"]} torres, {n["casa"]} casas, {n["bodega"]} bodegas → {OUT.relative_to(ROOT)} '
          f'({OUT.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
