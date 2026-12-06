# Conectar el sorteo a Google Sheets

1. En la [hoja Formulario](https://docs.google.com/spreadsheets/d/1r1wW3Yc2xCy9KuLXd34LKmtn2D8xx3I6zTubhSeI6B4/edit), cambia **Compartir → Acceso general** a **Restringido**. Conserva acceso únicamente para las personas organizadoras. Si la hoja está publicada en la web, desactiva también esa publicación.
2. Abre **Extensiones → Apps Script**. Añade el contenido de [Registro.gs](./Registro.gs) al proyecto. En **Configuración del proyecto → Propiedades de secuencia de comandos** crea `SORTEO_SCRIPT_TOKEN` con un secreto aleatorio (por ejemplo, el resultado de `openssl rand -hex 32`).
3. En **Implementar → Nueva implementación → Aplicación web**, selecciona ejecutar como la persona propietaria y acceso para cualquier persona. Autoriza el script y copia la URL terminada en `/exec`. El script comprueba el secreto del servidor y el acceso general de la hoja antes de escribir. [Guía de Google Apps Script](https://developers.google.com/apps-script/guides/web)
4. En el proyecto de Vercel configura `SORTEO_SCRIPT_URL` (la URL anterior) y `SORTEO_SCRIPT_TOKEN` (el mismo secreto) como variables del servidor. Aplica el cambio en un nuevo despliegue. Evita el prefijo VITE_ porque publicaría el valor en el navegador.
5. Prueba desde el mapa con datos ficticios. Comprueba la fila en la pestaña **Sorteo EmprendeFest**, que se crea con la primera inscripción confirmada. La última columna es un identificador oculto para que un reintento del mismo envío conserve una sola fila.

## Calificaciones (estrellas) en la misma hoja

El mismo script guarda también las estrellas de cada emprendimiento, en la pestaña **Calificaciones** del mismo archivo. Hay una fila por emprendimiento con **Votos**, **Total estrellas** y **Promedio**, ordenada de más a menos estrellas: la primera fila es el emprendimiento con más estrellas. La pestaña se crea sola con el primer voto.

La hoja muestra totales, no cada voto suelto: un visitante puede cambiar su voto y no se cuenta dos veces. Los votos se cuentan en el servidor (Redis); si la hoja falla, el voto se guarda igual y la fila se pone al día con el siguiente voto de ese emprendimiento.

Al actualizar `Registro.gs`:

1. En **Extensiones → Apps Script**, reemplaza el contenido de `Registro.gs` por el de este repositorio.
2. En **Implementar → Administrar implementaciones**, edita la implementación actual (lápiz), elige **Versión: Nueva versión** e **Implementar**. Así la URL `/exec` no cambia y no hay que tocar Vercel.
3. Para copiar a la hoja los votos que ya existían antes de este cambio, corre una vez (con el secreto de `SORTEO_SCRIPT_TOKEN`):

   ```sh
   curl -X POST https://<dominio>/api/calificaciones \
     -H "Authorization: Bearer <SORTEO_SCRIPT_TOKEN>" \
     -H "Content-Type: application/json" -d '{"sincronizar":true}'
   ```

   Responde `{"ok":true,"emprendimientos":N}`. Se puede repetir cuando quieras: deja la hoja igual a lo que muestra la app.
