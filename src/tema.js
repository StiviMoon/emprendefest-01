// Tema claro u oscuro: lee los colores de las variables CSS y avisa cuando cambian.
/* ---- Tema (claro / oscuro) ---- */
export const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const themeFns = [];
export const onTheme = (f) => themeFns.push(f);
export function runTheme() { themeFns.forEach(f => f()); document.querySelector('meta[name="theme-color"]')?.setAttribute('content', css('--bg')); }
{ const mq = matchMedia('(prefers-color-scheme: dark)'); mq.addEventListener ? mq.addEventListener('change', runTheme) : mq.addListener(runTheme); }
new MutationObserver(runTheme).observe(document.documentElement, { attributes:true, attributeFilter:['data-theme'] });

