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
| `src/data/zona.js` | Origen del mapa (en el separador de la 20B) y conversión metros ↔ GPS (`mToLatLon`, `latLonToM`). x = este, z = sur. |
| `src/data/ciudad.json` | Calles, parques, zonas industriales, edificios, granja solar, subestación, líneas eléctricas, comercios y suelo reales en metros. Lo genera `npm run ciudad` (no se edita a mano). |
| `src/data/pisos.json` | Pisos estimados de las torres por zona (centro y radio). Se edita a mano. |
| `scripts/trazado-2025.osm` | Torres nuevas calcadas de la imagen satelital de 2025, listas para subir a OpenStreetMap con JOSM. |
| `src/data/conjuntos.json` | Los 23 conjuntos residenciales: nombre, dirección y ubicación de Google Maps. Se edita a mano (ver «Ciudad Guabinas»). |
| `src/ciudad.js` | Lee los dos archivos anteriores: calles (`CALLES`), casas y bodegas (`EDIFICIOS`), torres reales y torres representativas de cada conjunto, límites de la ciudad y la ruta a pie por las calles (`rutaAPie`, Dijkstra). |
| `src/data/emprendimientos.json` | Los emprendimientos (ver EDITAR-EMPRENDIMIENTOS.md). |
| `src/config.js` | Textos de la feria, categorías y tamaños. |
| `src/datos.js` | Lee el JSON, valida la categoría y numera los puestos (`SHOPS`). |
| `src/geo.js` | Geometría sin librerías: curvas, el **sendero** (eje entre las dos calzadas reales de la 20B), la búsqueda del tramo con más espacio (sin pisar las calzadas ni la Calle 8, que cruza el separador), la **tarima** y las **carpas** (`TENTS`). A cada emprendimiento le asigna `pos`, `tent` y `latlon`. |
| `src/imagenes.js` | Logo y portada de cada emprendimiento: usa `logo` y `fotos` del JSON o genera SVG con iniciales y su color. |
| `src/interfaz.js` | Marcadores HTML con reglas para no montarse (`layoutPins`), calificaciones, buscador (emprendimientos y conjuntos), categorías, carrusel con vista previa en el mapa, tarjeta pequeña (deslizar = anterior o siguiente), tarjeta del conjunto con la ruta a pie, página de detalle con enlace `#e-<id>`, visor de fotos, hoja inferior arrastrable y arranque de los mapas. |
| `src/map2d.js` | Plano 2D en SVG: arrastrar, pellizcar para acercar, rueda del mouse. Implementa la misma interfaz que el 3D. |
| `src/map3d.js` | Cámara con vistas General, Pasillo y Plano, transiciones suaves, sol con sombras que siguen a la cámara, gestos (un dedo mueve; dos dedos pellizcan, inclinan y giran; la rueda y el trackpad acercan en proporción al movimiento), nombres de calles y bucle de dibujo (solo dibuja cuando algo cambia y baja la calidad sola si el celular va lento). |
| `src/escena3d.js` | Arma la escena realista de Ciudad Guabinas (ver «Mapa 3D realista»). |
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
  setView('general'|'pasillo'|'plano'), zoom(factor), compass(),
  route(puntos | null), frameBetween(a, b, bottomPx) }
```

Reciben un `ctx` con lo que necesitan de la interfaz: `size()`, `freeArea()`, `layoutPins()`, `exitFocus()`, `selected()`, etc.

## Ciudad Guabinas: qué es real y qué es representativo

| | Fuente | ¿Real? |
|---|---|---|
| Calles (nombre, trazado, ancho por tipo), glorietas, vías internas | OpenStreetMap | Sí. El ancho es por tipo de vía (7 m barrio, 9 m Calle 10), no medido |
| Separador de la Carrera 20B, donde va la feria | OpenStreetMap (las dos calzadas de un solo sentido) | Sí. OSM la llama «Carrera 20»; en el barrio es la 20B |
| Edificios (casas, bodegas, torres) | Por prioridad: OpenStreetMap → calco 2025 → Microsoft Global ML Building Footprints → Google Open Buildings (vía Overture). Uno de menor prioridad se descarta si pisa uno ya aceptado | Forma y sitio reales. La altura es aproximada. Las huellas automáticas a veces juntan varias torres de un conjunto en un bloque ancho que el importador toma por bodega: si queda a menos de 120 m de un conjunto y fuera de la zona industrial, `ciudad.js` lo rellena con torres de ~24 × 15 m alineadas con el bloque (`torresDeBloque`) |
| Torres de los conjuntos nuevos (posteriores a 2023) | Calcadas a mano de Esri World Imagery (marzo 2025), corregida la inclinación de la foto | Sí, forma y sitio (±2-3 m). 129 torres, 3 en obra (Filandia), 3 naves industriales |
| Pisos de cada torre | `src/data/pisos.json`: por zona, contando pisos en la foto oblicua | **Aproximados** (6 a 15 pisos según la zona). No se suben a OSM |
| Granja solar (1.154 filas de paneles), subestación y 29 líneas de alta tensión | OpenStreetMap | Sí. Las torres de energía y los cables son representativos (cada vano de la línea real) |
| Suelo: monte, potrero, tierra, agua | ESA WorldCover 2021 (celdas de 10 m) | Sí, con la resolución de 10 m. El terreno sigue plano: los cerros reales no están modelados |
| Avisos de comercios | Overture Places (nombre y categoría, confianza ≥ 0,5) | El nombre es real; el aviso va en la fachada a la calle del edificio más cercano, y la ubicación de Overture a veces cae en el vecino |
| Ubicación de cada conjunto | Google Maps (portería o centro del conjunto) | Sí |
| Piscinas, parqueaderos, parques infantiles, carros | Inventados con semilla fija | No (siempre salen en el mismo sitio) |
| Árboles sueltos | Semilla fija, con densidad según la cobertura de WorldCover (más en el monte, casi nada en tierra) | El sitio exacto no; la densidad sí |

Antes el mapa era un calco a mano de una imagen satelital y estaba corrido unos 30-40 m y girado ~8° respecto a OSM y a las huellas de Microsoft, que sí coinciden entre sí. Ahora todo usa coordenadas reales; por eso «Cómo llegar» de cada puesto también apunta al sitio correcto.

**Agregar o corregir un conjunto:** en `src/data/conjuntos.json`, una línea por conjunto con `id` (sin tildes ni espacios), `nombre`, `direccion`, `lat` y `lon`. La ubicación se copia de Google Maps (clic derecho sobre la portería → las coordenadas). Si hay torres reales a menos de 130 m (o una obra a menos de 250 m), no se generan torres. Si no, se generan hasta 6. Hoy los 23 conjuntos tienen torres reales.

**Actualizar calles y edificios:** `npm run ciudad`. Baja OSM, Microsoft, Google Open Buildings y Overture Places (con `duckdb`, ver el README) y el suelo de ESA WorldCover; lo guarda en `scripts/.cache/` (bórrala para bajar datos nuevos) y reescribe `src/data/ciudad.json` (~100 KB comprimido). Conserva los cruces entre calles para que la ruta a pie encuentre camino. Si OSM cambia las vías del separador, el script se detiene y dice qué id buscar.

**Ruta a pie:** Dijkstra sobre las calles públicas (sin las vías internas de los conjuntos), desde la calle más cercana al conjunto hasta la entrada más cercana de la feria (primera o última carpa). Los minutos usan 75 m por minuto (4,5 km/h). El botón abre la misma ruta en Google Maps.

**Subir el calco a OpenStreetMap (una sola vez, con tu cuenta):**
1. Abre JOSM → Archivo → Abrir → `scripts/trazado-2025.osm`.
2. Agrega la capa de imagen «Esri World Imagery» y revisa que cada polígono caiga sobre su torre (Ctrl+A para verlos todos).
3. Validación (Shift+V): corrige los avisos de edificios cruzados o duplicados antes de subir.
4. Subir (Ctrl+Shift+↑), con comentario «Torres de Ciudad Guabinas (Yumbo) calcadas de Esri World Imagery 2025» y fuente `Esri World Imagery`. Cada polígono ya trae `source=Esri World Imagery 2025`.
Después de subir, `npm run ciudad` toma esas torres de OSM y el calco deja de usarse para ellas (OSM tiene prioridad).

**Créditos:** OpenStreetMap y Microsoft (ODbL), Google Open Buildings (CC BY 4.0), ESA WorldCover (CC BY 4.0) y Overture (CDLA Permissive 2.0). El mapa lo indica abajo a la derecha («Mapa: © OpenStreetMap · Microsoft · Google · ESA WorldCover · Overture»; en celulares angostos, abreviado). No lo quites.

## Mapa 3D realista

La escena imita lo que se ve en fotos de Ciudad Guabinas (Yumbo):

- **Torres** de unos 12 pisos (2,6 m por piso), blancas, con franjas verticales de color, zócalo gris, ventanas con marco blanco, columnas de balcones con baranda negra y cuarto de máquinas en la cubierta. Los bloques muy largos se parten en dos torres pegadas. Los pisos de cada torre salen de `src/data/pisos.json` (por zona) y, si no cae en ninguna, de la lista `FLOORS` en `escena3d.js`: **son aproximados**, no medidos. Las 62 más cercanas a la feria se desvanecen si la tapan; las demás no (el shader tiene 64 casillas). Lejos de la feria (más de 600 m) van sin franjas ni tanques.
- **Casas** con su huella real y fachada de barrio por piso (2,9 m), dibujada en canvas (`casa` en `texturas3d.js`, un atlas de 18 m = tres lotes distintos). En la cara que da a una calle pública, el primer piso lleva puerta metálica, ventana con reja, garaje o local con cortina; las demás caras y los pisos altos llevan ventanas con marco y balcones con baranda. 1 piso si el lote mide menos de 45 m², 2 la mayoría y 3 algunas. Terraza con pretil de 1 m con espesor, losa de concreto o manto rojizo, tanque de agua negro en la mayoría y cuarto útil en algunas de 2 y 3 pisos. Una de cada cuatro casas rectangulares tiene techo a dos aguas de teja de barro con alero. De noche se encienden algunas ventanas.
- **Bodegas** de 7 a 9,4 m: muro de bloque abajo, lámina ondulada, columnas, portón enrollable, puerta de servicio y franja de tejas traslúcidas; techo de lámina a dos aguas si son rectangulares. Las zonas industriales de OSM llevan piso de concreto.
- En el celular, las casas a más de 900 m de la feria llevan la misma fachada pero la terraza va sin pretil ni tanque (se ven chiquitas).
- **Rejas negras con seto** detrás del andén, en las calles que pasan junto a las torres, con un portón cada ~60 m. No siguen los linderos reales de cada conjunto.
- **Vías** de asfalto con pintura (bordes blancos; en la 20B carril blanco discontinuo y en las demás doble eje amarillo), sardinel y andén de losas. La pintura se corta en los cruces.
- **Separador de la 20B** con pasto, palmas y árboles en hilera, el paseo en adoquín y la feria.
- **Locales en el primer piso** de las torres que dan a la Carrera 20B, la Calle 8 y la Calle 9, a menos de ~420 m de la feria: vitrinas (de noche se iluminan), avisos de colores, toldos y cortinas metálicas, con andén ancho al frente. No se conectan con el interior de la torre (`SHOP_STREETS` en `escena3d.js`).
- **Patios de los conjuntos:** piscinas con asoleadoras, parqueaderos con carros y parques infantiles en los espacios libres junto a las torres. Su ubicación es inventada.
- **Suelo real** de ESA WorldCover: monte oscuro con copas grandes, potrero, tierra y agua, en una malla de 20 m que se funde en el borde.
- **Granja solar** con sus filas de paneles inclinados, **subestación** (pórticos, transformadores y cerca) y **líneas de alta tensión** con torres y cables que cuelgan.
- **Obras:** losas, columnas y una grúa donde OSM o el calco marcan construcción (Filandia).
- **Avisos con el nombre real** de 17 comercios (Overture), en la fachada que da a la calle; color según el tipo (comida, tienda, salud y belleza, otros). De noche se iluminan.
- **Lotes sin construir** con árboles sueltos (Yumbo es verde). Lejos de la feria los árboles son más simples y sin sombra, y hay menos carros y rejas de 5 m.
- **Ruta a pie** del conjunto elegido hasta la feria: cinta del color de la app sobre la calle (2D y 3D).
- **Postes de luz** cada 26-32 m, **carros parqueados** en las calles de los conjuntos y árboles en parques, andenes y zonas verdes (ubicados con una semilla fija: siempre salen en el mismo sitio).
- **Cielo** en degradé y **cerros** alrededor de toda la ciudad: altos al occidente (cordillera Occidental), bajos al oriente (valle del Cauca). La niebla se aleja con la cámara: de lejos se ve toda Ciudad Guabinas nítida.
- **De noche** (según la hora real, no el modo oscuro): ventanas y vitrinas de los locales encendidas, piscinas iluminadas, postes con charco de luz y carpas con luz propia.

**Rendimiento** (medido el 3-dic-2026 en un Mac, 60 cuadros por segundo antes y después):

| | Antes | Ahora |
|---|---|---|
| Draw calls por cuadro, moviendo el mapa | 646 | ~35 |
| Draw calls con el mapa quieto | 646 cada cuadro | 0 (no redibuja) |
| `map3d` comprimido (gzip) | ~5 KB | 27 KB |
| Imágenes descargadas para el 3D | 0 | 0 |
| Armar la escena | — | ~700-850 ms en el computador / ~470 ms en modo celular, con fachadas de casas y bodegas (4-dic-2026, Linux) |
| Triángulos por cuadro | — | ~715 mil en el computador (vista general a 1280 px) / ~560 mil en el celular |
| `ciudad.json` comprimido (gzip) | — | ~100 KB |

Cómo se logra:
- Todo lo que no se mueve (torres, vías, carpas, tarima) se une en pocas mallas con colores por vértice; lo repetido (rejas, setos, postes, árboles, carros) usa `InstancedMesh`.
- Las texturas se dibujan con canvas (más pequeñas en el celular).
- Para ubicar rejas, árboles y patios sin pisar calles ni torres, las búsquedas usan un índice por celdas de 32 m (`cellIndex`): cada punto revisa solo lo cercano. Con toda la ciudad, sin el índice en el retiro de las torres y sin descartar rápido lo lejano a la feria, armar la escena tardaba 7 s; ahora ~0,5 s.
- Lo lejano a la feria (más de 520-600 m) va más simple: vías sin andén ni rayas, torres sin franjas, árboles sin sombra, sin locales.
- **Solo dibuja cuando algo cambia** (cámara, tema, selección, torres que se desvanecen). El anillo del puesto elegido late 2,5 s y se queda quieto.
- **Calidad adaptativa:** si al mover el mapa dos tandas seguidas de 45 cuadros van a menos de ~35 por segundo, baja la resolución, luego la sombra y por último la apaga.
- La sombra del sol cubre solo lo que se ve y se mueve con la cámara.
- Una torre que tapa la feria se **disuelve** con un tramado (`fadeable` en `escena3d.js`), sin transparencias que haya que ordenar.

Para medir en el navegador: `__feria.info()` devuelve draw calls, triángulos, nivel de calidad y resolución. Los colores y la luz del 3D siguen la hora real de Colombia (`src/cielo.js`): de día sol con sombras, atardecer naranja hacia las 17:30 y de noche ventanas y postes encendidos. Para ver otra hora: `?hora=17.5` en la dirección o `__feria.hora(17.5)`.

## Cómo se ubican las carpas
1. Se calcula el eje del separador verde: el punto medio entre las dos calzadas de la Carrera 20B.
2. Se busca el tramo de ese eje donde cabe la feria entera y queda más espacio hasta las calles.
3. Al inicio va la tarima (`TARIMA`) y frente a ella una carpa en medio del sendero. Detrás van dos filas, una a cada lado (`CARPA`, `SENDERO_ANCHO`); la izquierda abre con el puesto independiente y al final hay una carpa en medio (la Y). El orden sale de `src/data/plano.js` (`datos.js` arma `CARPAS`, `geo.js` las ubica en metros desde la tarima).
4. Todas las carpas miden lo mismo; sus 1 a 4 puestos se reparten adentro, mirando al sendero.
5. Las casas que las huellas automáticas ponen sobre el separador se descartan (`enSeparador` en `ciudad.js`).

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
