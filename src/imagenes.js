// Logos y portadas. Si el emprendimiento tiene "logo" o "fotos" en el JSON, se usan esas imágenes;
// si no, se dibuja un logo con sus iniciales y una portada ilustrada con su color.
import { SHOPS } from './datos.js';

/* =====================================================================
   6. LOGOS Y FOTOS (ilustraciones de ejemplo; el organizador sube las reales)
   ===================================================================== */
export const svgUri = (s) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
export const initials = (s) => s.name.replace(/&/g, ' ').split(/\s+/).filter(w => (w.length > 2 || /^[A-ZÁÉÍÓÚÑ]{2}$/.test(w)) && !/\d/.test(w) && !/^(del|las|los|que|and|the)$/i.test(w)).map(w => w.replace(/^[^A-Za-zÁÉÍÓÚÑáéíóúñ]+/, '')).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || s.name.slice(0, 2).toUpperCase();
export function logoSVG(s, i) {
  const c = s.color, ini = initials(s), k = i % 3;
  const shape = k === 0 ? `<rect width="100" height="100" fill="${c}"/>`
    : k === 1 ? `<rect width="100" height="100" fill="${c}"/><circle cx="50" cy="50" r="38" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="3"/>`
    : `<rect width="100" height="100" fill="#fff"/><circle cx="50" cy="50" r="42" fill="${c}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${shape}<text x="50" y="62" text-anchor="middle" font-family="Avenir Next,Segoe UI,Helvetica,Arial,sans-serif" font-weight="800" font-size="${ini.length > 1 ? 34 : 42}" fill="#fff" letter-spacing="-1">${ini}</text></svg>`;
}
export const ITEMS = {
  comida: `<circle cx="160" cy="124" r="9" fill="#f3e3c3"/><circle cx="182" cy="124" r="9" fill="#e9c98f"/><rect x="200" y="112" width="14" height="20" rx="3" fill="#fff"/><rect x="220" y="112" width="14" height="20" rx="3" fill="#ffe2b8"/><circle cx="246" cy="124" r="9" fill="#f3e3c3"/>`,
  belleza:`<rect x="160" y="108" width="10" height="24" rx="3" fill="#fff"/><rect x="176" y="114" width="10" height="18" rx="3" fill="#ffd1e3"/><rect x="192" y="104" width="12" height="28" rx="4" fill="#fff"/><circle cx="222" cy="124" r="9" fill="#ffc0d6"/><rect x="236" y="110" width="8" height="22" rx="3" fill="#fff"/>`,
  moda:   `<path d="M160 108l8-4h10l8 4-4 8h-4v16h-16v-16h-4z" fill="#fff"/><path d="M200 108l8-4h10l8 4-4 8h-4v16h-16v-16h-4z" fill="#e8f1f8"/><circle cx="244" cy="122" r="9" fill="none" stroke="#fff" stroke-width="3"/>`,
  salud:  `<rect x="158" y="112" width="22" height="20" rx="3" fill="#fff"/><rect x="186" y="106" width="14" height="26" rx="4" fill="#d8f2e6"/><rect x="206" y="114" width="20" height="18" rx="3" fill="#fff"/><circle cx="240" cy="122" r="10" fill="#c8ecd9"/>`,
  servicios: `<rect x="158" y="112" width="30" height="20" rx="3" fill="#fff"/><rect x="196" y="106" width="22" height="26" rx="3" fill="#dff3ec"/><circle cx="236" cy="122" r="10" fill="#fff"/>`,
  tienda: `<path d="M158 132l8-22h16l8 22z" fill="#f1d9b5"/><rect x="196" y="110" width="20" height="22" rx="3" fill="#fff"/><circle cx="232" cy="120" r="12" fill="#e6d4ff"/><rect x="246" y="116" width="8" height="16" rx="2" fill="#fff"/>`,
};
export function coverSVG(s) {
  const c = s.color, id = s.id;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice">
  <defs><linearGradient id="sk${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".22"/><stop offset="1" stop-color="${c}" stop-opacity=".06"/></linearGradient></defs>
  <rect width="400" height="200" fill="#fbfaf7"/><rect width="400" height="200" fill="url(#sk${id})"/>
  <path d="M110 70 L200 28 L290 70 Z" fill="#fff" stroke="#e3e3de" stroke-width="2"/>
  <rect x="114" y="70" width="172" height="12" fill="${c}"/>
  <rect x="118" y="82" width="4" height="92" fill="#b9c0c3"/><rect x="278" y="82" width="4" height="92" fill="#b9c0c3"/>
  <rect x="148" y="94" width="104" height="40" rx="4" fill="#fff" opacity=".9"/>
  ${ITEMS[s.cat]}
  <rect x="128" y="134" width="144" height="40" rx="4" fill="${c}"/>
  <text x="200" y="159" text-anchor="middle" font-family="Avenir Next,Segoe UI,Helvetica,Arial,sans-serif" font-weight="800" font-size="${s.name.length > 16 ? 12 : 14}" fill="#fff"${s.name.length > 20 ? ' textLength="134" lengthAdjust="spacingAndGlyphs"' : ''}>${s.name.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>
  <rect y="174" width="400" height="26" fill="#e9e4d6"/></svg>`;
}
SHOPS.forEach((s, i) => { s.logoUrl = svgUri(logoSVG(s, i)); s.coverUrl = svgUri(coverSVG(s)); });
export const logoImg = (s) => `<img src="${s.logo || s.logoUrl}" alt="" draggable="false">`;
// Sin fotos pero con logo: la portada es el propio logo sobre su versión desenfocada.
export const soloLogo = (s) => !s.fotos.length && !!s.logo;
export const coverImg = (s) => soloLogo(s)
  ? `<span class="cover-logo"><img class="bg" src="${s.logo}" alt="" draggable="false"><img class="fg" src="${s.logo}" alt="Logo de ${s.name.replace(/"/g, '')}" draggable="false"></span>`
  : `<img src="${s.fotos[0] || s.coverUrl}" alt="Foto de ${s.name.replace(/"/g, '')}" draggable="false">`;
