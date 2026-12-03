"""Importa las respuestas del formulario de inscripción a src/data/emprendimientos.json.

Uso:
  python3 scripts/importar-formulario.py "Respuestas de formulario.xlsx"
  (o: npm run importar -- "Respuestas de formulario.xlsx")

El archivo se descarga desde Google Sheets: Archivo → Descargar → Microsoft Excel (.xlsx)
(necesita: pip install openpyxl) o Página web (.html).
- Quita respuestas duplicadas (mismo negocio o mismo WhatsApp) y se queda con la más completa.
- Normaliza WhatsApp, redes sociales y precios.
- CONSERVA lo que ya editaste a mano en emprendimientos.json para los negocios existentes
  (logo, fotos, color y categoría), buscándolos por su "id".
- Los negocios que ya estaban en el JSON pero no vienen en el formulario se mantienen al final
  (por ejemplo, los que agregaste a mano). Usa --solo-formulario para quitarlos.
"""
import sys, re, json, unicodedata
from html.parser import HTMLParser

class P(HTMLParser):
    def __init__(s): super().__init__(); s.rows=[]; s.row=None; s.cell=None
    def handle_starttag(s,t,a):
        if t=='tr': s.row=[]
        elif t in('td','th') and s.row is not None: s.cell=[]
        elif t=='br' and s.cell is not None: s.cell.append('\n')
    def handle_endtag(s,t):
        if t in('td','th') and s.cell is not None: s.row.append(''.join(s.cell).strip()); s.cell=None
        elif t=='tr' and s.row is not None: s.rows.append(s.row); s.row=None
    def handle_data(s,d):
        if s.cell is not None: s.cell.append(d)

import pathlib
args = [a for a in sys.argv[1:] if not a.startswith('--')]
if not args:
    sys.exit('Uso: python3 scripts/importar-formulario.py "Respuestas de formulario.html"')
src = args[0]
out = pathlib.Path(__file__).resolve().parent.parent / 'src' / 'data' / 'emprendimientos.json'
solo_formulario = '--solo-formulario' in sys.argv
if src.lower().endswith('.xlsx'):
    try:
        import openpyxl
    except ImportError:
        sys.exit('Falta openpyxl. Instálalo con:  pip install openpyxl')
    hoja = openpyxl.load_workbook(src, read_only=True, data_only=True).worksheets[0]
    celda = lambda v: '' if v is None else str(int(v)) if isinstance(v, float) and v.is_integer() else str(v)   # 20000.0 → 20000
    # Misma forma que el .html: una primera columna vacía (el número de fila) y sin encabezados
    rows = [[''] + [celda(c) for c in r] for r in list(hoja.iter_rows(values_only=True))[1:] if any(c not in (None, '') for c in r)]
else:
    p = P(); p.feed(open(src, encoding='utf-8').read())
    rows = [r for r in p.rows if any(c for c in r)][2:]   # sin letras de columna ni encabezados
report = {'leidas': len(rows), 'duplicadas': [], 'correcciones': []}

def slug(t):
    t = unicodedata.normalize('NFD', t.lower()); t = ''.join(c for c in t if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9]+', '', t)[:24] or 'emp'
def clean(t): return re.sub(r'[ \t‪‬ ]+', ' ', t or '').strip()

def phone(t):
    nums = re.findall(r'\+?\d[\d ]{8,}\d', (t or '').replace('\u202a', '').replace('\u202c', ''))
    d = re.sub(r'\D', '', nums[0]) if nums else re.sub(r'\D', '', t or '')
    d = d.lstrip('0')
    if len(d) == 10 and d.startswith('3'): d = '57' + d
    return d
def show_phone(d):
    return f'+{d[:2]} {d[2:5]} {d[5:8]} {d[8:]}' if len(d) == 12 else ('+' + d if d else '')

def socials(t):
    t = clean(t).replace('\n', ' ')
    soc = {}
    for m in re.finditer(r'instagram\.com/([A-Za-z0-9_.]+)', t): soc.setdefault('instagram', m.group(1))
    for m in re.finditer(r'tiktok\.com/@([A-Za-z0-9_.]+)', t): soc.setdefault('tiktok', m.group(1))
    for m in re.finditer(r'https?://(?:www\.|m\.)?facebook\.com/\S+', t): soc.setdefault('facebook', m.group(0).rstrip(','))
    rest = re.sub(r'https?://\S+', ' ', t)
    for key, pat in [('instagram', r'\b(?:IG|Instagram)\b\s*:?\s*@?([A-Za-z0-9_.]{3,})'),
                     ('tiktok', r'\b(?:Tik\s?tok)\b\s*:?\s*@?([A-Za-z0-9_.]{3,})'),
                     ('facebook', r'\b(?:FB|Facebook)\b\s*:?\s*([^@\n/]+?)(?=\s+(?:IG|Instagram|Tik|WhatsApp)|$)')]:
        m = re.search(pat, rest, re.I)
        if m and key not in soc: soc[key] = m.group(1).strip(' .,')
    if 'instagram' not in soc:
        m = re.search(r'(?<![\w.])@([A-Za-z0-9_.]{3,})(?![\w])', rest)
        if m and not re.search(r'@' + re.escape(m.group(1)) + r'\s+(?!Instagram|Tik|Facebook)[A-ZÁÉÍÓÚ][a-z]', rest): soc['instagram'] = m.group(1)
        elif re.fullmatch(r'[A-Za-z0-9_.]{4,}', rest.strip()): soc['instagram'] = rest.strip()
    web = [u for u in re.findall(r'https?://\S+', t) if not re.search(r'instagram|tiktok|facebook', u)]
    if web: soc['web'] = web[0].rstrip(',')
    for k in ('instagram', 'tiktok'):
        if k in soc: soc[k] = soc[k].strip('.').lower() if k == 'tiktok' else soc[k].strip('.')
    note = '' if soc else t
    return soc, note

def price(t):
    t = clean(t)
    if not t: return ''
    t = re.sub(r'\$\s*', '$', t)
    t = t.replace('*', '')
    t = re.sub(r'(?<![\d.])\$?(\d{1,3}(?:[.,]\d{3})+|\d{4,})', lambda m: '$' + f"{int(re.sub(r'[.,]', '', m.group(1))):,}".replace(',', '.'), t)
    t = re.sub(r'\$(\d{1,3}(?:\.\d{3})+)\s*-\s*\$', r'$\1 – $', t)
    return t[0].upper() + t[1:]

CAT = {'ALIMENTOS Y BEBIDAS':'comida', 'Mecato':'comida', 'MODA Y ACCESORIOS':'moda', '':'moda',
       'BELLEZA Y CUIDADO PERSONAL':'belleza', 'REGALOS Y DETALLES':'tienda', 'Velas':'tienda',
       'Artesanías - velas - cuero - chrochet':'tienda', 'Juguetes':'servicios', 'Colchones':'servicios',
       'Accesorios y lubricantes para moto y carro':'servicios', 'TECNOLOGIA Y SERVICIOS':'servicios',
       'FOTOGRAFIA DE MASCOTAS':'servicios'}
PALETTE = {
  'comida':   ['#c2410c','#b45309','#9a3412','#a16207','#be123c','#7c2d12','#ca8a04','#b91c1c'],
  'moda':     ['#0f766e','#155e75','#1e3a8a','#0e7490','#334155','#115e59','#1d4ed8','#3f3f46'],
  'belleza':  ['#be185d','#9d174d','#a21caf','#db2777','#86198f'],
  'tienda':   ['#6d28d9','#7c3aed','#5b21b6','#9333ea','#4c1d95','#6b21a8'],
  'servicios':['#047857','#065f46','#0369a1','#166534'],
}

out_rows, seen = [], {}
for r in rows:
    r = r + [''] * (12 - len(r))
    _, ts, name, cat, frase, parrafo, logo, wa, fotos, redes, precio, nami = r[:12]
    name = clean(name)
    if name.lower() == 'producto mi tierra' and clean(redes) == 'O':
        redes, precio = precio, ''
        report['correcciones'].append('Producto mi tierra: las redes estaban en la columna del precio; se movieron y queda sin precio.')
    d = phone(wa)
    soc, note = socials(redes)
    rec = {
        'name': name, 'cat': CAT.get(clean(cat), 'servicios'), 'catForm': clean(cat),
        'tagline': clean(frase).rstrip('.') , 'desc': (parrafo or '').strip(), 'price': price(precio),
        'phone': d, 'phoneShow': show_phone(d), 'social': soc, 'socialNote': note,
        'driveLogo': (re.findall(r'id=([\w-]+)', logo) or [''])[0], 'driveFotos': re.findall(r'id=([\w-]+)', fotos),
    }
    key = (slug(name), d)
    if key in seen or slug(name) in {slug(x['name']) for x in out_rows}:
        prev = next(x for x in out_rows if slug(x['name']) == slug(name))
        score = lambda x: len(x['driveFotos']) * 1000 + len(x['desc'])
        if score(rec) > score(prev): out_rows[out_rows.index(prev)] = rec
        report['duplicadas'].append(name); continue
    seen[key] = 1; out_rows.append(rec)

ids, counts = set(), {}
for rec in out_rows:
    base = slug(rec['name']); i, k = base, 2
    while i in ids: i = f'{base}{k}'; k += 1
    ids.add(i); rec['id'] = i
    pal = PALETTE[rec['cat']]; rec['color'] = pal[counts.get(rec['cat'], 0) % len(pal)]; counts[rec['cat']] = counts.get(rec['cat'], 0) + 1
# Conservar lo editado a mano y los negocios agregados a mano
previos = json.loads(out.read_text(encoding='utf-8')) if out.exists() else []
por_id = {x['id']: x for x in previos}
for rec in out_rows:
    old = por_id.get(rec['id'])
    rec.setdefault('logo', ''); rec.setdefault('fotos', [])
    if old:
        for k in ('logo', 'fotos', 'color', 'cat'):
            if old.get(k): rec[k] = old[k]
ids_form = {x['id'] for x in out_rows}
extra = [] if solo_formulario else [x for x in previos if x['id'] not in ids_form]
final = out_rows + extra
order = ['id','name','cat','tagline','desc','price','phone','phoneShow','social','socialNote','color','logo','fotos','catForm']
# Los IDs de Drive van en un archivo local que Git ignora: el JSON es público.
refs_path = out.parents[2] / 'referencias-drive.json'
refs = json.loads(refs_path.read_text(encoding='utf-8')) if refs_path.exists() else {}
refs.update({x['id']: {'driveLogo': x['driveLogo'], 'driveFotos': x['driveFotos']} for x in out_rows})
refs_path.write_text(json.dumps(refs, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
final = [{k: x.get(k, '') for k in order} for x in final]
report['importadas'] = len(out_rows); report['conservados_a_mano'] = len(extra); report['total_en_mapa'] = len(final)
report['por_categoria'] = counts
out.write_text(json.dumps(final, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps(report, ensure_ascii=False, indent=1))
print(f'Listo: {out}')
