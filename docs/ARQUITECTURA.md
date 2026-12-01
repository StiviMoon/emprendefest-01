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

## Ideas para seguir
- **Calificaciones compartidas:** hoy cada visitante ve solo sus votos, guardados en su celular (`localStorage`). Para que todos vean el promedio, conecta un servicio como Supabase o Firebase. En `interfaz.js` reemplaza `vote()` para que guarde allá y, al cargar, llena el objeto `votes` con lo que devuelva el servicio. `tally()` ya combina ambos.
- **Analítica:** agrega un script de Plausible o Umami en `index.html` para saber cuántas personas abrieron el mapa y qué negocios visitaron.
- **Más vistas:** agrega una entrada en `VIEWS` dentro de `map3d.js` y un botón en `.views` de `index.html`.
