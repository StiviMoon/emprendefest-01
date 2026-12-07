const ARCHIVO = '1r1wW3Yc2xCy9KuLXd34LKmtn2D8xx3I6zTubhSeI6B4';
const TABLA = 'Sorteo EmprendeFest';
const TITULOS = ['Fecha y hora (Colombia)', 'Nombre completo', 'Celular', 'Edad', 'Correo electrónico', 'ID de inscripción'];
const TABLA_VOTOS = 'Votos';
const TITULOS_VOTOS = ['Fecha y hora (Colombia)', 'Emprendimiento', 'Estrellas', 'ID del emprendimiento', 'Celular (ID anónimo)', 'Clave'];
const TABLA_CALIFICACIONES = 'Calificaciones';
const TITULOS_CALIFICACIONES = ['Emprendimiento', 'Votos', 'Total estrellas', 'Promedio', 'ID del emprendimiento'];
const ID = /^[a-z0-9-]{1,80}$/i;

function doPost(e) {
  const responder = datos => ContentService.createTextOutput(JSON.stringify(datos))
    .setMimeType(ContentService.MimeType.JSON);
  const lock = LockService.getScriptLock();
  try {
    const b = JSON.parse(e.postData.contents);
    const secreto = PropertiesService.getScriptProperties().getProperty('SORTEO_SCRIPT_TOKEN');
    if (!secreto || b.token !== secreto) return responder({ ok: false });
    if (DriveApp.getFileById(ARCHIVO).getSharingAccess() !== DriveApp.Access.PRIVATE) return responder({ ok: false });
    const libro = SpreadsheetApp.openById(ARCHIVO);
    if (b.tipo === 'resumen') return responder(resumen(libro));
    lock.waitLock(8000);
    const datos = b.tipo === 'votar' ? votar(libro, b) : { ok: inscribir(libro, b) };
    SpreadsheetApp.flush();
    return responder(datos);
  } catch (error) {
    return responder({ ok: false });
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

// Texto literal para conservar prefijos telefónicos y evitar fórmulas en campos de visitantes.
const literal = valor => valor ? "'" + valor : '';
const ahora = () => Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd HH:mm:ss');

function prepararHoja(libro, nombre, titulos, formato) {
  const hoja = libro.getSheetByName(nombre) || libro.insertSheet(nombre);
  if (!hoja.getLastRow()) {
    hoja.getRange(1, 1, 1, titulos.length).setValues([titulos])
      .setFontWeight('bold').setFontColor('#ffffff').setBackground('#075c43');
    hoja.setFrozenRows(1);
    formato(hoja);
  }
  const columnas = hoja.getRange(1, 1, 1, titulos.length).getValues()[0];
  return titulos.every((titulo, i) => columnas[i] === titulo) ? hoja : null;
}

function inscribir(libro, b) {
  const hoja = prepararHoja(libro, TABLA, TITULOS, h => {
    h.setColumnWidths(1, 3, 185);
    h.setColumnWidth(5, 245);
    h.hideColumns(6);
  });
  if (!hoja) return false;
  const ultima = hoja.getLastRow();
  if (ultima > 1 && hoja.getRange(2, 6, ultima - 1).createTextFinder(b.solicitud).matchEntireCell(true).findNext()) {
    return true;
  }
  hoja.appendRow([ahora(), literal(b.nombre), literal(b.celular), b.edad, literal(b.correo), b.solicitud]);
  return true;
}

const hojaVotos = libro => prepararHoja(libro, TABLA_VOTOS, TITULOS_VOTOS, h => {
  h.setColumnWidth(1, 185);
  h.setColumnWidth(2, 260);
  h.hideColumns(6);
});

// Totales por emprendimiento a partir de la pestaña «Votos»: { id: { nombre, s, n } }.
function totales(hoja) {
  const out = {};
  const ultima = hoja.getLastRow();
  if (ultima < 2) return out;
  hoja.getRange(2, 2, ultima - 1, 3).getValues().forEach(([nombre, estrellas, id]) => {
    const n = Number(estrellas);
    if (!id || !(n >= 1 && n <= 5)) return;
    const t = out[id] || (out[id] = { nombre: String(nombre), s: 0, n: 0 });
    t.s += n; t.n += 1;
  });
  return out;
}

function resumen(libro) {
  const hoja = libro.getSheetByName(TABLA_VOTOS);
  const t = hoja ? totales(hoja) : {};
  const out = {};
  Object.keys(t).forEach(id => out[id] = { s: t[id].s, n: t[id].n });
  return { ok: true, resumen: out };
}

// Un voto por celular y emprendimiento: si el celular vuelve a votar, se cambia su fila.
// Después se reescribe «Calificaciones», ordenada de más a menos estrellas.
function votar(libro, b) {
  const estrellas = Number(b.estrellas);
  if (!ID.test(b.id) || !ID.test(b.dispositivo) || typeof b.nombre !== 'string' || !b.nombre ||
      !Number.isInteger(estrellas) || estrellas < 1 || estrellas > 5) return { ok: false };
  const hoja = hojaVotos(libro);
  if (!hoja) return { ok: false };
  const clave = b.id + '|' + b.dispositivo;
  const fila = [ahora(), literal(b.nombre), estrellas, literal(b.id), literal(b.dispositivo), literal(clave)];
  const ultima = hoja.getLastRow();
  const celda = ultima > 1 && hoja.getRange(2, 6, ultima - 1).createTextFinder(clave).matchEntireCell(true).findNext();
  if (celda) hoja.getRange(celda.getRow(), 1, 1, fila.length).setValues([fila]);
  else hoja.appendRow(fila);

  const t = totales(hoja);
  const tabla = prepararHoja(libro, TABLA_CALIFICACIONES, TITULOS_CALIFICACIONES, h => {
    h.setColumnWidth(1, 260);
    h.hideColumns(5);
  });
  if (tabla) {
    const filas = Object.keys(t).map(id => [literal(t[id].nombre), t[id].n, t[id].s,
      Math.round(t[id].s / t[id].n * 100) / 100, literal(id)])
      .sort((x, y) => y[2] - x[2] || y[3] - x[3]);
    if (tabla.getLastRow() > 1) tabla.getRange(2, 1, tabla.getLastRow() - 1, TITULOS_CALIFICACIONES.length).clearContent();
    if (filas.length) tabla.getRange(2, 1, filas.length, TITULOS_CALIFICACIONES.length).setValues(filas);
  }
  const propio = t[b.id] || { s: 0, n: 0 };
  return { ok: true, s: propio.s, n: propio.n };
}
