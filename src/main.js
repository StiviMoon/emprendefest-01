// Punto de entrada. Vite empaqueta todo esto en dist/ con "npm run build".
import './styles.css';
import './tema.js';
// El QR abre el sorteo antes de cargar los datos y el motor del mapa.
const sorteo = document.getElementById('sorteo');
function cargarMapa() {
  import('./interfaz.js').catch(() => {
    const estado = document.getElementById('mstatus');
    estado.hidden = false;
    document.getElementById('mstatusText').textContent = 'No se pudo cargar el mapa.';
    const boton = document.getElementById('mstatusBtn');
    boton.hidden = false;
    boton.textContent = 'Reintentar';
    boton.onclick = () => location.reload();
  });
}
if (sorteo.open) sorteo.addEventListener('close', cargarMapa, { once:true });
else cargarMapa();

// App instalable y con caché para la feria (solo en la versión compilada y con HTTPS o localhost)
if (import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
