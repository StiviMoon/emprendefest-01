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
| `src/map3d.js` | Cámara con vistas General, Pasillo y Plano, transiciones suaves, sol con sombras que siguen a la cámara, gestos (un dedo mueve; dos dedos pellizcan, inclinan y giran; la rueda y el trackpad acercan en proporción al movimiento), nombres de calles y bucle de dibujo (solo dibuja cuando algo cambia y baja la calidad sola si el celular va lento). |
| `src/escena3d.js` | Arma la escena realista de Ciudad Guabinas (ver «Mapa 3D realista»). |
| `src/alrededores.js` | Barrio decorativo alrededor del trazado: prolonga las calles que llegan al borde y arma una cuadrícula de manzanas alineada con la 20B. |
| `src/texturas3d.js` | Texturas dibujadas con `<canvas>` al abrir el 3D: asfalto, pintura de vías, andén, adoquín, pasto, fachadas con ventanas y balcones, reja. |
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

## Mapa 3D realista

La escena imita lo que se ve en fotos de Ciudad Guabinas (Yumbo):

- **Torres** de unos 12 pisos (2,6 m por piso), blancas, con franjas verticales de color, zócalo gris, ventanas con marco blanco, columnas de balcones con baranda negra y cuarto de máquinas en la cubierta. Los bloques muy largos del satélite se parten en dos torres pegadas. Los pisos de cada torre salen de la lista `FLOORS` en `escena3d.js`: **son aproximados**, no medidos.
- **Rejas negras con seto** detrás del andén, en las calles que pasan junto a las torres, con un portón cada ~60 m. No siguen los linderos reales de cada conjunto.
- **Vías** de asfalto con pintura (bordes blancos; en la 20B carril blanco discontinuo y en las demás doble eje amarillo), sardinel y andén de losas. La pintura se corta en los cruces.
- **Separador de la 20B** con pasto, palmas y árboles en hilera, el paseo en adoquín y la feria.
- **Locales en el primer piso** de las torres que dan a la Carrera 20B, la Calle 8 y la Calle 9: vitrinas (de noche se iluminan), avisos de colores, toldos y cortinas metálicas, con andén ancho al frente. No se conectan con el interior de la torre (`SHOP_STREETS` en `escena3d.js`).
- **Patios de los conjuntos:** piscinas con asoleadoras, parqueaderos con carros y parques infantiles en los espacios libres junto a las torres. Su ubicación es inventada.
- **Barrio alrededor** (`alrededores.js`): fuera del trazado del satélite hay calles en cuadrícula y conjuntos de 4 o 6 torres con piscina y parqueadero, para que al mover la cámara no se vea potrero. Las manzanas lejanas van sin franjas ni tanques y sus árboles son más simples y sin sombra. Es decorativo: no son las calles reales.
- **Postes de luz** cada 26-32 m, **carros parqueados** en las calles de los conjuntos y árboles en parques, andenes y zonas verdes (ubicados con una semilla fija: siempre salen en el mismo sitio).
- **Cielo** en degradé y **cerros** alrededor: altos al occidente (cordillera Occidental), bajos al oriente (valle del Cauca).
- **De noche** (según la hora real, no el modo oscuro): ventanas y vitrinas de los locales encendidas, piscinas iluminadas, postes con charco de luz y carpas con luz propia.

**Rendimiento** (medido el 3-dic-2026 en un Mac, 60 cuadros por segundo antes y después):

| | Antes | Ahora |
|---|---|---|
| Draw calls por cuadro, moviendo el mapa | 646 | ~35 |
| Draw calls con el mapa quieto | 646 cada cuadro | 0 (no redibuja) |
| `map3d` comprimido (gzip) | ~5 KB | 20,6 KB |
| Imágenes descargadas para el 3D | 0 | 0 |
| Armar la escena | — | ~215 ms en el computador con el barrio de afuera (antes del barrio, ~120) |
| Triángulos por cuadro (vista general) | — | ~370 mil (computador) / ~290 mil (celular), a 60 cuadros por segundo en el Mac |

Cómo se logra:
- Todo lo que no se mueve (torres, vías, carpas, tarima) se une en pocas mallas con colores por vértice; lo repetido (rejas, setos, postes, árboles, carros) usa `InstancedMesh`.
- Las texturas se dibujan con canvas (más pequeñas en el celular).
- Para ubicar rejas, árboles y patios sin pisar calles ni torres, las búsquedas usan un índice por celdas de 32 m (`cellIndex`): cada punto revisa solo lo cercano. Con el barrio de afuera, armar la escena tarda ~215 ms en el computador (sin el índice eran ~570).
- En el celular el barrio de afuera es más angosto (260 m en vez de 330) y hay menos carros lejanos.
- **Solo dibuja cuando algo cambia** (cámara, tema, selección, torres que se desvanecen). El anillo del puesto elegido late 2,5 s y se queda quieto.
- **Calidad adaptativa:** si al mover el mapa dos tandas seguidas de 45 cuadros van a menos de ~35 por segundo, baja la resolución, luego la sombra y por último la apaga.
- La sombra del sol cubre solo lo que se ve y se mueve con la cámara.
- Una torre que tapa la feria se **disuelve** con un tramado (`fadeable` en `escena3d.js`), sin transparencias que haya que ordenar.

Para medir en el navegador: `__feria.info()` devuelve draw calls, triángulos, nivel de calidad y resolución. Los colores y la luz del 3D siguen la hora real de Colombia (`src/cielo.js`): de día sol con sombras, atardecer naranja hacia las 17:30 y de noche ventanas y postes encendidos. Para ver otra hora: `?hora=17.5` en la dirección o `__feria.hora(17.5)`.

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
