"""Optimiza los logos y fotos reales y los conecta con cada emprendimiento.

Uso:
  pip install pillow
  python3 scripts/optimizar-imagenes.py [carpeta]      (por defecto: imagenes-originales/)
  (o: npm run imagenes)

Pon en la carpeta las imágenes nombradas con el "id" del emprendimiento (está en
src/data/emprendimientos.json):
  humodelbarrio-logo.png     → logo (se recorta cuadrado, 400 × 400)
  humodelbarrio-1.jpg        → foto principal (portada de la vitrina)
  humodelbarrio-2.jpg …      → más fotos (galería), máximo 5
Formatos aceptados: .jpg, .jpeg, .png y .webp.

El script:
- reduce cada imagen y la guarda en public/img/emprendimientos/ como .jpg liviano;
- actualiza los campos "logo" y "fotos" del JSON para que el mapa las use;
- avisa si un archivo no corresponde a ningún id.
"""
import json, pathlib, re, sys

try:
    from PIL import Image, ImageOps
except ImportError:
    sys.exit('Falta Pillow. Instálalo con:  pip install pillow')

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'imagenes-originales'
OUT = ROOT / 'public' / 'img' / 'emprendimientos'
DATA = ROOT / 'src' / 'data' / 'emprendimientos.json'
LOGO = 400          # px (cuadrado)
FOTO = 1400         # px (lado mayor)

if not SRC.is_dir():
    sys.exit(f'No existe la carpeta {SRC}. Créala y pon ahí las imágenes (ver instrucciones arriba).')
OUT.mkdir(parents=True, exist_ok=True)
data = json.loads(DATA.read_text(encoding='utf-8'))
por_id = {x['id']: x for x in data}
fotos_nuevas, logos, sin_id = {}, 0, []

def guardar(img, dest):
    img = ImageOps.exif_transpose(img)
    if img.mode in ('RGBA', 'LA', 'P'):
        fondo = Image.new('RGB', img.size, (255, 255, 255))
        img = img.convert('RGBA'); fondo.paste(img, mask=img.split()[-1]); img = fondo
    img.convert('RGB').save(dest, 'JPEG', quality=82, optimize=True, progressive=True)

for f in sorted(SRC.iterdir()):
    m = re.fullmatch(r'(.+)-(logo|\d+)\.(jpe?g|png|webp)', f.name, re.I)
    if not m:
        continue
    eid, kind = m.group(1).lower(), m.group(2).lower()
    if eid not in por_id:
        sin_id.append(f.name); continue
    img = Image.open(f)
    if kind == 'logo':
        guardar(ImageOps.fit(ImageOps.exif_transpose(img), (LOGO, LOGO), Image.LANCZOS), OUT / f'{eid}-logo.jpg')
        por_id[eid]['logo'] = f'img/emprendimientos/{eid}-logo.jpg'; logos += 1
    else:
        img = ImageOps.exif_transpose(img); img.thumbnail((FOTO, FOTO), Image.LANCZOS)
        guardar(img, OUT / f'{eid}-{int(kind)}.jpg')
        fotos_nuevas.setdefault(eid, set()).add(int(kind))

for eid, nums in fotos_nuevas.items():
    existentes = {int(p.stem.rsplit('-', 1)[1]) for p in OUT.glob(f'{eid}-*.jpg') if p.stem.rsplit('-', 1)[1].isdigit()}
    por_id[eid]['fotos'] = [f'img/emprendimientos/{eid}-{n}.jpg' for n in sorted(existentes)[:5]]

DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(f'Logos: {logos} · Emprendimientos con fotos nuevas: {len(fotos_nuevas)}')
if sin_id:
    print('Estos archivos no corresponden a ningún id (revisa el nombre):')
    for n in sin_id: print('  -', n)
print('Listo. Ejecuta "npm run dev" para verlas o "npm run build" para publicarlas.')
