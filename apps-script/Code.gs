/**
 * Backend del sitio de entrenamiento ONI · Python.
 * Pégalo en Extensiones > Apps Script de una Hoja de cálculo de Google y
 * despliégalo como "Aplicación web" (ver README.md).
 *
 * Hojas que crea automáticamente:
 *   - Eventos:  una fila por cada acción del estudiante (evaluación, pista, solución...).
 *   - Progreso: una fila por estudiante y ejercicio/problema, con su estado actual.
 */

// Cambia esta clave: la pedirá el panel docente (docente.html).
const CLAVE_DOCENTE = "cambia-esta-clave";

const COL_EVENTOS = ["fecha", "alumno", "tipo", "id", "titulo", "aprobados", "casos", "pistas", "pasos", "vio_solucion", "detalle", "codigo", "uid"];
const COL_PROGRESO = ["alumno", "id", "titulo", "estado", "intentos", "mejor", "total", "pistas", "pasos", "vio_solucion", "primera_vez", "ultima_actividad", "resuelto_en", "ultimo_codigo"];

function hoja_(nombre, columnas) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(nombre);
  if (!sh) {
    sh = ss.insertSheet(nombre);
    sh.appendRow(columnas);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, columnas.length).setFontWeight("bold").setBackground("#0b1f3a").setFontColor("#ffffff");
  }
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const body = JSON.parse(e.postData.contents);
    const eventos = body.eventos || [body];
    const shE = hoja_("Eventos", COL_EVENTOS);
    const shP = hoja_("Progreso", COL_PROGRESO);

    // uids recientes para no duplicar eventos reenviados
    const nE = shE.getLastRow();
    const desde = Math.max(2, nE - 800);
    const uids = new Set(nE >= 2 ? shE.getRange(desde, COL_EVENTOS.length, nE - desde + 1, 1).getValues().map(r => r[0]) : []);

    // índice de la hoja Progreso: "alumno|id" -> fila
    const nP = shP.getLastRow();
    const prog = nP >= 2 ? shP.getRange(2, 1, nP - 1, COL_PROGRESO.length).getValues() : [];
    const idx = {};
    prog.forEach((r, i) => idx[String(r[0]).toLowerCase() + "|" + r[1]] = i);

    const nuevasE = [];
    eventos.forEach(ev => {
      if (ev.uid && uids.has(ev.uid)) return;
      uids.add(ev.uid);
      const fecha = new Date(ev.fecha || Date.now());
      nuevasE.push([fecha, ev.alumno, ev.tipo, ev.id, ev.titulo, ev.aprobados ?? "", ev.casos ?? "", ev.pistas ?? "", ev.pasos ?? "", ev.solucion ? "sí" : "", ev.detalle || "", ev.codigo || "", ev.uid || ""]);
      if (!ev.id || ev.id === "-") return;

      const k = String(ev.alumno).toLowerCase() + "|" + ev.id;
      let r = idx[k];
      if (r === undefined) {
        prog.push([ev.alumno, ev.id, ev.titulo, "nuevo", 0, 0, 0, 0, 0, "", fecha, fecha, "", ""]);
        r = idx[k] = prog.length - 1;
      }
      const f = prog[r];
      const estado = ev.estado || "nuevo";
      if (f[3] !== "resuelto" && (estado === "resuelto" || estado === "intentado")) f[3] = estado;
      f[4] = Math.max(Number(f[4]) || 0, Number(ev.intentos) || 0);
      f[5] = Math.max(Number(f[5]) || 0, Number(ev.mejor) || 0);
      if (ev.total) f[6] = ev.total;
      f[7] = Math.max(Number(f[7]) || 0, Number(ev.pistas) || 0);
      f[8] = Math.max(Number(f[8]) || 0, Number(ev.pasos) || 0);
      if (ev.solucion) f[9] = "sí";
      f[11] = fecha;
      if (f[3] === "resuelto" && !f[12]) f[12] = fecha;
      if (ev.codigo) f[13] = ev.codigo;
    });

    if (nuevasE.length) shE.getRange(shE.getLastRow() + 1, 1, nuevasE.length, COL_EVENTOS.length).setValues(nuevasE);
    if (prog.length) shP.getRange(2, 1, prog.length, COL_PROGRESO.length).setValues(prog);
    return json_({ ok: true, guardados: nuevasE.length });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function filasProgreso_() {
  const sh = hoja_("Progreso", COL_PROGRESO);
  const n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, COL_PROGRESO.length).getValues().map(r => {
    const o = {};
    COL_PROGRESO.forEach((c, i) => o[c] = r[i] instanceof Date ? r[i].toISOString() : r[i]);
    return o;
  });
}

function doGet(e) {
  const p = e.parameter || {};
  if (p.accion === "avance" && p.alumno) {
    // Avance de un estudiante (para restaurarlo en otra computadora)
    const items = {};
    filasProgreso_().filter(r => String(r.alumno).toLowerCase() === String(p.alumno).toLowerCase()).forEach(r => {
      items[r.id] = { estado: r.estado, intentos: r.intentos, mejor: r.mejor, total: r.total, pistas: r.pistas, pasos: r.pasos,
                      solucion: r.vio_solucion === "sí", codigo: r.ultimo_codigo, resuelto: r.resuelto_en || null };
    });
    return json_({ ok: true, items: items });
  }
  if (p.accion === "panel") {
    if (p.clave !== CLAVE_DOCENTE) return json_({ ok: false, error: "Clave incorrecta" });
    const sh = hoja_("Eventos", COL_EVENTOS);
    const n = sh.getLastRow();
    const desde = Math.max(2, n - 400);
    const eventos = n >= 2 ? sh.getRange(desde, 1, n - desde + 1, COL_EVENTOS.length - 2).getValues().map(r => ({
      fecha: r[0] instanceof Date ? r[0].toISOString() : r[0], alumno: r[1], tipo: r[2], id: r[3], titulo: r[4], aprobados: r[5], casos: r[6], detalle: r[10] })) : [];
    return json_({ ok: true, progreso: filasProgreso_(), eventos: eventos.reverse() });
  }
  return json_({ ok: true, mensaje: "Backend del entrenamiento ONI funcionando." });
}
