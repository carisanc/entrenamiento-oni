// Web Worker: ejecuta Python (Pyodide + NumPy) fuera de la página para poder
// detener ciclos infinitos sin congelar el navegador.
const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v0.29.5/full/";
importScripts(PYODIDE_URL + "pyodide.js");

const HARNESS = `
import sys, io, traceback, time
def _ejecutar(code, entrada):
    sys.stdin = io.StringIO(entrada)
    out = io.StringIO()
    viejo = sys.stdout
    sys.stdout = out
    err = tipo = None
    linea = None
    t0 = time.perf_counter()
    try:
        exec(compile(code, "tu_codigo.py", "exec"), {"__name__": "__main__"})
    except SystemExit:
        pass
    except BaseException as e:
        tipo = type(e).__name__
        if isinstance(e, SyntaxError):
            linea = e.lineno
        else:
            for fr in traceback.extract_tb(e.__traceback__):
                if fr.filename == "tu_codigo.py":
                    linea = fr.lineno
        err = "".join(traceback.format_exception_only(type(e), e)).strip()
    finally:
        sys.stdout = viejo
        sys.stdin = sys.__stdin__
    texto = out.getvalue()
    if len(texto) > 2_000_000:
        texto = texto[:2_000_000]
    return [texto, err, tipo, linea, time.perf_counter() - t0]
`;

let py = null;
let numpyListo = Promise.resolve();
const listo = (async () => {
  py = await loadPyodide({ indexURL: PYODIDE_URL });
  py.runPython(HARNESS);
  postMessage({ tipo: "listo" });
  // NumPy se descarga en segundo plano para que el primer "import numpy" sea rápido.
  numpyListo = py.loadPackage("numpy").catch(() => {});
})().catch((e) => postMessage({ tipo: "fallo_carga", msg: String(e) }));

onmessage = async (ev) => {
  const m = ev.data;
  await listo;
  if (m.tipo !== "correr") return;
  try {
    if (/numpy/.test(m.code)) await numpyListo;
    if (/\bimport\s+pandas|\bfrom\s+pandas/.test(m.code)) {
      postMessage({ tipo: "estado", msg: "Cargando pandas (solo la primera vez)..." });
    }
    await py.loadPackagesFromImports(m.code);
  } catch (e) { /* si un paquete no existe, el error saldrá al ejecutar */ }
  const fn = py.globals.get("_ejecutar");
  for (let i = 0; i < m.casos.length; i++) {
    postMessage({ tipo: "inicio_caso", run: m.run, i });
    const rp = fn(m.code, m.casos[i]);
    const r = rp.toJs();
    rp.destroy();
    postMessage({ tipo: "caso", run: m.run, i, salida: r[0], error: r[1], errtipo: r[2], linea: r[3], seg: r[4] });
    if (r[2] === "SyntaxError" || r[2] === "IndentationError" || r[2] === "TabError") {
      postMessage({ tipo: "fin", run: m.run, cortado: true });
      fn.destroy && fn.destroy();
      return;
    }
  }
  fn.destroy && fn.destroy();
  postMessage({ tipo: "fin", run: m.run });
};
