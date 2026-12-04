"""Pone cada archivo que subieron en el formulario (fotos o logos) con el emprendimiento que lo envió.

Uso:
  python3 scripts/emparejar-archivos-drive.py fotos "Respuestas.xlsx" "fotos.zip"
  python3 scripts/emparejar-archivos-drive.py logos "Respuestas.xlsx" "logos.zip" "fotos.zip"
  Luego:  npm run imagenes

El .zip es la carpeta "(File responses)" de Google Drive descargada tal cual (fotos y logos vienen en
carpetas distintas). Drive nombra cada archivo "<nombre original> - <quien lo subió>", sin el negocio,
así que se emparejan por la hora: cada persona sube sus archivos y envía el formulario segundos
después. A cada respuesta le toca la ráfaga de archivos de una misma persona que termina justo antes
de enviarla (máximo 2 minutos) y con la misma cantidad de archivos que la respuesta dice haber subido.

Los LOGOS no se pueden emparejar solo por la hora: el logo se sube al principio del formulario,
minutos antes de enviarlo, y dos personas que se inscriben a la vez se cruzan (pasó). Por eso usan
el nombre de quien subió las fotos de esa respuesta: el logo es el archivo de esa misma persona
subido antes de enviar (o, si lo reemplazaron en Drive, el único que tenga).

Usa solo la respuesta que el importador conservó para cada negocio (referencias-drive.json, que crea
`npm run importar`). Deja los archivos en imagenes-originales/ como <id>-1.jpg, <id>-2.jpg… o
<id>-logo.jpg. Las fotos de iPhone (.heic) se pasan a .jpg y los logos en .pdf a .png con `sips` (viene con macOS).
Necesita: pip install openpyxl
"""
import collections, datetime, json, pathlib, re, subprocess, sys, zipfile

if not ((len(sys.argv) == 4 and sys.argv[1] == 'fotos') or (len(sys.argv) == 5 and sys.argv[1] == 'logos')):
    sys.exit(__doc__)
tipo, xlsx, zpath = sys.argv[1:4]
ROOT = pathlib.Path(__file__).resolve().parent.parent
DEST = ROOT / 'imagenes-originales'
REFS = ROOT / 'referencias-drive.json'
if not REFS.exists():
    sys.exit('Falta referencias-drive.json: corre primero  npm run importar -- "Respuestas.xlsx"')

import openpyxl
filas = [r for r in list(openpyxl.load_workbook(xlsx, read_only=True).worksheets[0].iter_rows(values_only=True))[1:] if any(r)]
drive_ids = lambda s: re.findall(r'id=([\w-]+)', str(s or ''))
COL_LOGO, COL_FOTOS = 5, 7                   # columnas del formulario con los enlaces de Drive

def cargar(zpath):
    zf = zipfile.ZipFile(zpath)
    archivos = []
    for i in zf.infolist():
        if i.is_dir(): continue
        nombre = i.filename.split('/')[-1]
        m = re.match(r'(.*) - (.+?)(\(\d+\))?\.(\w+)$', nombre)
        archivos.append({'zip': i.filename, 't': datetime.datetime(*i.date_time), 'quien': m.group(2).strip() if m else nombre})
    return zf, archivos

def por_hora(archivos, col):
    """Fotos: cada respuesta recibe la ráfaga (misma persona, < 60 s entre archivos) que termina justo antes."""
    cuantos = [len(drive_ids(r[col])) for r in filas]
    rafagas = []
    for a in sorted(archivos, key=lambda a: (a['quien'], a['t'])):
        r = rafagas[-1] if rafagas else None
        if r and r['quien'] == a['quien'] and (a['t'] - r['fin']).total_seconds() <= 60: r['archivos'].append(a); r['fin'] = a['t']
        else: rafagas.append({'quien': a['quien'], 'fin': a['t'], 'archivos': [a]})
    def emparejar(desfase_h):
        usadas, por_fila = set(), {}
        for k in sorted(range(len(filas)), key=lambda k: filas[k][0]):
            cand = sorted(((filas[k][0] - r['fin'] - datetime.timedelta(hours=desfase_h)).total_seconds(), i)
                          for i, r in enumerate(rafagas) if i not in usadas and len(r['archivos']) == cuantos[k])
            cand = [(d, i) for d, i in cand if -5 <= d <= 120]
            if cand: usadas.add(cand[0][1]); por_fila[k] = sorted(rafagas[cand[0][1]]['archivos'], key=lambda a: (a['t'], a['zip']))
        return por_fila
    # La hora del .zip puede venir en otra zona horaria: se prueba el desfase que más respuestas empareja
    desfase = max(range(-12, 13), key=lambda h: len(emparejar(h)))
    return emparejar(desfase), desfase

zf, archivos = cargar(zpath)
if tipo == 'fotos':
    por_fila, desfase = por_hora(archivos, COL_FOTOS)
else:
    _, fotos = cargar(sys.argv[4])
    fotos_por_fila, desfase = por_hora(fotos, COL_FOTOS)
    dt = datetime.timedelta(hours=desfase)
    libres, por_fila = list(archivos), {}
    for k in sorted(range(len(filas)), key=lambda k: filas[k][0]):
        if not drive_ids(filas[k][COL_LOGO]) or k not in fotos_por_fila: continue
        quien = fotos_por_fila[k][0]['quien']
        suyos = [a for a in libres if a['quien'] == quien]
        antes = [a for a in suyos if a['t'] + dt <= filas[k][0] + datetime.timedelta(seconds=5)]
        elegido = max(antes, key=lambda a: a['t']) if antes else (min(suyos, key=lambda a: a['t']) if suyos else None)
        if elegido: libres.remove(elegido); por_fila[k] = [elegido]

refs = json.loads(REFS.read_text(encoding='utf-8'))
col = COL_FOTOS if tipo == 'fotos' else COL_LOGO
clave = 'driveFotos' if tipo == 'fotos' else 'driveLogo'
fila_de = {tuple(drive_ids(r[col])[:1] if tipo == 'logos' else drive_ids(r[col])): k for k, r in enumerate(filas)}
DEST.mkdir(exist_ok=True)
hechos, sin_archivos, usados = 0, [], set()
for eid, ref in refs.items():
    ids_ref = ref.get(clave) or []
    k = fila_de.get(tuple(ids_ref if isinstance(ids_ref, list) else [ids_ref]))
    if k is None or k not in por_fila: sin_archivos.append(eid); continue
    for n, a in enumerate(por_fila[k], 1):
        ext = a['zip'].rsplit('.', 1)[1].lower()
        base = f'{eid}-logo' if tipo == 'logos' else f'{eid}-{n}'
        for viejo in DEST.glob(f'{base}.*'): viejo.unlink()
        destino = DEST / f'{base}.{ext}'
        destino.write_bytes(zf.read(a['zip']))
        convertir = {'heic': 'jpeg', 'pdf': 'png'}.get(ext)
        if convertir:
            subprocess.run(['sips', '-s', 'format', convertir, str(destino), '--out', str(DEST / f"{base}.{'jpg' if convertir == 'jpeg' else 'png'}")], check=True, capture_output=True)
            destino.unlink()
        hechos += 1; usados.add(a['zip'])

print(json.dumps({
    'respuestas': len(filas), 'emparejadas': len(por_fila), 'desfase_horas': desfase,
    'archivos_copiados': hechos,
    'negocios_sin_archivos': sin_archivos,
    'respuestas_sin_archivos_en_el_zip': [str(filas[k][1]).strip() for k in range(len(filas)) if k not in por_fila and drive_ids(filas[k][col])],
    'archivos_sin_usar': sorted({a['quien'] for a in archivos if a['zip'] not in usados and not any(a['zip'] in [x['zip'] for x in v] for v in por_fila.values())}),
}, ensure_ascii=False, indent=1))
print(f'Listo: {DEST}. Revisa unas cuantas a ojo y luego corre  npm run imagenes')
