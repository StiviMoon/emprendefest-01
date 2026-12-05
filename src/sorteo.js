import './sorteo.css';

const dialogo = document.querySelector('#sorteo');
const form = document.querySelector('#registro-sorteo');
const confirmacion = document.querySelector('#confirmacion-sorteo');
const error = document.querySelector('#error-sorteo');
const enviar = form.querySelector('[type=submit]');
const edad = form.elements.edad;
const ayudaEdad = document.querySelector('#ayuda-edad');
const indicacionEdad = ayudaEdad.textContent;

function mostrarEstadoEdad() {
  const invalida = !edad.validity.valid;
  edad.setAttribute('aria-invalid', String(invalida));
  ayudaEdad.textContent = invalida ? 'Ingresa una edad entera entre 1 y 120.' : indicacionEdad;
}

edad.addEventListener('invalid', mostrarEstadoEdad);
edad.addEventListener('input', () => {
  if (edad.value || edad.getAttribute('aria-invalid') === 'true') mostrarEstadoEdad();
});

let solicitud = crypto.randomUUID();

const entrada = new URL(window.location.href);
if (entrada.searchParams.has('sorteo')) {
  dialogo.showModal();
  entrada.searchParams.delete('sorteo');
  history.replaceState(history.state, '', entrada);
}

document.querySelector('#abrir-sorteo').onclick = () => dialogo.showModal();
document.querySelector('#cerrar-sorteo').onclick = () => dialogo.close();
confirmacion.querySelector('button').onclick = () => dialogo.close();
dialogo.addEventListener('keydown', e => e.stopPropagation());
form.addEventListener('input', () => {
  error.hidden = true;
  for (const campo of form.querySelectorAll('input')) campo.setCustomValidity('');
});
form.addEventListener('submit', async e => {
  e.preventDefault();
  if (enviar.disabled) return;
  const datos = Object.fromEntries(new FormData(form));
  if (!datos.nombre.trim()) form.elements.nombre.setCustomValidity('Escribe tu nombre.');
  if (!/^\+?\d{7,15}$/.test(datos.celular.replace(/[ ()-]/g, ''))) {
    form.elements.celular.setCustomValidity('Escribe un número de celular válido.');
  }
  if (!form.reportValidity()) return;
  enviar.disabled = true;
  enviar.textContent = 'Enviando…';
  error.hidden = true;
  try {
    const res = await fetch('/api/sorteo', { method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...datos, solicitud}), signal:AbortSignal.timeout(20000) });
    const resultado = await res.json();
    if (!res.ok || resultado.ok !== true) throw new Error('Registro sin confirmar');
    form.reset();
    form.hidden = true;
    confirmacion.hidden = false;
    if (dialogo.open) confirmacion.querySelector('h3').focus();
  } catch (errorDeEnvio) {
    error.textContent = 'No pudimos confirmar tu inscripción. Revisa tu conexión y vuelve a intentarlo.';
    error.hidden = false;
  } finally {
    enviar.disabled = false;
    enviar.textContent = 'Participar en el sorteo';
  }
});
dialogo.addEventListener('close', () => {
  if (!confirmacion.hidden) {
    confirmacion.hidden = true;
    form.hidden = false;
    solicitud = crypto.randomUUID();
  }
});
