# Feria Guabinas 3D

Mapa interactivo de la **Feria Emprendedora de Ciudad Guabinas** (Yumbo, Valle del Cauca). Muestra el camino de carpas del paseo central de la Carrera 20B, la tarima y la vitrina de cada emprendimiento: logo, fotos, descripción, precio, redes, WhatsApp, cómo llegar y calificación con estrellas.

Es un proyecto **solo de frontend**: no tiene base de datos ni panel de administración. La información está en un archivo JSON dentro del código. Para cambiarla se edita ese archivo, se compila y se publica, idealmente con Git y GitHub.

- Funciona en el celular y se puede instalar como app (PWA). Abre aunque la señal falle en la feria.
- Primero muestra un **plano 2D liviano** y después carga el **mapa 3D**. Si el celular no puede mostrar 3D, se queda en el plano.
- Todo sale de tu propio servidor, sin depender de CDN externos. La única excepción son las fuentes de Google, que son opcionales.

---

## 1. Requisitos

| Para | Necesitas |
|---|---|
| Ver y compilar el proyecto | [Node.js](https://nodejs.org) 22 (incluye `npm`) |
| Importar el formulario y optimizar fotos (opcional) | Python 3.9 o más reciente y `pip install pillow` |
| Publicar | Cualquier servidor web estático (Nginx, Apache, hosting compartido, GitHub Pages, Netlify…) |

## 2. Empezar en tu computador

Abre una terminal en esta carpeta y ejecuta:

```bash
npm install
```

```bash
npm run dev
```

Abre en el navegador la dirección que aparece (por ejemplo `http://localhost:5173`). Los cambios que guardes se ven al instante. La opción `--host` también muestra una dirección para abrirla desde tu celular si está en la misma red wifi.

## 3. ¿Dónde se cambia cada cosa?

| Quiero… | Archivo | Guía |
|---|---|---|
| Agregar, editar o quitar un emprendimiento | `src/data/emprendimientos.json` | [docs/EDITAR-EMPRENDIMIENTOS.md](docs/EDITAR-EMPRENDIMIENTOS.md) |
| Poner el logo o las fotos reales | `imagenes-originales/` + `npm run imagenes` | [docs/EDITAR-EMPRENDIMIENTOS.md](docs/EDITAR-EMPRENDIMIENTOS.md#5-logos-y-fotos-reales) |
| Cargar los inscritos del formulario de Google | `npm run importar -- "archivo.html"` | [docs/EDITAR-EMPRENDIMIENTOS.md](docs/EDITAR-EMPRENDIMIENTOS.md#6-importar-el-formulario-de-inscripción) |
| Cambiar el nombre de la feria, el mensaje de WhatsApp o las categorías | `src/config.js` | [docs/EDITAR-EMPRENDIMIENTOS.md](docs/EDITAR-EMPRENDIMIENTOS.md#7-textos-de-la-feria-y-categorías) |
| Cambiar colores, tipografía o tamaños | `src/styles.css` (variables al inicio) | [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) |
| Cambiar el nombre o el ícono de la app instalada | `public/manifest.webmanifest`, `public/icon-*.png` | [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md) |
| Publicar en mi servidor | carpeta `dist/` | [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md) |

## 4. Compilar y publicar

```bash
npm run build
```

```bash
npm run preview
```

- `npm run build` crea la carpeta **`dist/`**, que es lo único que se sube al servidor.
- `npm run preview` sirve esa versión compilada para revisarla antes de subirla.
- **Antes de cada publicación**, sube el número de `VERSION` en `public/sw.js` (por ejemplo `feria-guabinas-1` → `feria-guabinas-2`). Así los celulares que ya tienen la app descargan la versión nueva.

Se publica en Vercel. Las instrucciones para Vercel, Nginx, Apache, hosting compartido y GitHub Pages están en [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).

## 5. Trabajar con Git y GitHub

```bash
git init
```

```bash
git add .
```

```bash
git commit -m "Feria Guabinas 3D"
```

```bash
git branch -M main
```

```bash
git remote add origin https://github.com/StiviMoon/emprendefest-01.git
```

```bash
git push -u origin main
```

Para cada cambio, por ejemplo un emprendimiento nuevo: edita, revisa con `npm run dev` y luego ejecuta:

```bash
git add .
```

```bash
git commit -m "Agrega Panadería La Esquina"
```

```bash
git push
```

Vercel compila y publica solo en cada `push` a `main` (configuración en `vercel.json`).

## 6. Estructura

```
feria-guabinas/
├─ index.html                 estructura de la página
├─ src/
│  ├─ data/emprendimientos.json   ← los emprendimientos
│  ├─ data/zona.js            calles, torres y parques (calcados del satélite)
│  ├─ config.js               nombre de la feria, categorías, tamaño de carpas
│  ├─ styles.css              estilos (colores en variables al inicio)
│  ├─ main.js                 punto de entrada
│  ├─ interfaz.js             buscador, tarjetas, página de detalle, marcadores, arranque
│  ├─ geo.js                  ubicación automática de tarima, carpas y puestos
│  ├─ imagenes.js             logos y portadas (reales o generados)
│  ├─ map2d.js                plano 2D (SVG)
│  ├─ map3d.js                mapa 3D (three.js, se carga aparte)
│  └─ tema.js                 modo claro y oscuro
├─ public/                    se copia tal cual a dist/ (ícono, manifest, service worker, img/)
├─ scripts/                   importar el formulario y optimizar imágenes (Python)
├─ deploy/                    ejemplos de Nginx y .htaccess
├─ docs/                      guías
└─ dist/                      versión compilada lista para subir (se genera con npm run build)
```

## 7. Comandos

| Comando | Qué hace |
|---|---|
| `npm install` | Instala las dependencias (solo la primera vez o tras cambiar `package.json`) |
| `npm run dev` | Servidor local con recarga automática |
| `npm run build` | Compila en `dist/` |
| `npm run preview` | Sirve `dist/` para revisarla |
| `npm run importar -- "archivo.html"` | Carga las respuestas del formulario en el JSON |
| `npm run imagenes` | Optimiza logos y fotos de `imagenes-originales/` y los conecta al JSON |

## 8. Datos y privacidad

El JSON solo tiene lo que el formulario pedía mostrar en público: nombre del negocio, frase, descripción, precio, redes y WhatsApp de contacto. No guardes allí correos, cédulas ni datos personales: todo lo que está en el JSON queda visible para cualquiera que abra la página.
