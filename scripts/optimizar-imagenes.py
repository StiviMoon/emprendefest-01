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
    from PIL import Image, ImageChops, ImageOps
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

def sobre_blanco(img):
    img = ImageOps.exif_transpose(img)
    if img.mode in ('RGBA', 'LA', 'P'):
        img = img.convert('RGBA'); fondo = Image.new('RGBA', img.size, (255, 255, 255, 255)); fondo.alpha_composite(img); img = fondo
    return img.convert('RGB')

def logo_en_circulo(img):
    """La app muestra el logo en un círculo. Un logo cuadrado se recorta al centro como siempre.
    Uno alargado (más ancho que alto, o al revés) perdería las puntas: se le quitan los bordes vacíos y se
    centra en un cuadrado del color de su fondo, a un tamaño en que entra entero en el círculo."""
    img = sobre_blanco(img)
    w, h = img.size
    if 0.87 <= w / h <= 1.15:
        return ImageOps.fit(img, (LOGO, LOGO), Image.LANCZOS)
    esquina = img.getpixel((0, 0))
    caja = ImageChops.difference(img, Image.new('RGB', img.size, esquina)).convert('L').point(lambda v: 255 if v > 24 else 0).getbbox()
    if caja: img = img.crop(caja); esquina = img.getpixel((0, 0))   # color del fondo, ya sin las franjas que se quitaron
    w, h = img.size
    escala = 0.88 * LOGO / (w * w + h * h) ** 0.5          # la diagonal del logo cabe en el 88 % del círculo
    img = img.resize((max(1, round(w * escala)), max(1, round(h * escala))), Image.LANCZOS)
    lienzo = Image.new('RGB', (LOGO, LOGO), esquina)
    lienzo.paste(img, ((LOGO - img.width) // 2, (LOGO - img.height) // 2))
    return lienzo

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
        guardar(logo_en_circulo(img), OUT / f'{eid}-logo.jpg')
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
