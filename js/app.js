// Aplicación principal: navegación, editor, ejecución y evaluación.
const App = (() => {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = Diagnostico.esc;
  const LIMITE = (CONFIG.LIMITE_SEGUNDOS || 10) * 1000;
  let CURSO = [], PROBS = [], ITEMS = {}, ORDEN = [];
  const casosCache = {};

  // =============================================================== Python
  const Runner = (() => {
    let w = null, listo = false, esperando = [], actual = null, timer = null, runId = 0;
    const subs = new Set();
    function estado(msg, cls) { subs.forEach((f) => f(msg, cls)); }
    function crear() {
      listo = false;
      estado("Cargando Python + NumPy…", "pend");
      w = new Worker("js/runner-worker.js");
      w.onmessage = (ev) => {
        const m = ev.data;
        if (m.tipo === "listo") { listo = true; estado("Python listo", "ok"); esperando.splice(0).forEach((f) => f()); }
        else if (m.tipo === "fallo_carga") estado("No se pudo cargar Python. Revisa tu conexión y recarga la página.", "bad");
        else if (m.tipo === "estado") estado(m.msg, "pend");
        else if (actual && m.run === actual.id) {
          if (m.tipo === "inicio_caso") { clearTimeout(timer); timer = setTimeout(() => expiro(m.i), LIMITE); actual.onInicio && actual.onInicio(m.i); }
          else if (m.tipo === "caso") { clearTimeout(timer); actual.onCaso(m); }
          else if (m.tipo === "fin") { clearTimeout(timer); const a = actual; actual = null; estado("Python listo", "ok"); a.resolve(m); }
        }
      };
    }
    function expiro(i) {
      const a = actual; actual = null;
      w.terminate();
      a.onCaso({ i, salida: "", error: `Tu programa tardó más de ${LIMITE / 1000} s.`, errtipo: "TLE", seg: LIMITE / 1000 });
      a.resolve({ cortado: true, tle: true });
      crear();
    }
    function correr(code, entradas, onCaso, onInicio) {
      return new Promise((resolve) => {
        const go = () => {
          actual = { id: ++runId, onCaso, onInicio, resolve };
          estado("Ejecutando…", "pend");
          w.postMessage({ tipo: "correr", run: actual.id, code, casos: entradas });
        };
        if (!w) crear();
        listo ? go() : esperando.push(go);
      });
    }
    // Python se carga solo cuando se necesita (no en la pantalla de ingreso),
    // para que la descarga no haga lenta la página en computadoras modestas.
    function precargar() { if (!w) setTimeout(() => { if (!w) crear(); }, 300); }
    return { crear, correr, precargar, get listo() { return listo; }, onEstado: (f) => subs.add(f), get ocupado() { return !!actual; } };
  })();

  // =============================================================== datos
  async function cargarDatos() {
    const [c, p] = await Promise.all([fetch("data/curso.json").then((r) => r.json()), fetch("data/problemas.json").then((r) => r.json())]);
    CURSO = c; PROBS = p;
    for (const u of CURSO) u.lecciones.forEach((l, li) => l.ejercicios.forEach((e) => {
      ITEMS[e.id] = Object.assign(e, { tipo: "ej", unidad: u, leccion: l, li });
      ORDEN.push(e.id);
    }));
    for (const p of PROBS) { ITEMS[p.id] = Object.assign(p, { tipo: "prob" }); ORDEN.push(p.id); }
  }
  async function casos(it) {
    if (it.tipo === "ej") return it.casos;
    if (!casosCache[it.id]) casosCache[it.id] = await fetch(`data/casos/${it.id}.json`).then((r) => r.json());
    return casosCache[it.id];
  }
  const estadoDe = (id) => (Progreso.datos.items[id] || {}).estado || "nuevo";
  function avance(ids) { const r = ids.filter((id) => estadoDe(id) === "resuelto").length; return { r, t: ids.length, pct: ids.length ? Math.round((100 * r) / ids.length) : 0 }; }
  const idsUnidad = (u) => u.lecciones.flatMap((l) => l.ejercicios.map((e) => e.id));

  function math(el) {
    if (window.renderMathInElement) renderMathInElement(el, { delimiters: [{ left: "$$", right: "$$", display: true }, { left: "$", right: "$", display: false }], throwOnError: false });
  }
  function toast(msg, ms = 3200) {
    const t = document.createElement("div"); t.className = "toast"; t.innerHTML = msg; document.body.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }
  function pintarCabecera() {
    $("#top").hidden = !Progreso.alumno;
    $("#alumno").textContent = Progreso.alumno;
    $("#titulo").textContent = CONFIG.TITULO || "Entrenamiento OIEC · Python";
    $("#barra-total").style.width = avance(ORDEN).pct + "%";
    Progreso.pintarSync();
  }

  // =============================================================== vistas
  function vLogin() {
    $("#top").hidden = true;
    $("#app").innerHTML = `<div class="login">
      <div class="logo" style="width:56px;height:56px;margin:0 auto 12px;border-radius:14px;background:#0b1f3a;color:#e39b16;display:grid;place-items:center;font:800 22px var(--mono)">py</div>
      <h1 style="margin:0 0 4px">${esc(CONFIG.TITULO)}</h1>
      <p style="color:var(--muted);margin:0 0 20px">Preparación para la ronda final · Python y NumPy</p>
      <div class="card">
        <label for="nom">Tu nombre completo</label>
        <input id="nom" autocomplete="name" placeholder="Ej.: Mateo Pérez">
        <button class="btn pri" style="width:100%;justify-content:center;padding:10px" id="entrar">Entrar</button>
        <p class="aviso" style="margin:14px 0 0">${Progreso.sincroniza ? "Tu avance se guarda en este navegador y se envía a tu profesora para hacer seguimiento." : "Tu avance se guarda en este navegador."} Usa siempre el mismo nombre.</p>
      </div></div>`;
    const go = async () => {
      const n = $("#nom").value.trim();
      if (n.length < 3) return $("#nom").focus();
      $("#entrar").disabled = true;
      $("#entrar").textContent = "Entrando…";
      Progreso.entrar(n);
      await Progreso.restaurar();
      location.hash = "#/inicio"; ruta();
    };
    $("#entrar").onclick = go;
    // Ojo: un manejador on* que devuelve false cancela la tecla; por eso usamos un if.
    $("#nom").addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    $("#nom").focus();
  }

  function tarjetaUnidad(u) {
    const a = avance(idsUnidad(u));
    return `<div class="card unidad ${u.destacada ? "dest" : ""}" onclick="location.hash='#/unidad/${u.id}'">
      <div class="num">UNIDAD ${u.num} ${u.destacada ? '<span class="tag" style="margin-left:6px">Tema 1 · ronda final</span>' : ""}</div>
      <h3>${esc(u.titulo)}</h3><p>${esc(u.resumen)}</p>
      <div class="progreso"><i style="width:${a.pct}%"></i></div><div class="mini">${a.r} de ${a.t} ejercicios</div></div>`;
  }

  function vInicio() {
    const ae = avance(ORDEN.filter((id) => ITEMS[id].tipo === "ej")), ap = avance(PROBS.map((p) => p.id));
    const f26 = PROBS.filter((p) => p.grupo.startsWith("2026"));
    const sigue = ORDEN.find((id) => estadoDe(id) === "intentado") || ORDEN.find((id) => estadoDe(id) === "nuevo");
    $("#app").innerHTML = `
      <div class="hero"><div><h1>Hola, ${esc(Progreso.alumno.split(" ")[0])} 👋</h1>
        <p>Primer tema de la ronda final: <b style="color:#fff">NumPy</b>. Repasa las unidades, practica con los problemas reales de la OIEC y usa el modo guiado cuando te trabes.</p>
        ${sigue ? `<p style="margin-top:14px"><button class="btn amb" onclick="location.hash='#/item/${sigue}'">Continuar: ${esc(ITEMS[sigue].titulo)} →</button></p>` : ""}</div>
        <div class="stats"><div class="stat"><b>${ae.r}/${ae.t}</b><span>Ejercicios</span></div><div class="stat"><b>${ap.r}/${ap.t}</b><span>Problemas OIEC</span></div></div></div>
      <div class="seccion"><h2>Unidades</h2><small>basadas en Fundamentos de Programación (ESPOL)</small></div>
      <div class="grid g3">${CURSO.map(tarjetaUnidad).join("")}</div>
      <div class="seccion"><h2>OIEC 2026 · Fase 1</h2><small>los 5 problemas con soluciones en Python</small></div>
      <div class="lista">${f26.map(filaProb).join("")}</div>
      <p style="margin-top:12px"><a href="#/oni">Ver los ${PROBS.length} problemas OIEC →</a></p>`;
  }

  function vUnidades() {
    $("#app").innerHTML = `<div class="seccion" style="margin-top:0"><h2>Unidades</h2></div><div class="grid g3">${CURSO.map(tarjetaUnidad).join("")}</div>`;
  }

  function filaEj(e) {
    const s = estadoDe(e.id);
    return `<div class="fila" onclick="location.hash='#/item/${e.id}'"><div class="estado ${s === "resuelto" ? "res" : s === "intentado" ? "int" : ""}">${s === "resuelto" ? "✓" : s === "intentado" ? "…" : ""}</div>
      <div><div class="tit">${esc(e.titulo)}</div></div><div class="der"><span class="chip">${e.casos.length} casos</span></div></div>`;
  }
  function filaProb(p) {
    const s = estadoDe(p.id);
    return `<div class="fila" onclick="location.hash='#/item/${p.id}'"><div class="estado ${s === "resuelto" ? "res" : s === "intentado" ? "int" : ""}">${s === "resuelto" ? "✓" : s === "intentado" ? "…" : ""}</div>
      <div><div class="tit">${esc(p.titulo)}</div><div class="meta">${esc(p.grupo)}</div></div>
      <div class="der">${p.sol_np ? '<span class="chip" style="background:#fff4dd;color:#b26b00">NumPy</span>' : ""}${p.temas.slice(0, 2).map((t) => `<span class="chip">${esc(t)}</span>`).join("")}<span class="dif" title="Dificultad">${"●".repeat(p.dif)}${"○".repeat(3 - p.dif)}</span></div></div>`;
  }

  function vUnidad(id) {
    const u = CURSO.find((x) => x.id === id);
    if (!u) return vInicio();
    Runner.precargar();
    $("#app").innerHTML = `<div class="migas"><a href="#/unidades">Unidades</a> / Unidad ${u.num}</div>
      <h1 style="margin:0 0 4px">${esc(u.titulo)}</h1><p style="color:var(--muted);margin:0 0 20px">${esc(u.resumen)}</p>
      ${u.lecciones.map((l, i) => `<div class="card leccion"><h2>${esc(l.titulo)}</h2><div class="teoria">${l.teoria}</div>
        <div class="demo"><div class="bar"><b>Ejemplo</b><span style="color:var(--muted)">edítalo y ejecútalo</span><button class="btn pri" style="margin-left:auto" data-demo="${i}">▶ Ejecutar</button></div>
        <textarea id="demo${i}">${esc(l.ejemplo)}</textarea><pre class="salida" id="demo-out${i}"></pre></div>
        <h3 style="margin:18px 0 8px;font-size:15px">Ejercicios</h3><div class="lista">${l.ejercicios.map(filaEj).join("")}</div>
        ${l.practica && l.practica.length ? `<h3 style="margin:18px 0 6px;font-size:15px">Practica más en omegaUp</h3><p class="aviso" style="margin:0 0 8px">Problemas de la colección <i>Introducción a la programación</i> sobre este tema. Se abren en omegaUp (necesitas una cuenta para enviar).</p><div class="chips-omega">${l.practica.map((p) => `<a class="chip" href="${p.url}" target="_blank" rel="noopener">${esc(p.t)} ↗</a>`).join("")}</div>` : ""}</div>`).join("")}`;
    math($("#app"));
    u.lecciones.forEach((l, i) => {
      const cm = CodeMirror.fromTextArea($("#demo" + i), cmOpts({ viewportMargin: Infinity }));
      $(`[data-demo="${i}"]`).onclick = async () => {
        const out = $("#demo-out" + i); out.textContent = "Ejecutando…";
        await Runner.correr(cm.getValue(), [l.ejemplo_in || ""], (m) => {
          out.textContent = (m.salida || "") + (m.error ? (m.salida ? "\n" : "") + "⚠ " + m.error : "") || "(sin salida)";
        });
      };
    });
  }

  function vOni() {
    const grupos = [...new Set(PROBS.map((p) => p.grupo))];
    let filtro = sessionStorage.getItem("oni_filtro") || "todos";
    const pinta = () => {
      const lista = PROBS.filter((p) => filtro === "todos" || (filtro === "numpy" ? p.sol_np : filtro === "pend" ? estadoDe(p.id) !== "resuelto" : true));
      $("#lst").innerHTML = grupos.map((g) => { const ps = lista.filter((p) => p.grupo === g); return ps.length ? `<div class="seccion"><h2 style="font-size:16px">${esc(g)}</h2><small>${avance(ps.map((p) => p.id)).r}/${ps.length}</small></div><div class="lista">${ps.map(filaProb).join("")}</div>` : ""; }).join("");
      document.querySelectorAll(".filtros button").forEach((b) => b.classList.toggle("act", b.dataset.f === filtro));
    };
    const a = avance(PROBS.map((p) => p.id));
    $("#app").innerHTML = `<h1 style="margin:0 0 4px">Problemas de la OIEC</h1>
      <p style="color:var(--muted);margin:0 0 14px">${PROBS.length} problemas del <a href="https://github.com/OIEC/Banco-de-Pruebas/tree/main/ONI" target="_blank">Banco de Pruebas de OIEC</a> que tienen enunciado, evaluados con sus casos oficiales. Resueltos: <b>${a.r}/${a.t}</b>.</p>
      <div class="filtros"><button data-f="todos">Todos</button><button data-f="numpy">Con versión NumPy</button><button data-f="pend">Pendientes</button></div><div id="lst"></div>`;
    document.querySelectorAll(".filtros button").forEach((b) => (b.onclick = () => { filtro = b.dataset.f; sessionStorage.setItem("oni_filtro", filtro); pinta(); }));
    pinta();
  }

  // =============================================================== espacio de trabajo
  const cmOpts = (x) => Object.assign({ mode: "python", theme: "material-darker", lineNumbers: true, indentUnit: 4, tabSize: 4, matchBrackets: true, autoCloseBrackets: true,
    extraKeys: { Tab: (cm) => cm.somethingSelected() ? cm.indentSelection("add") : cm.replaceSelection("    ", "end"), "Shift-Tab": (cm) => cm.indentSelection("subtract"), "Ctrl-Enter": () => App._run && App._run(), "Cmd-Enter": () => App._run && App._run() } }, x || {});

  function vItem(id) {
    const it = ITEMS[id];
    if (!it) return vInicio();
    Runner.precargar();
    Progreso.abrir(id, it.titulo);
    const st = Progreso.item(id);
    const esProb = it.tipo === "prob";
    const plantilla = esProb ? "# Lee la entrada con input() y escribe la respuesta con print()\n" : it.plantilla;
    const pasos = esProb ? it.pasos : it.pistas.map((p, i) => ({ t: "Pista " + (i + 1), txt: p, code: null }));
    const miga = esProb ? `<a href="#/oni">Problemas OIEC</a> / ${esc(it.grupo)}` : `<a href="#/unidad/${it.unidad.id}">Unidad ${it.unidad.num} · ${esc(it.unidad.titulo)}</a> / ${esc(it.leccion.titulo)}`;
    const sig = ORDEN[ORDEN.indexOf(id) + 1];
    $("#app").innerHTML = `<div class="migas">${miga}</div>
    <div class="ws">
      <section class="panel">
        <div class="tabs" id="tabs-izq">
          <button data-t="enun" class="act">Enunciado</button>
          <button data-t="guia">🧭 Modo guiado</button>
          ${esProb ? `<button data-t="pistas">Pistas <span class="cnt">${it.pistas.length}</span></button>` : ""}
          <button data-t="sol">Solución</button>
        </div>
        <div class="cuerpo" id="izq"></div>
      </section>
      <section class="panel editor-wrap">
        <div class="toolbar">
          <button class="btn" id="b-run" title="Ctrl+Enter">▶ Ejecutar</button>
          <button class="btn pri" id="b-eval">✔ Evaluar con los casos</button>
          <button class="btn" id="b-reset" title="Volver a la plantilla">⟲</button>
          <span class="estado-py" id="estado-py"></span>
        </div>
        <textarea id="code"></textarea>
        <div class="consola">
          <div class="tabs" id="tabs-con"><button data-c="in" class="act">Entrada</button><button data-c="out">Salida</button><button data-c="res">Resultados</button></div>
          <div class="cuerpo" id="con"></div>
        </div>
      </section>
    </div>`;

    // --- panel izquierdo
    const cab = `<div class="cab-prob"><div><h1>${esc(it.titulo)}</h1><div class="sub">${esProb ? esc(it.grupo) + " · " + "●".repeat(it.dif) + "○".repeat(3 - it.dif) : "Ejercicio · " + esc(it.leccion.titulo)}</div></div>
      ${st.estado === "resuelto" ? '<span class="tag" style="margin-left:auto;background:var(--okbg);color:var(--ok)">Resuelto ✓</span>' : ""}</div>`;
    const vistas = {
      enun: () => `${cab}<div class="enun">${it.enunciado}</div>
        ${esProb ? `<p class="aviso" style="margin-top:18px">Se evalúa con <b>${it.ncasos}</b> casos oficiales${it.omitidos ? ` (${it.omitidos} omitidos: ${it.id === "n1p5" ? "mal formados en el repositorio" : "demasiado grandes para el navegador"})` : ""}. <a href="${it.repo}" target="_blank">Ver en GitHub</a></p>` : ""}
        ${sig ? `<p><a href="#/item/${sig}">Siguiente: ${esc(ITEMS[sig].titulo)} →</a></p>` : ""}`,
      guia: () => {
        const n = Math.max(st.pasos, 1);
        return `<p class="aviso" style="margin-top:0">Avanza paso a paso. Intenta escribir el código de cada paso antes de pasar al siguiente.</p>
        <div class="pasos">${pasos.map((p, i) => `<div class="paso ${i >= n ? "bloq" : ""}"><h4>${esc(p.t)}</h4>${i < n ? p.txt + (p.code ? `<pre>${esc(p.code)}</pre><button class="btn" data-ins="${i}">Insertar en el editor</button>` : "") : "<p>…</p>"}</div>`).join("")}</div>
        ${n < pasos.length ? `<p><button class="btn amb" id="b-paso">Siguiente paso →</button></p>` : `<p class="aviso">Terminaste la guía. Pulsa <b>Evaluar</b> para probar con todos los casos.</p>`}
        ${esProb && it.errores.length ? `<h4 style="margin:18px 0 6px">Errores comunes</h4>${it.errores.map((e) => `<div class="pista" style="border-color:#c23b3b;background:#fdeaea">${e}</div>`).join("")}` : ""}`;
      },
      pistas: () => `<p class="aviso" style="margin-top:0">Las pistas van de más general a más concreta. Tu profesora puede ver cuántas usaste.</p>
        ${it.pistas.slice(0, st.pistas).map((p, i) => `<div class="pista"><b>Pista ${i + 1}.</b> ${p}</div>`).join("")}
        ${st.pistas < it.pistas.length ? `<button class="btn amb" id="b-pista">Ver pista ${st.pistas + 1} de ${it.pistas.length}</button>` : `<p class="aviso">Ya viste todas las pistas. Revisa también el modo guiado.</p>`}`,
      sol: () => {
        if (!st.solucion && st.estado !== "resuelto") return `<p>La solución explicada está disponible, pero intenta primero:</p>
          <ul><li>Usar el <b>modo guiado</b> ${esProb ? "y las <b>pistas</b>" : ""}</li><li>Evaluar al menos un intento (llevas ${st.intentos})</li></ul>
          <button class="btn" id="b-sol">Mostrar la solución de todas formas</button><p class="aviso">Se registrará que viste la solución.</p>`;
        const np = it.sol_np;
        return `${esProb ? `<h3 style="margin-top:0">Explicación</h3><div class="enun">${it.explicacion}</div>` : ""}
          <div class="sol-tabs"><button class="btn pri" data-sv="py">Python</button>${np ? '<button class="btn" data-sv="np">Versión NumPy</button>' : ""}</div>
          <pre id="sol-code">${esc(it.sol)}</pre>
          <button class="btn" id="b-cargar">Copiar al editor</button>
          ${esProb ? `<p class="aviso">Solución oficial en C++: <a href="${it.repo}" target="_blank">repositorio OIEC</a>.</p>` : ""}`;
      },
    };
    let tabIzq = "enun";
    function pintarIzq(t) {
      tabIzq = t;
      document.querySelectorAll("#tabs-izq button").forEach((b) => b.classList.toggle("act", b.dataset.t === t));
      $("#izq").innerHTML = vistas[t]();
      math($("#izq"));
      const bp = $("#b-paso"); if (bp) bp.onclick = () => { Progreso.paso(id, it.titulo, Math.max(st.pasos, 1) + 1); if (!esProb) Progreso.pista(id, it.titulo, st.pasos); pintarIzq("guia"); };
      if (t === "guia" && st.pasos < 1) { Progreso.paso(id, it.titulo, 1); if (!esProb) Progreso.pista(id, it.titulo, 1); }
      document.querySelectorAll("[data-ins]").forEach((b) => (b.onclick = () => { const c = pasos[+b.dataset.ins].code; const doc = cm.getDoc(); const fin = doc.getValue().replace(/\s+$/, ""); doc.setValue((fin ? fin + "\n" : "") + c + "\n"); cm.focus(); cm.setCursor(cm.lineCount(), 0); }));
      const bpi = $("#b-pista"); if (bpi) bpi.onclick = () => { Progreso.pista(id, it.titulo, st.pistas + 1); pintarIzq("pistas"); };
      const bs = $("#b-sol"); if (bs) bs.onclick = () => { if (confirm("¿Ver la solución? Quedará registrado en tu avance.")) { Progreso.solucion(id, it.titulo); pintarIzq("sol"); } };
      document.querySelectorAll("[data-sv]").forEach((b) => (b.onclick = () => { $("#sol-code").textContent = b.dataset.sv === "np" ? it.sol_np : it.sol; document.querySelectorAll("[data-sv]").forEach((x) => x.classList.toggle("pri", x === b)); }));
      const bc = $("#b-cargar"); if (bc) bc.onclick = () => { if (confirm("Esto reemplaza tu código actual. ¿Continuar?")) cm.setValue($("#sol-code").textContent); };
    }
    document.querySelectorAll("#tabs-izq button").forEach((b) => (b.onclick = () => pintarIzq(b.dataset.t)));

    // --- editor
    const cm = CodeMirror.fromTextArea($("#code"), cmOpts());
    cm.setValue(st.codigo || plantilla);
    let tGuardar;
    cm.on("change", () => { clearTimeout(tGuardar); tGuardar = setTimeout(() => Progreso.borrador(id, cm.getValue()), 600); });

    // --- consola
    let entradaUsuario = null, salidaTxt = "", resHTML = `<div class="diag"><p class="aviso">Pulsa <b>Evaluar</b> para probar tu código con todos los casos.</p></div>`;
    let tabCon = "in";
    async function pintarCon(t) {
      tabCon = t;
      document.querySelectorAll("#tabs-con button").forEach((b) => b.classList.toggle("act", b.dataset.c === t));
      const el = $("#con");
      if (t === "in") {
        if (entradaUsuario === null) { const cs = await casos(it); entradaUsuario = cs[0] ? cs[0].in : ""; }
        el.innerHTML = `<textarea id="stdin" spellcheck="false" placeholder="Escribe aquí la entrada para ▶ Ejecutar"></textarea>`;
        $("#stdin").value = entradaUsuario;
        $("#stdin").oninput = (e) => (entradaUsuario = e.target.value);
      } else if (t === "out") el.innerHTML = `<pre class="salida-pre">${salidaTxt}</pre>`;
      else { el.innerHTML = resHTML; enlazarRes(); }
    }
    document.querySelectorAll("#tabs-con button").forEach((b) => (b.onclick = () => pintarCon(b.dataset.c)));
    pintarCon("in");

    Runner.onEstado((msg, cls) => { const e = $("#estado-py"); if (e) { e.textContent = msg; e.style.color = cls === "bad" ? "var(--bad)" : cls === "ok" ? "var(--ok)" : "var(--warn)"; } });
    $("#estado-py").textContent = Runner.listo ? "Python listo" : "Cargando Python…";

    async function ejecutar() {
      if (Runner.ocupado) return;
      if (entradaUsuario === null) { const cs = await casos(it); entradaUsuario = cs[0] ? cs[0].in : ""; }
      salidaTxt = "Ejecutando…"; pintarCon("out");
      await Runner.correr(cm.getValue(), [entradaUsuario], (m) => {
        salidaTxt = esc(m.salida || "");
        if (m.error) salidaTxt += `<div class="diag">${m.errtipo === "TLE" ? `<div class="box bad"><b>Tiempo excedido.</b> ¿Hay un <code>while</code> que nunca termina, o un <code>input()</code> esperando datos que no escribiste en Entrada?</div>` : Diagnostico.error(m.errtipo, m.error, m.linea, cm.getValue())}</div>`;
        if (!m.salida && !m.error) salidaTxt = '<span style="color:#8a97ab">(el programa no imprimió nada)</span>';
        pintarCon("out");
      });
    }
    App._run = ejecutar;

    let ultimo = null;
    async function evaluar() {
      if (Runner.ocupado) return;
      const cs = await casos(it);
      const code = cm.getValue();
      const res = cs.map(() => null);
      let actual = -1;
      const pintar = (fin) => {
        const ok = res.filter((r) => r && r.ok).length;
        const fallo = res.findIndex((r) => r && !r.ok);
        let head = fin ? (ok === cs.length ? `<div class="res-head ok"><b>¡Correcto! ${ok}/${cs.length} casos</b></div>` : `<div class="res-head bad"><b>${ok}/${cs.length} casos correctos</b></div>`) : `<div class="res-head"><b>Evaluando… ${res.filter(Boolean).length}/${cs.length}</b></div>`;
        const chips = `<div class="casos">${cs.map((c, i) => `<div class="caso ${res[i] ? (res[i].ok ? "ok" : "bad") : i === actual ? "run" : ""}" data-caso="${i}" title="${esc(c.n)}">${i + 1}</div>`).join("")}</div>`;
        let det = "";
        if (fin) det = detalle(fallo >= 0 ? fallo : null, ok === cs.length);
        resHTML = head + chips + `<div class="diag" id="det">${det}</div>`;
        if (tabCon === "res") { $("#con").innerHTML = resHTML; enlazarRes(); }
      };
      function detalle(i, todo) {
        if (todo) {
          const np = it.sol_np && !/import\s+numpy/.test(code) ? " Este problema tiene una <b>versión NumPy</b> en la pestaña Solución: compárala con la tuya." : "";
          const lento = Math.max(...res.map((r) => r.seg || 0));
          return `<div class="box ok">🎉 Tu solución pasa todos los casos (el más lento tardó ${lento.toFixed(2)} s).${np}</div>`;
        }
        if (i === null) return "";
        const r = res[i], c = cs[i];
        const corto = (s) => (s.length > 3000 ? s.slice(0, 3000) + "\n… (recortado)" : s);
        let h = `<p style="margin:8px 0"><b>Caso ${i + 1}</b> <span class="aviso">(${esc(c.n)})</span> <button class="btn" id="b-usar" data-i="${i}">Usar este caso en Entrada</button></p>`;
        if (r.error) h += r.errtipo === "TLE" ? `<div class="box bad"><b>Tiempo excedido (más de ${LIMITE / 1000} s).</b> Puede ser un ciclo infinito o una solución demasiado lenta para este tamaño de entrada. ${it.tipo === "prob" ? "Revisa los límites del enunciado y piensa en una idea más eficiente (o vectoriza con NumPy)." : ""}</div>` : Diagnostico.error(r.errtipo, r.error, r.linea, code);
        h += `<div class="cmp"><div><span>Entrada</span><pre>${esc(corto(c.in))}</pre></div><div><span>Esperado</span><pre>${esc(corto(c.out))}</pre></div><div><span>Tu salida</span><pre>${esc(corto(r.salida || ""))}</pre></div></div>`;
        if (!r.error) h += Diagnostico.salida(r.salida || "", c.out, code);
        const st2 = Progreso.item(id);
        if (st2.intentos >= 2 && st2.pistas < (it.pistas || []).length && it.tipo === "prob") h += `<div class="box tip">¿Atascado? Abre la pestaña <b>Pistas</b> o el <b>Modo guiado</b>.</div>`;
        return h;
      }
      function enlazar() {
        document.querySelectorAll("[data-caso]").forEach((b) => (b.onclick = () => { const i = +b.dataset.caso; if (res[i]) { $("#det").innerHTML = res[i].ok ? `<p><b>Caso ${i + 1}</b>: correcto ✓ (${res[i].seg.toFixed(2)} s)</p><div class="cmp"><div><span>Entrada</span><pre>${esc(cs[i].in.slice(0, 3000))}</pre></div><div><span>Esperado</span><pre>${esc(cs[i].out.slice(0, 3000))}</pre></div><div><span>Tu salida</span><pre>${esc((res[i].salida || "").slice(0, 3000))}</pre></div></div>` : detalle(i); enlazarUsar(); } }));
        enlazarUsar();
      }
      function enlazarUsar() { const b = $("#b-usar"); if (b) b.onclick = () => { entradaUsuario = cs[+b.dataset.i].in; pintarCon("in"); }; }
      enlazarRes = enlazar;
      pintarCon("res"); pintar(false);
      $("#b-eval").disabled = true;
      const fin = await Runner.correr(code, cs.map((c) => c.in), (m) => {
        const ok = !m.error && Diagnostico.iguales(m.salida || "", cs[m.i].out, it.tol);
        res[m.i] = { ok, salida: m.salida, error: m.error, errtipo: m.errtipo, linea: m.linea, seg: m.seg || 0 };
        pintar(false);
      }, (i) => { actual = i; pintar(false); });
      // casos no ejecutados (error de sintaxis o tiempo excedido) cuentan como fallidos
      res.forEach((r, i) => { if (!r) res[i] = { ok: false, salida: "", error: fin.tle ? "No se ejecutó" : "No se ejecutó por el error anterior", errtipo: fin.tle ? "TLE" : "Omitido", seg: 0 }; });
      const ok = res.filter((r) => r.ok).length;
      pintar(true);
      $("#b-eval").disabled = false;
      const primerFallo = res.findIndex((r) => !r.ok);
      const resumen = primerFallo < 0 ? "todo correcto" : `falla caso ${primerFallo + 1}: ${res[primerFallo].errtipo || "salida distinta"}`;
      const nuevo = Progreso.evaluacion(id, it.titulo, ok, cs.length, code, resumen);
      pintarCabecera();
      if (nuevo) { toast(`🎉 ¡Resolviste <b>${esc(it.titulo)}</b>!`); if (tabIzq === "enun") pintarIzq("enun"); }
    }
    let enlazarRes = () => {};

    $("#b-run").onclick = ejecutar;
    $("#b-eval").onclick = evaluar;
    $("#b-reset").onclick = () => { if (confirm("¿Borrar tu código y volver a la plantilla?")) cm.setValue(plantilla); };
    pintarIzq("enun");
    setTimeout(() => cm.refresh(), 50);
  }

  function vLab() {
    Runner.precargar();
    $("#app").innerHTML = `<h1 style="margin:0 0 4px">Laboratorio</h1><p style="color:var(--muted);margin:0 0 14px">Espacio libre para experimentar con Python y NumPy. No se evalúa.</p>
      <div class="panel editor-wrap" style="height:70vh"><div class="toolbar"><button class="btn pri" id="b-run">▶ Ejecutar</button><span class="estado-py" id="estado-py">Python listo</span></div>
      <textarea id="code"></textarea><div class="consola"><div class="tabs"><button class="act" style="cursor:default">Entrada</button></div><div class="cuerpo" style="display:grid;grid-template-columns:1fr 1fr"><textarea id="stdin" placeholder="Entrada (stdin)"></textarea><pre class="salida-pre" id="out"></pre></div></div></div>`;
    const cm = CodeMirror.fromTextArea($("#code"), cmOpts());
    cm.setValue(localStorage.getItem("oni_lab") || "import numpy as np\n\na = np.arange(10)\nprint(a, a.sum())\n");
    cm.on("change", () => localStorage.setItem("oni_lab", cm.getValue()));
    Runner.onEstado((msg) => { const e = $("#estado-py"); if (e) e.textContent = msg; });
    const run = async () => {
      $("#out").textContent = "Ejecutando…";
      await Runner.correr(cm.getValue(), [$("#stdin").value], (m) => { $("#out").innerHTML = esc(m.salida || "") + (m.error ? `<div class="diag">${m.errtipo === "TLE" ? "Tiempo excedido" : Diagnostico.error(m.errtipo, m.error, m.linea, cm.getValue())}</div>` : ""); });
    };
    App._run = run; $("#b-run").onclick = run;
    setTimeout(() => cm.refresh(), 50);
  }

  function menuCuenta() {
    const m = document.createElement("div");
    m.className = "modal";
    m.innerHTML = `<div class="card"><h3 style="margin-top:0">${esc(Progreso.alumno)}</h3>
      <p class="aviso">${Progreso.sincroniza ? "Tu avance se envía automáticamente a la hoja de tu profesora." : "No hay hoja configurada: tu avance está solo en este navegador. Expórtalo para enviarlo a tu profesora."}</p>
      <p style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="m-exp">⬇ Exportar mi avance</button><button class="btn" id="m-sync">⟳ Sincronizar ahora</button><button class="btn" id="m-out">Cambiar de estudiante</button><button class="btn pri" id="m-cer" style="margin-left:auto">Cerrar</button></p></div>`;
    document.body.appendChild(m);
    m.onclick = (e) => { if (e.target === m) m.remove(); };
    $("#m-cer", m).onclick = () => m.remove();
    $("#m-exp", m).onclick = () => Progreso.exportar();
    $("#m-sync", m).onclick = async () => { await Progreso.vaciar(); await Progreso.restaurar(); toast("Avance sincronizado"); m.remove(); ruta(); };
    $("#m-out", m).onclick = () => { if (confirm("¿Salir? Tu avance queda guardado con tu nombre.")) { Progreso.salir(); m.remove(); location.hash = "#/"; ruta(); } };
  }

  // =============================================================== rutas
  function ruta() {
    App._run = null;
    if (!Progreso.alumno) return vLogin();
    pintarCabecera();
    const [, v, a] = (location.hash || "#/inicio").split("/");
    document.querySelectorAll(".top nav a").forEach((x) => x.classList.toggle("act", x.dataset.n === (v === "unidad" ? "unidades" : v === "item" ? (ITEMS[a] && ITEMS[a].tipo === "prob" ? "oni" : "unidades") : v)));
    document.querySelector("main").style.maxWidth = v === "item" ? "none" : "";
    window.scrollTo(0, 0);
    if (v === "unidades") vUnidades();
    else if (v === "unidad") vUnidad(a);
    else if (v === "oni") vOni();
    else if (v === "item") vItem(a);
    else if (v === "lab") vLab();
    else vInicio();
  }

  async function iniciar() {
    document.title = CONFIG.TITULO || document.title;
    try { await cargarDatos(); }
    catch (e) { $("#app").innerHTML = `<div class="card"><b>No se pudieron cargar los datos.</b><p>Si abriste el archivo directamente (file://), usa GitHub Pages o un servidor local: <code>python -m http.server</code>.</p></div>`; return; }
    window.addEventListener("hashchange", ruta);
    ruta();
    Progreso.vaciar();
  }
  return { iniciar, menuCuenta, _run: null };
})();
App.iniciar();
