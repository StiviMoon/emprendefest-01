# Publicar la feria

La app compilada es una carpeta de archivos estáticos, **`dist/`**, que funciona en cualquier servidor web. No necesita Node.js ni base de datos en el servidor.

```bash
npm run build
```

Antes de cada publicación **sube `VERSION` en `public/sw.js`** (`feria-guabinas-1` → `feria-guabinas-2`) y vuelve a compilar. Si no lo haces, los celulares que ya tienen la app pueden seguir viendo la versión anterior un tiempo.

> **HTTPS es obligatorio** para que la app se pueda instalar en el celular y funcione sin señal. Sin HTTPS el mapa abre igual, pero sin esas dos funciones.

---

## Vercel (la opción que usa este proyecto)

1. Sube el código: `git push -u origin main`.
2. En https://vercel.com/new importa `StiviMoon/emprendefest-01` y pulsa **Deploy**. No hay variables de entorno: `vercel.json` ya define compilación, salida y caché.
3. Cada `git push` a `main` publica solo.

---

## Opción A: servidor propio con Nginx (VPS Ubuntu o Debian)

1. Instala Nginx:

   ```bash
   sudo apt update && sudo apt install -y nginx
   ```

2. Sube la carpeta `dist/` desde tu computador. Cambia `usuario` e `ip-del-servidor`:

   ```bash
   rsync -av --delete dist/ usuario@ip-del-servidor:/var/www/feria-guabinas/
   ```

   (o con `scp -r dist/* …`, o con FileZilla).
3. Copia `deploy/nginx.conf` a `/etc/nginx/sites-available/feria-guabinas` y cambia `feria.tudominio.com` por tu dominio.
4. Actívalo:

   ```bash
   sudo ln -s /etc/nginx/sites-available/feria-guabinas /etc/nginx/sites-enabled/
   ```

   ```bash
   sudo nginx -t && sudo systemctl reload nginx
   ```

5. En tu proveedor de dominio, apunta el dominio (registro `A`) a la IP del servidor.
6. Activa HTTPS gratis con Let's Encrypt:

   ```bash
   sudo apt install -y certbot python3-certbot-nginx
   ```

   ```bash
   sudo certbot --nginx -d feria.tudominio.com
   ```

**Para actualizar:** `npm run build` y repite el `rsync` del paso 2. No hay que reiniciar nada.

### Con Docker (opcional)
Si tu servidor usa Docker, una imagen mínima basta:

```Dockerfile
FROM nginx:1.27-alpine
COPY dist/ /usr/share/nginx/html/
```

## Opción B: Apache u hosting compartido (cPanel)

1. Copia `deploy/.htaccess` dentro de `dist/`.
2. Sube **el contenido** de `dist/` (no la carpeta en sí) a `public_html/` o a una subcarpeta (por ejemplo `public_html/feria/`) con el Administrador de archivos o por FTP. La app funciona en una subcarpeta sin cambiar nada.
3. Activa el certificado SSL gratuito desde cPanel (AutoSSL o Let's Encrypt).

## Opción C: GitHub Pages (gratis)

1. Sube el proyecto a un repositorio de GitHub (ver el README).
2. En el repositorio: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Cada `git push` a `main` ejecuta `.github/workflows/deploy.yml` (créalo copiando `deploy/github-pages.yml`), que compila y publica. La dirección queda como `https://TU_USUARIO.github.io/feria-guabinas/`.
4. Para usar tu propio dominio, configúralo en **Settings → Pages → Custom domain**.

## Opción D: Netlify (gratis)

- **Netlify:** arrastra la carpeta `dist/` a https://app.netlify.com/drop. Para que se publique solo con GitHub, conecta el repositorio con comando de build `npm run build` y carpeta `dist`.

---

## Después de publicar

- Abre la dirección en el celular. En Android, Chrome ofrece **"Instalar app"**. En iPhone: Compartir → **"Agregar a inicio"**.
- Imprime un **código QR** con la dirección para la entrada de la feria y las carpas. Para un emprendimiento en particular, usa el enlace directo: `https://feria.tudominio.com/#e-humodelbarrio` (el `id` está en el JSON).
- Si cambias el ícono, reemplaza `public/icon.svg`, `public/icon-192.png` e `public/icon-512.png` con el mismo tamaño en píxeles.

## Si algo no se ve

| Síntoma | Qué revisar |
|---|---|
| Página en blanco | Abre la consola del navegador (F12). Casi siempre es una ruta: sube el **contenido** de `dist/`, no los archivos de `src/`. |
| Se ve la versión vieja | Sube `VERSION` en `public/sw.js`, compila y vuelve a subir. En el celular, cierra y abre la app. |
| Aviso "Te mostramos el plano" | El celular no permitió el 3D (WebGL). El plano 2D funciona igual. El texto "Motivo" indica la causa. |
| No aparece "Instalar app" | La dirección debe ser `https://` y el `manifest.webmanifest` debe cargar (pestaña Red de la consola). |
