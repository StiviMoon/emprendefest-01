const ARCHIVO = '1r1wW3Yc2xCy9KuLXd34LKmtn2D8xx3I6zTubhSeI6B4';
const TABLA = 'Sorteo EmprendeFest';
const TITULOS = ['Fecha y hora (Colombia)', 'Nombre completo', 'Celular', 'Edad', 'Correo electrónico', 'ID de inscripción'];
const TABLA_CALIFICACIONES = 'Calificaciones';
const TITULOS_CALIFICACIONES = ['Emprendimiento', 'Votos', 'Total estrellas', 'Promedio', 'Última actualización (Colombia)', 'ID del emprendimiento'];

function doPost(e) {
  const responder = ok => ContentService.createTextOutput(JSON.stringify({ ok }))
    .setMimeType(ContentService.MimeType.JSON);
  const lock = LockService.getScriptLock();
  try {
    const b = JSON.parse(e.postData.contents);
    const secreto = PropertiesService.getScriptProperties().getProperty('SORTEO_SCRIPT_TOKEN');
    if (!secreto || b.token !== secreto) return responder(false);
    if (DriveApp.getFileById(ARCHIVO).getSharingAccess() !== DriveApp.Access.PRIVATE) return responder(false);
    lock.waitLock(4000);
    const libro = SpreadsheetApp.openById(ARCHIVO);
    const ok = b.tipo === 'calificaciones' ? guardarCalificaciones(libro, b.filas) : inscribir(libro, b);
    SpreadsheetApp.flush();
    return responder(ok);
  } catch (error) {
    return responder(false);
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

// Una fila por emprendimiento con los totales que lleva el servidor (no votos sueltos:
// un visitante puede cambiar su voto). Queda ordenada de más a menos estrellas.
function guardarCalificaciones(libro, filas) {
  if (!Array.isArray(filas) || !filas.length || filas.length > 500) return false;
  const validas = filas.filter(f => f && /^[a-z0-9-]{1,80}$/i.test(f.id) && typeof f.nombre === 'string' &&
    Number.isInteger(f.s) && Number.isInteger(f.n) && f.n >= 0 && f.s >= 0);
  if (validas.length !== filas.length) return false;
  const hoja = prepararHoja(libro, TABLA_CALIFICACIONES, TITULOS_CALIFICACIONES, h => {
    h.setColumnWidth(1, 260);
    h.setColumnWidth(5, 185);
    h.hideColumns(6);
  });
  if (!hoja) return false;
  const fecha = ahora();
  validas.forEach(f => {
    const valores = [[literal(f.nombre), f.n, f.s, f.n ? Math.round(f.s / f.n * 100) / 100 : 0, fecha, f.id]];
    const ultima = hoja.getLastRow();
    const celda = ultima > 1 && hoja.getRange(2, 6, ultima - 1).createTextFinder(f.id).matchEntireCell(true).findNext();
    if (celda) hoja.getRange(celda.getRow(), 1, 1, valores[0].length).setValues(valores);
    else hoja.appendRow(valores[0]);
  });
  const ultima = hoja.getLastRow();
  if (ultima > 2) hoja.getRange(2, 1, ultima - 1, TITULOS_CALIFICACIONES.length)
    .sort([{ column: 3, ascending: false }, { column: 4, ascending: false }]);
  return true;
}
