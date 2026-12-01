// Punto de entrada. Vite empaqueta todo esto en dist/ con "npm run build".
import './styles.css';
import './tema.js';
import './interfaz.js';

// App instalable y con caché para la feria (solo en la versión compilada y con HTTPS o localhost)
if (import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
