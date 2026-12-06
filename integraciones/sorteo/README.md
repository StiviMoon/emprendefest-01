# Conectar el sorteo a Google Sheets

1. En la [hoja Formulario](https://docs.google.com/spreadsheets/d/1r1wW3Yc2xCy9KuLXd34LKmtn2D8xx3I6zTubhSeI6B4/edit), cambia **Compartir → Acceso general** a **Restringido**. Conserva acceso únicamente para las personas organizadoras. Si la hoja está publicada en la web, desactiva también esa publicación.
2. Abre **Extensiones → Apps Script**. Añade el contenido de [Registro.gs](./Registro.gs) al proyecto. En **Configuración del proyecto → Propiedades de secuencia de comandos** crea `SORTEO_SCRIPT_TOKEN` con un secreto aleatorio (por ejemplo, el resultado de `openssl rand -hex 32`).
3. En **Implementar → Nueva implementación → Aplicación web**, selecciona ejecutar como la persona propietaria y acceso para cualquier persona. Autoriza el script y copia la URL terminada en `/exec`. El script comprueba el secreto del servidor y el acceso general de la hoja antes de escribir. [Guía de Google Apps Script](https://developers.google.com/apps-script/guides/web)
4. En el proyecto de Vercel configura `SORTEO_SCRIPT_URL` (la URL anterior) y `SORTEO_SCRIPT_TOKEN` (el mismo secreto) como variables del servidor. Aplica el cambio en un nuevo despliegue. Evita el prefijo VITE_ porque publicaría el valor en el navegador.
5. Prueba desde el mapa con datos ficticios. Comprueba la fila en la pestaña **Sorteo EmprendeFest**, que se crea con la primera inscripción confirmada. La última columna es un identificador oculto para que un reintento del mismo envío conserve una sola fila.

## Calificaciones (estrellas) en la misma hoja

El mismo script guarda los votos de estrellas en el mismo archivo. No hace falta Redis.

- **Votos**: una fila por celular y emprendimiento (fecha, emprendimiento, estrellas). Si el visitante cambia su voto, se actualiza su fila; no se suma otra.
- **Calificaciones**: una fila por emprendimiento con **Votos**, **Total estrellas** y **Promedio**, ordenada de más a menos estrellas. La primera fila es el emprendimiento con más estrellas. Se recalcula con cada voto.

Las dos pestañas se crean solas con el primer voto. La app lee los promedios desde la hoja (la CDN de Vercel los guarda 30 s). Si la hoja no responde, el celular conserva el voto y lo reintenta al minuto.

Al actualizar `Registro.gs`:

1. En **Extensiones → Apps Script**, reemplaza el contenido por el de este repositorio y guarda.
2. En **Implementar → Gestionar implementaciones**, edita la implementación activa (lápiz), elige **Versión: Versión nueva** e **Implementar**. No uses «Nueva implementación»: crea otra URL y Vercel seguiría apuntando a la anterior.
