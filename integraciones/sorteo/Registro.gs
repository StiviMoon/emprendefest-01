const ARCHIVO = '1r1wW3Yc2xCy9KuLXd34LKmtn2D8xx3I6zTubhSeI6B4';
const TABLA = 'Sorteo EmprendeFest';
const TITULOS = ['Fecha y hora (Colombia)', 'Nombre completo', 'Celular', 'Edad', 'Correo electrónico', 'ID de inscripción'];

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
    const hoja = libro.getSheetByName(TABLA) || libro.insertSheet(TABLA);
    if (!hoja.getLastRow()) {
      hoja.getRange(1, 1, 1, TITULOS.length).setValues([TITULOS])
        .setFontWeight('bold').setFontColor('#ffffff').setBackground('#075c43');
      hoja.setFrozenRows(1);
      hoja.setColumnWidths(1, 3, 185);
      hoja.setColumnWidth(5, 245);
      hoja.hideColumns(6);
    }
    const ultima = hoja.getLastRow();
    const columnas = hoja.getRange(1, 1, 1, TITULOS.length).getValues()[0];
    if (!TITULOS.every((titulo, i) => columnas[i] === titulo)) return responder(false);
    if (ultima > 1 && hoja.getRange(2, 6, ultima - 1).createTextFinder(b.solicitud).matchEntireCell(true).findNext()) {
      return responder(true);
    }
    // Texto literal para conservar prefijos telefónicos y evitar fórmulas en campos de visitantes.
    const literal = valor => valor ? "'" + valor : '';
    hoja.appendRow([Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd HH:mm:ss'),
      literal(b.nombre), literal(b.celular), b.edad, literal(b.correo), b.solicitud]);
    SpreadsheetApp.flush();
    return responder(true);
  } catch (error) {
    return responder(false);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}
