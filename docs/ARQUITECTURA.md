# Cómo está hecho

Proyecto **Vite** con JavaScript (módulos ES) y CSS, sin frameworks. La única dependencia de ejecución es **three.js 0.160** para el mapa 3D.

## Flujo de arranque

1. `index.html` carga `src/main.js`.
2. `main.js` importa los estilos, el tema y `interfaz.js`.
3. `interfaz.js`:
   - dibuja la interfaz (buscador, categorías, carrusel);
   - crea los marcadores;
   - muestra de inmediato el **plano 2D** (`map2d.js`);
   - pide en segundo plano el **mapa 3D**: `import('three')`, `MapControls` y `map3d.js`, que Vite empaqueta en archivos aparte.
4. Si el 3D carga, la vista cambia sola a 3D. Si falla (sin WebGL, sin memoria, red lenta), queda el plano 2D con un aviso y su motivo. Hay un vigilante de 12 s.
5. Si el celular pierde el contexto WebGL mientras se usa, la app vuelve al plano 2D.

## Módulos

| Archivo | Responsabilidad |
|---|---|
| `src/data/zona.js` | Calles (`ROADS`), torres (`TOWERS`), parques y separador central, en píxeles de la imagen satelital. `toM()` pasa a metros (1 px = 0,45 m) y `mToLatLon()` a coordenadas GPS para "Cómo llegar". |
| `src/data/emprendimientos.json` | Los emprendimientos (ver EDITAR-EMPRENDIMIENTOS.md). |
| `src/config.js` | Textos de la feria, categorías y tamaños. |
| `src/datos.js` | Lee el JSON, valida la categoría y numera los puestos (`SHOPS`). |
| `src/geo.js` | Geometría sin librerías: curvas, el **sendero** (eje entre las dos calzadas de la 20B), la búsqueda del tramo con más espacio, la **tarima** y las **carpas** (`TENTS`). A cada emprendimiento le asigna `pos`, `tent` y `latlon`. |
| `src/imagenes.js` | Logo y portada de cada emprendimiento: usa `logo` y `fotos` del JSON o genera SVG con iniciales y su color. |
| `src/interfaz.js` | Marcadores HTML con reglas para no montarse (`layoutPins`), calificaciones, buscador, categorías, carrusel con vista previa en el mapa, tarjeta pequeña (deslizar = anterior o siguiente), página de detalle con enlace `#e-<id>`, hoja inferior arrastrable y arranque de los mapas. |
| `src/map2d.js` | Plano 2D en SVG: arrastrar, pellizcar para acercar, rueda del mouse. Implementa la misma interfaz que el 3D. |
| `src/map3d.js` | Escena three.js: suelo, vías, bloques, tarima, carpas con los colores de cada negocio, árboles, cámara con vistas General, Pasillo y Plano, y transiciones suaves. |
| `src/tema.js` | Lee los colores de las variables CSS y avisa cuando cambia el modo claro u oscuro. |
| `src/styles.css` | Todo el diseño. Los colores están en variables al inicio: `--accent`, `--cat-*`, `--map-*`, con bloques para modo claro y oscuro. |
| `src/servidor.js` | Habla con `api/`: id aleatorio del celular, `contar()` (eventos), leer calificaciones y enviar votos. |
| `estadisticas.html`, `src/estadisticas.*` | Página de organizadores: pide la clave, muestra cifras por día y por emprendimiento, y descarga CSV. |
| `api/` | Funciones de Vercel (ver «Calificaciones y estadísticas»). |
| `public/sw.js` | Service worker: primero red para la página y primero caché para los archivos. Se versiona con `VERSION`. |

### Interfaz común de los mapas
`map2d.js` y `map3d.js` devuelven un objeto con los mismos métodos. Así `interfaz.js` no necesita saber cuál está activo:

```js
{ kind, show(), hide(), resize(), home(instant), refit(), mark(id),
  focus(emprendimiento, { along, bottomPx, instant }), focusPoint(punto, tipo),
  setView('general'|'pasillo'|'plano'), zoom(factor), compass() }
```

Reciben un `ctx` con lo que necesitan de la interfaz: `size()`, `freeArea()`, `layoutPins()`, `exitFocus()`, `selected()`, etc.

## Cómo se ubican las carpas
1. Se calcula el eje del separador verde: el punto medio entre las dos calzadas de la Carrera 20B.
2. Se busca el tramo de ese eje donde cabe la feria entera y queda más espacio hasta las calles.
3. Al inicio va la tarima (`TARIMA`). Detrás van filas de dos carpas enfrentadas, una a cada lado del sendero (`CARPA`, `SENDERO_ANCHO`).
4. Cada carpa tiene dos puestos, uno al lado del otro, mirando al sendero.

Para cambiar tamaños, edita `src/config.js`. Para mover la feria a otro tramo, ajusta la búsqueda de `startU` en `geo.js`.

## Calificaciones y estadísticas

Funciones de Vercel en `api/` (firma web: `export function GET(request)` → `Response`) que guardan en Redis de Upstash por su API REST, sin librerías. Los archivos de `api/_lib/` no son rutas.

| Ruta | Qué hace |
|---|---|
| `GET /api/calificaciones` | `{ "<id>": { s, n } }`: suma y cantidad de votos de cada emprendimiento. La CDN la guarda 15 s. |
| `POST /api/calificaciones` | `{ id, estrellas, dispositivo }`. Un voto por celular y emprendimiento; si vuelve a votar, se reemplaza (script Lua atómico `SCRIPT_VOTAR`). Devuelve el `{ s, n }` nuevo. Máximo 60 por minuto por IP. |
| `POST /api/evento` | `{ evento, id?, dispositivo }`, enviado con `sendBeacon`. Suma al contador del día (hora de Colombia) y al conteo de visitantes distintos (HyperLogLog). Máximo 600 por minuto por IP. |
| `GET /api/estadisticas` | Con `Authorization: Bearer <FERIA_ESTADISTICAS_CLAVE>`. Visitantes por día y cifras de cada emprendimiento. 20 intentos por minuto por IP. |

**Eventos que cuenta la app** (`src/servidor.js`, cada uno una vez por visita y por emprendimiento): `abrir` (abrió el mapa), `tarjeta` (lo tocó en el mapa o en la lista), `ver` (abrió su página), `whatsapp`, `llegar` y `redes` (tocó ese botón en su página).

**Claves en Redis** (todas con prefijo `feria:`): `calificaciones` (hash `<id>:s` / `<id>:n`), `votos:<id>` (hash dispositivo → estrellas), `conteo:<AAAA-MM-DD>` (hash `evento` o `evento:<id>` → cantidad), `visitantes` y `visitantes:<día>` (HyperLogLog), `dias` (set) y `lim:*` (límites, se borran solos).

**En la app** (`interfaz.js`, sección 8): `myVotes` es el voto de este celular, `sentVotes` lo que el servidor ya tiene y `shared` el total de todos. `tally()` cambia lo enviado por el voto actual, así el promedio se ve bien aunque el voto no haya llegado. Las calificaciones se recargan cada 60 s y al volver la señal.

**En el computador:** `npm run dev` sirve `api/` con un plugin de `vite.config.js`. Sin variables de Redis usa una copia en memoria (se borra al reiniciar) y la clave de estadísticas es `clave-local-feria`.

**Service worker:** no guarda `api/` ni `estadisticas.html`, para que las cifras estén siempre al día y esa página no reemplace la copia del mapa que abre sin señal.

## Ideas para seguir
- **Más vistas:** agrega una entrada en `VIEWS` dentro de `map3d.js` y un botón en `.views` de `index.html`.
