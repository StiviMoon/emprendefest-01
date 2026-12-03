"""Pone cada archivo que subieron en el formulario (fotos o logos) con el emprendimiento que lo envió.

Uso:
  python3 scripts/emparejar-archivos-drive.py fotos "Respuestas.xlsx" "carpeta-de-drive.zip"
  python3 scripts/emparejar-archivos-drive.py logos "Respuestas.xlsx" "carpeta-de-drive.zip"
  Luego:  npm run imagenes

El .zip es la carpeta "(File responses)" de Google Drive descargada tal cual (fotos y logos vienen en
carpetas distintas). Drive nombra cada archivo "<nombre original> - <quien lo subió>", sin el negocio,
así que se emparejan por la hora: cada persona sube sus archivos y envía el formulario segundos
después. A cada respuesta le toca la ráfaga de archivos de una misma persona que termina justo antes
de enviarla (máximo 2 minutos) y con la misma cantidad de archivos que la respuesta dice haber subido.

Usa solo la respuesta que el importador conservó para cada negocio (referencias-drive.json, que crea
`npm run importar`). Deja los archivos en imagenes-originales/ como <id>-1.jpg, <id>-2.jpg… o
<id>-logo.jpg. Las fotos de iPhone (.heic) se pasan a .jpg con `sips` (viene con macOS).
Necesita: pip install openpyxl
"""
import collections, datetime, json, pathlib, re, subprocess, sys, zipfile

if len(sys.argv) != 4 or sys.argv[1] not in ('fotos', 'logos'):
    sys.exit(__doc__)
tipo, xlsx, zpath = sys.argv[1:]
COL = 7 if tipo == 'fotos' else 5            # columna del formulario con los enlaces de Drive
ROOT = pathlib.Path(__file__).resolve().parent.parent
DEST = ROOT / 'imagenes-originales'
REFS = ROOT / 'referencias-drive.json'
if not REFS.exists():
    sys.exit('Falta referencias-drive.json: corre primero  npm run importar -- "Respuestas.xlsx"')

import openpyxl
filas = [r for r in list(openpyxl.load_workbook(xlsx, read_only=True).worksheets[0].iter_rows(values_only=True))[1:] if any(r)]
drive_ids = lambda s: re.findall(r'id=([\w-]+)', str(s or ''))
cuantos = [len(drive_ids(r[COL])) for r in filas]

zf = zipfile.ZipFile(zpath)
archivos = []
for i in zf.infolist():
    if i.is_dir(): continue
    nombre = i.filename.split('/')[-1]
    m = re.match(r'(.*) - (.+?)(\(\d+\))?\.(\w+)$', nombre)
    archivos.append({'zip': i.filename, 't': datetime.datetime(*i.date_time), 'quien': m.group(2).strip() if m else nombre})

# Ráfagas: archivos de la misma persona con menos de 60 s entre uno y otro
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
    return por_fila, usadas

# La hora del .zip puede venir en otra zona horaria: se prueba el desfase que más respuestas empareja
desfase = max(range(-12, 13), key=lambda h: len(emparejar(h)[0]))
por_fila, usadas = emparejar(desfase)

refs = json.loads(REFS.read_text(encoding='utf-8'))
clave = 'driveFotos' if tipo == 'fotos' else 'driveLogo'
fila_de = {tuple(drive_ids(r[COL])[:1] if tipo == 'logos' else drive_ids(r[COL])): k for k, r in enumerate(filas)}
DEST.mkdir(exist_ok=True)
hechos, sin_archivos = 0, []
for eid, ref in refs.items():
    ids_ref = ref.get(clave) or []
    k = fila_de.get(tuple(ids_ref if isinstance(ids_ref, list) else [ids_ref]))
    if k is None or k not in por_fila: sin_archivos.append(eid); continue
    for n, a in enumerate(por_fila[k], 1):
        if tipo == 'logos' and n > 1: break
        ext = a['zip'].rsplit('.', 1)[1].lower()
        base = f'{eid}-logo' if tipo == 'logos' else f'{eid}-{n}'
        destino = DEST / f'{base}.{ext}'
        destino.write_bytes(zf.read(a['zip']))
        if ext == 'heic':
            subprocess.run(['sips', '-s', 'format', 'jpeg', str(destino), '--out', str(DEST / f'{base}.jpg')], check=True, capture_output=True)
            destino.unlink()
        hechos += 1

print(json.dumps({
    'respuestas': len(filas), 'emparejadas': len(por_fila), 'desfase_horas': desfase,
    'archivos_copiados': hechos,
    'negocios_sin_archivos': sin_archivos,
    'respuestas_sin_archivos_en_el_zip': [str(filas[k][1]).strip() for k in range(len(filas)) if k not in por_fila],
    'subidos_sin_enviar_el_formulario': [f"{r['quien']} ({len(r['archivos'])})" for i, r in enumerate(rafagas) if i not in usadas],
}, ensure_ascii=False, indent=1))
print(f'Listo: {DEST}. Revisa unas cuantas a ojo y luego corre  npm run imagenes')
