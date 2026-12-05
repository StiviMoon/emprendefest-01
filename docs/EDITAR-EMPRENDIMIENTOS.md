# Editar los emprendimientos

Toda la información de los negocios está en **`src/data/emprendimientos.json`**. Es una lista: cada bloque entre `{ }` es un emprendimiento.

Después de cualquier cambio:
1. Revisa con `npm run dev`.
2. Compila con `npm run build`.
3. Sube `VERSION` en `public/sw.js`.
4. Publica (ver [DESPLIEGUE.md](DESPLIEGUE.md)) o haz `git push`: Vercel publica solo.

> Consejo: usa un editor que avise errores de JSON, como VS Code. Si falta una coma o sobra una, `npm run dev` muestra el error y la línea.

---

## 1. Campos de cada emprendimiento

```json
{
  "id": "humodelbarrio",
  "name": "Humo del Barrio",
  "cat": "comida",
  "tagline": "Cocina oculta, especialistas en asados al barril e innovar",
  "desc": "Párrafo con más detalle.\nPuede tener saltos de línea.",
  "price": "$20.000 – $75.000",
  "phone": "573103679878",
  "phoneShow": "+57 310 367 9878",
  "social": { "instagram": "humodelbarrio.co", "tiktok": "humodelbarrio", "facebook": "Humo del Barrio" },
  "socialNote": "",
  "color": "#c2410c",
  "logo": "img/emprendimientos/humodelbarrio-logo.jpg",
  "fotos": ["img/emprendimientos/humodelbarrio-1.jpg", "img/emprendimientos/humodelbarrio-2.jpg"],
  "catForm": "ALIMENTOS Y BEBIDAS"
}
```

| Campo | Obligatorio | Qué es |
|---|---|---|
| `id` | sí | Identificador único, en minúsculas, sin espacios ni tildes. Se usa en el enlace directo `…/#e-humodelbarrio` y en el nombre de las imágenes. **No lo cambies** después de compartir enlaces o QR. |
| `name` | sí | Nombre del negocio tal como se ve. |
| `cat` | sí | Categoría: `comida`, `moda`, `belleza`, `tienda` o `servicios`. Ver la sección 7 para agregar más. |
| `tagline` | no | Frase corta que aparece bajo el nombre. |
| `desc` | no | Descripción. `\n` es un salto de línea. |
| `price` | no | Precio de referencia, en texto libre ("Desde $10.000"). |
| `phone` | sí | WhatsApp solo con números y el 57 delante. Se usa para el botón de WhatsApp. |
| `phoneShow` | sí | El mismo número con formato bonito, para mostrarlo. |
| `social` | no | Redes. Claves posibles: `instagram` (usuario sin @), `tiktok` (usuario sin @), `facebook` (nombre de la página o enlace completo), `web` (enlace completo). Pon solo las que existan. La primera que exista, en ese orden, aparece como botón principal. |
| `socialNote` | no | Texto si la red no es un usuario válido (se muestra sin enlace). |
| `destacado` | no | `true` resalta el negocio en el mapa: logo más grande, aro naranja y nombre siempre visible (hoy, Ñami en la tarima). |
| `color` | sí | Color de marca en formato `#rrggbb`. Pinta su franja en la carpa, el logo de iniciales y la portada generada. |
| `logo` | no | Ruta del logo real. Vacío (`""`) = se dibuja un logo con sus iniciales. |
| `fotos` | no | Lista de fotos reales. La primera es la portada; si hay más de una, aparece una galería. Vacío (`[]`) = portada ilustrada. |
| `catForm` | no | Categoría que eligieron en el formulario. El buscador la usa. |

## 2. Agregar un emprendimiento

1. Copia un bloque completo `{ … }` y pégalo donde quieras que vaya. Separa los bloques con coma `,`.
2. Cambia todos los campos, en especial el `id`, que no puede repetirse.
3. Guarda y revisa con `npm run dev`.

## 3. El plano: carpas, puestos y tarima

El orden de la feria está en `src/data/plano.js`, no en el orden de `emprendimientos.json`:

```js
export const PLANO = {
  tarima: "inicio",          // "inicio" o "final"
  mover_metros: 0,           // corre toda la feria por el separador (+ hacia adelante, − hacia atrás)
  frente_tarima: ["calendulakruzt", "enigmaperfumeria"],   // carpa 15, en medio del sendero frente a la tarima
  derecha: [
    ["lauuaccesorioss", "vivantacoleccion"],                 // carpa 1
    ["colchonesplumoon"],                                    // un solo negocio
  ],
  independiente: ["nuevo:Puesto suelto"],                 // (opcional) puestos sueltos al comienzo de la fila izquierda
  principal: ["nami", "dvisionary", "wips"],               // la tarima: sus puestos (hasta 6) van sobre el escenario
  independiente_derecha: ["nuevo:Ana Jurado"],              // puestos sueltos a la derecha, antes de la carpa 1
  izquierda: [
    ["almiajaboneriaartesanal", ""],                        // "" = puesto libre
    ["sagacaccesorios", "glamorousmakeup15", "kekacordoba", "nuevo:Distribuidora Expresión"],
  ],
  final: ["nuevo:Zona Sport 8", "mimospetahouse"],          // última carpa, en medio al final (la Y)
};
```

- Cada carpa es una lista de 1 a 4 puestos. Todas las carpas miden lo mismo (`CARPA` en `src/config.js`) y se reparten en partes iguales; con 3 o 4 puestos los logos van en zigzag para que no se tapen.
- Cada puesto es el `id` de `emprendimientos.json`, `"nuevo:Nombre"` (puesto reservado para alguien que aún no se inscribe) o `""` (puesto libre).
- Numeración: derecha 1, 2, 3…; luego la carpa frente a la tarima; el puesto independiente (sin número); la izquierda; y la carpa final. La fila derecha arranca a la altura de la primera carpa de la izquierda.
- El número de puesto sale de ese mismo orden.
- La tarima va al **inicio** o al **final**; en los dos casos mira hacia las carpas.
- Un negocio inscrito que no esté en el plano se agrega solo después de la carpa final, y la consola del navegador avisa de ids que no existen o repetidos.
- Después de cambiarlo, publica de nuevo (push a `main`).

> Si imprimes letreros con el número de carpa, hazlo después de cerrar el plano definitivo.

## 4. Quitar un emprendimiento

Borra su bloque completo y revisa que no quede una coma sobrante antes del `]` final.

## 5. Logos y fotos reales

1. Crea la carpeta `imagenes-originales/` en la raíz del proyecto. No hace falta subirla a Git: puedes agregarla a `.gitignore`.
2. Guarda las imágenes con el `id` del emprendimiento:
   - `humodelbarrio-logo.png` → logo. Se recorta cuadrado a 400 × 400, así que mejor si es cuadrado y con el logo centrado.
   - `humodelbarrio-1.jpg` → foto principal (portada).
   - `humodelbarrio-2.jpg`, `humodelbarrio-3.jpg`… → galería (máximo 5).
   - Formatos: `.jpg`, `.png` o `.webp`. Las fotos de iPhone en `.heic` hay que pasarlas antes a `.jpg`.
3. Ejecuta (una sola vez: `pip install pillow`):

   ```bash
   npm run imagenes
   ```

   El script reduce las imágenes, las guarda en `public/img/emprendimientos/` y llena solo los campos `logo` y `fotos` del JSON. Si un archivo no coincide con ningún `id`, te avisa.

**Las imágenes del formulario de Google:** están en tu Google Drive, en las carpetas que creó el formulario (terminan en "(File responses)": una para fotos y otra para logos). Descarga cada una como `.zip` (clic derecho → Descargar) y deja que el script las reparta, sin renombrar nada:

```bash
npm run emparejar -- fotos "Respuestas.xlsx" "carpeta-de-fotos.zip"
```

```bash
npm run emparejar -- logos "Respuestas.xlsx" "carpeta-de-logos.zip" "carpeta-de-fotos.zip"
```

```bash
npm run imagenes
```

Drive nombra los archivos con quien los subió, no con el negocio. Las fotos se emparejan por la hora: se suben al final del formulario, segundos antes de enviarlo. Los logos se suben al principio, minutos antes, y dos personas que se inscriben a la vez se cruzarían; por eso el script de logos también pide el `.zip` de fotos y usa el nombre de quien las subió. Los logos en PDF se pasan a imagen. Un logo alargado no se recorta: se centra entero en el círculo de la app. Al final informa qué respuestas no tienen archivos en el `.zip` y quién subió archivos sin enviar el formulario. Revisa unas cuantas fotos a ojo antes de publicar. Necesita haber corrido antes `npm run importar` (crea `referencias-drive.json`, local, que Git no sube).

## 6. Importar el formulario de inscripción

1. En Google Sheets, abre las respuestas del formulario: **Archivo → Descargar → Microsoft Excel (.xlsx)**. También sirve **Página web (.html)**; si viene en `.zip`, descomprímelo y usa el `.html`.
2. Ejecuta (el Excel necesita `pip install openpyxl`):

   ```bash
   npm run importar -- "Respuestas de formulario.xlsx"
   ```

El importador:
- quita los duplicados (mismo negocio o mismo WhatsApp) y se queda con la respuesta más completa;
- normaliza WhatsApp, redes y precios;
- asigna la categoría según lo que eligieron en el formulario (el mapeo está en `CAT = {…}` dentro de `scripts/importar-formulario.py`);
- **conserva lo que ya editaste a mano** en los negocios existentes (`logo`, `fotos`, `color` y `cat`, por `id`);
- deja al final los emprendimientos que agregaste a mano y que no vienen en el formulario. Usa `--solo-formulario` para quitarlos.
- **el orden del formulario ya no define la carpa**: la carpa y el puesto salen de `src/data/plano.js`; un inscrito nuevo que no esté en el plano queda al final. Con 94 emprendimientos (39 carpas en dos filas) la feria ocupa unos 175 m de los ~335 m del separador de la 20B, así que caben bastantes más; si se inscriben muchos, revisa en el plano que las carpas no se salgan y, si hace falta, reduce `CARPA` en `src/config.js`.

Al terminar muestra un informe con las filas leídas, las importadas y las duplicadas. Revisa los casos raros, como redes mal escritas o precios con errores, y corrígelos a mano en el JSON.

## 7. Textos de la feria y categorías

En `src/config.js`:
- `FERIA.nombre`, `FERIA.lugar` y el mensaje con el que se abre WhatsApp (`mensajeWhatsApp`).
- `CATS`: las categorías y sus nombres. Para agregar una, por ejemplo `mascotas`:
  1. agrégala en `CATS`: `mascotas: { label:'Mascotas' },`;
  2. dale un color en `src/styles.css`: busca `--cat-servicios` y agrega `--cat-mascotas:#…;` en los tres bloques (claro, oscuro automático y oscuro forzado);
  3. usa `"cat": "mascotas"` en el JSON.
- `CARPA`, `TARIMA` y `SENDERO_ANCHO`: tamaños en metros.

El título de la tarjeta inferior ("Feria Emprendedora Guabinas") y el nombre de la pestaña están en `index.html`.
