import { defineConfig } from 'vite';

export default defineConfig({
  base: './',                 // rutas relativas: funciona en la raíz del dominio o en una subcarpeta
  build: {
    chunkSizeWarningLimit: 800,   // three.js pesa ~670 KB (170 KB comprimido) y se carga aparte
    outDir: 'dist',
    target: 'es2019',         // celulares con navegadores no tan recientes
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks: { three: ['three'] },   // three.js en un archivo aparte que se carga después
      },
    },
  },
});
