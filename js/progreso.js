// Avance del estudiante: se guarda en el navegador (localStorage) y, si hay
// URL de Apps Script en config.js, cada evento se envía a la hoja de Google.
const Progreso = (() => {
  const URL_AS = (window.CONFIG && CONFIG.APPS_SCRIPT_URL || "").trim();
  let alumno = localStorage.getItem("oni_alumno") || "";
  let datos = cargar();

  function clave() { return "oni_avance_" + alumno.toLowerCase(); }
  function cargar() {
    if (!alumno) return { items: {} };
    try { return JSON.parse(localStorage.getItem("oni_avance_" + alumno.toLowerCase())) || { items: {} }; }
    catch { return { items: {} }; }
  }
  function guardar() { if (alumno) localStorage.setItem(clave(), JSON.stringify(datos)); }

  function item(id) {
    if (!datos.items[id]) datos.items[id] = { estado: "nuevo", intentos: 0, mejor: 0, total: 0, pistas: 0, pasos: 0, solucion: false, codigo: "", ultimo: null, resuelto: null };
    return datos.items[id];
  }

  // ---------- cola de envío a Google Sheets ----------
  function cola() { try { return JSON.parse(localStorage.getItem("oni_cola")) || []; } catch { return []; } }
  function setCola(c) { localStorage.setItem("oni_cola", JSON.stringify(c)); pintarSync(); }
  function pintarSync() {
    const el = document.getElementById("sync");
    if (!el) return;
    if (!URL_AS) { el.className = "sync"; el.textContent = "solo local"; el.title = "Sin Google Sheet configurado: el avance queda en este navegador."; return; }
    const n = cola().length;
    el.className = "sync " + (n ? "pend" : "ok");
    el.textContent = n ? `${n} por enviar` : "sincronizado";
    el.title = n ? "Hay eventos pendientes; se reenviarán al recuperar conexión." : "Tu avance está guardado en la hoja de la profesora.";
  }
  let enviando = false;
  async function vaciar() {
    if (!URL_AS || enviando) return;
    let c = cola();
    if (!c.length) return pintarSync();
    enviando = true;
    try {
      // Apps Script acepta POST "simple" (text/plain) sin CORS preflight.
      await fetch(URL_AS, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ eventos: c }) });
      const resto = cola().slice(c.length);
      setCola(resto);
    } catch (e) { /* sin conexión: se reintenta luego */ }
    enviando = false;
    pintarSync();
  }
  setInterval(vaciar, 20000);
  window.addEventListener("online", vaciar);

  function evento(tipo, id, titulo, extra) {
    const it = item(id);
    const ev = Object.assign({ uid: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), fecha: new Date().toISOString(), alumno, tipo, id, titulo,
      estado: it.estado, intentos: it.intentos, mejor: it.mejor, total: it.total, pistas: it.pistas, pasos: it.pasos, solucion: it.solucion }, extra || {});
    if (URL_AS) { const c = cola(); c.push(ev); setCola(c); vaciar(); }
  }

  return {
    get alumno() { return alumno; },
    get datos() { return datos; },
    sincroniza: !!URL_AS,
    entrar(nombre) {
      alumno = nombre.trim();
      localStorage.setItem("oni_alumno", alumno);
      datos = cargar();
      evento("ingreso", "-", "Ingreso al sitio");
    },
    salir() { localStorage.removeItem("oni_alumno"); alumno = ""; datos = { items: {} }; },
    item, guardar, pintarSync, vaciar,
    borrador(id, codigo) { const it = item(id); it.codigo = codigo; guardar(); },
    abrir(id, titulo) {
      const it = item(id);
      if (!it.abierto) { it.abierto = new Date().toISOString(); guardar(); evento("abrio", id, titulo); }
    },
    evaluacion(id, titulo, ok, total, codigo, resumen) {
      const it = item(id);
      it.intentos++; it.total = total; it.mejor = Math.max(it.mejor, ok); it.codigo = codigo; it.ultimo = new Date().toISOString();
      const nuevo = ok === total && it.estado !== "resuelto";
      if (ok === total) { it.estado = "resuelto"; if (!it.resuelto) it.resuelto = it.ultimo; }
      else if (it.estado === "nuevo") it.estado = "intentado";
      guardar();
      evento("evaluacion", id, titulo, { aprobados: ok, casos: total, codigo: codigo.slice(0, 40000), detalle: resumen || "" });
      return nuevo;
    },
    pista(id, titulo, n) { const it = item(id); if (n > it.pistas) { it.pistas = n; guardar(); evento("pista", id, titulo, { detalle: "pista " + n }); } },
    paso(id, titulo, n) { const it = item(id); if (n > it.pasos) { it.pasos = n; guardar(); evento("paso_guia", id, titulo, { detalle: "paso " + n }); } },
    solucion(id, titulo) { const it = item(id); if (!it.solucion) { it.solucion = true; guardar(); evento("vio_solucion", id, titulo); } },
    // Recupera el avance guardado en la hoja (por si cambia de computadora)
    async restaurar() {
      if (!URL_AS || !alumno) return false;
      try {
        // Si la hoja tarda más de 8 s, se entra igual con el avance local.
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 8000);
        const r = await fetch(URL_AS + "?accion=avance&alumno=" + encodeURIComponent(alumno), { signal: ctrl.signal });
        clearTimeout(t);
        const j = await r.json();
        if (!j.items) return false;
        for (const [id, s] of Object.entries(j.items)) {
          const it = item(id);
          if (s.estado === "resuelto" || (s.estado === "intentado" && it.estado === "nuevo")) it.estado = s.estado;
          it.intentos = Math.max(it.intentos, s.intentos || 0);
          it.mejor = Math.max(it.mejor, s.mejor || 0);
          it.total = s.total || it.total;
          it.pistas = Math.max(it.pistas, s.pistas || 0);
          it.pasos = Math.max(it.pasos, s.pasos || 0);
          it.solucion = it.solucion || !!s.solucion;
          if (!it.codigo && s.codigo) it.codigo = s.codigo;
          if (s.resuelto && !it.resuelto) it.resuelto = s.resuelto;
        }
        guardar();
        return true;
      } catch (e) { return false; }
    },
    exportar() {
      const blob = new Blob([JSON.stringify({ alumno, exportado: new Date().toISOString(), ...datos }, null, 1)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `avance_${alumno.replace(/\s+/g, "_")}.json`;
      a.click();
    },
  };
})();
