import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// En Vercel, cada archivo de api/ es una función. En el computador (npm run dev) este plugin
// las sirve en /api/<nombre> para probar los votos y los contadores sin instalar nada más.
// Sin variables de Redis usa una copia en memoria, y la clave de estadísticas es "clave-local-feria".
function apiLocal() {
  return {
    name: 'api-local',
    apply: 'serve',
    configureServer(server) {
      if (!process.env.KV_REST_API_URL && !process.env.UPSTASH_REDIS_REST_URL) process.env.FERIA_MEMORIA = '1';
      process.env.FERIA_ESTADISTICAS_CLAVE ||= 'clave-local-feria';
      server.middlewares.use('/api', async (req, res, next) => {
        const nombre = (req.url || '').split('?')[0].replace(/^\//, '');
        if (!/^[a-z]+$/.test(nombre)) return next();
        try {
          const mod = await server.ssrLoadModule(resolve(__dirname, `api/${nombre}.js`));
          const handler = mod[req.method];
          if (!handler) { res.statusCode = 405; return res.end(); }
          const chunks = [];
          for await (const c of req) chunks.push(c);
          const request = new Request(`http://localhost${req.originalUrl}`, {
            method: req.method,
            headers: Object.entries(req.headers).filter(([, v]) => typeof v === 'string'),
            body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks),
          });
          const r = await handler(request);
          res.statusCode = r.status;
          r.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await r.arrayBuffer()));
        } catch (e) {
          if (e?.code === 'ERR_LOAD_URL' || /Failed to load url/.test(e?.message)) return next();
          server.config.logger.error(e?.stack || String(e));
          res.statusCode = 500; res.end();
        }
      });
    },
  };
}

export default defineConfig({
  base: './',                 // rutas relativas: funciona en la raíz del dominio o en una subcarpeta
  plugins: [apiLocal()],
  build: {
    chunkSizeWarningLimit: 800,   // three.js pesa ~670 KB (170 KB comprimido) y se carga aparte
    outDir: 'dist',
    target: 'es2019',         // celulares con navegadores no tan recientes
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        estadisticas: resolve(__dirname, 'estadisticas.html'),
      },
      output: {
        manualChunks: { three: ['three'] },   // three.js en un archivo aparte que se carga después
      },
    },
  },
});
