// Explica en español por qué falló un caso: errores de Python y diferencias de salida.
const Diagnostico = (() => {
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

  function error(tipo, msg, linea, code) {
    const L = linea ? ` (línea ${linea})` : "";
    const lineaTxt = linea && code ? (code.split("\n")[linea - 1] || "").trim() : "";
    const ver = lineaTxt ? `<pre>${esc(lineaTxt)}</pre>` : "";
    const m = msg || "";
    let exp;
    if (tipo === "SyntaxError") exp = "Python no entiende cómo está escrito el código: revisa paréntesis o comillas sin cerrar, `:` al final de `if`/`for`/`def`/`while`, o un `=` donde iba `==`.";
    else if (tipo === "IndentationError" || tipo === "TabError") exp = "La sangría (espacios al inicio) no es consistente. Todo lo que va dentro de un `if`, `for` o `def` debe tener los mismos 4 espacios.";
    else if (tipo === "NameError") { const v = (m.match(/name '(.+?)'/) || [])[1]; exp = `Usas \`${v || "una variable"}\` pero nunca la creaste (o está mal escrita; Python distingue mayúsculas). ${/^(np|pd)$/.test(v) ? "¿Olvidaste `import numpy as np` / `import pandas as pd`?" : ""}`; }
    else if (tipo === "EOFError") exp = "Intentaste leer con `input()` más líneas de las que tiene la entrada. Revisa cuántas líneas lees: quizá varios números vienen en **una sola línea** y debes usar `split()`.";
    else if (tipo === "ValueError" && /invalid literal for int\(\).*'(.*)'/.test(m)) {
      const t = m.match(/'(.*)'/)[1];
      exp = t.includes(" ") ? `Hiciste \`int(...)\` sobre la línea \`${esc(t)}\`, que tiene **varios valores**. Usa \`map(int, input().split())\`.`
        : t === "" ? "Convertiste a `int` una línea vacía: estás leyendo una línea de más o la entrada no tiene ese dato."
        : t.includes(".") ? `\`${esc(t)}\` tiene decimales: usa \`float(...)\` en lugar de \`int(...)\`.`
        : `\`${esc(t)}\` no es un número entero: revisa qué línea estás leyendo.`;
    }
    else if (tipo === "ValueError" && /unpack/.test(m)) exp = "La cantidad de variables a la izquierda del `=` no coincide con la cantidad de valores de la línea. Ej.: `a, b = map(int, input().split())` necesita exactamente 2 números.";
    else if (tipo === "IndexError") exp = "Accediste a una posición que no existe (por ejemplo `lista[n]` cuando el último índice es `n-1`). Revisa los límites de tus `range` y los `i+1` / `i-1`.";
    else if (tipo === "KeyError") exp = "Buscaste en un diccionario una clave que no existe. Usa `d.get(clave, valor_por_defecto)` o revisa con `if clave in d`.";
    else if (tipo === "TypeError") exp = /concatenate|can only concatenate|unsupported operand/.test(m) ? "Estás mezclando tipos: por ejemplo sumar un `str` con un `int`. Recuerda que `input()` devuelve texto; conviértelo con `int()`." : "Una operación recibió un tipo de dato que no esperaba. Lee el mensaje para ver qué tipos se mezclaron.";
    else if (tipo === "ZeroDivisionError") exp = "Dividiste para cero. Revisa el caso en que el divisor vale 0.";
    else if (tipo === "AttributeError") exp = "Llamaste a un método que ese tipo de dato no tiene (por ejemplo `.split()` sobre un número).";
    else if (tipo === "RecursionError") exp = "Demasiadas llamadas recursivas. Para entradas grandes conviene una solución con ciclos.";
    else if (tipo === "ModuleNotFoundError") exp = "Ese módulo no está disponible aquí. Puedes usar `numpy`, `pandas`, `math`, `collections`, `itertools`, `sys`, etc.";
    else if (tipo === "MemoryError") exp = "Usaste demasiada memoria. ¿Creaste una lista o matriz enorme?";
    else exp = "Tu programa terminó con un error.";
    return `<div class="box bad"><b>${esc(tipo || "Error")}${L}</b>${ver}<div>${mdLite(exp)}</div><details><summary>Mensaje original de Python</summary><pre>${esc(m)}</pre></details></div>`;
  }

  function mdLite(s) { return esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>"); }

  // Compara por tokens (como el juez): espacios y saltos de línea extra no importan.
  // tol: si el ejercicio acepta respuestas reales aproximadas, compara números con ese margen.
  function iguales(a, b, tol) {
    const x = a.trim().split(/\s+/), y = b.trim().split(/\s+/);
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) {
      if (x[i] === y[i]) continue;
      if (tol) {
        const p = Number(x[i]), q = Number(y[i]);
        if (x[i] !== "" && Number.isFinite(p) && Number.isFinite(q) && Math.abs(p - q) <= tol * Math.max(1, Math.abs(q))) continue;
      }
      return false;
    }
    return true;
  }

  function salida(obtenida, esperada, code) {
    const tips = [];
    const o = obtenida.trim(), e = esperada.trim();
    const to = o.split(/\s+/), te = e.split(/\s+/);
    if (!o) tips.push("Tu programa no imprimió nada. ¿Olvidaste el `print`? ¿Está el `print` dentro de un `if` que nunca se cumple?");
    if (/(ingres|introduz|digit|escrib).{0,20}(:|\?)/i.test(o) || /input\(\s*["']/.test(code)) tips.push("No pongas mensajes dentro de `input(\"...\")` ni imprimas instrucciones: el juez solo espera la respuesta.");
    if (o && to.some((t, i) => te[i] !== undefined && /^-?\d+\.0$/.test(t) && t.replace(/\.0$/, "") === te[i])) tips.push("Imprimes `X.0` donde se espera un entero: usaste `/` (división real). Usa `//` o convierte con `int(...)`.");
    if (o && to.length === te.length && to.every((t, i) => t.toLowerCase() === te[i].toLowerCase()) && o !== e) tips.push("Las palabras coinciden salvo **mayúsculas/minúsculas**. Copia el texto exacto del enunciado.");
    if (o && /[\[\](),']/.test(o) && !/[\[\](),']/.test(e)) tips.push("Estás imprimiendo una lista o tupla con corchetes/comas. Usa `print(*lista)` o `\" \".join(...)`.");
    if (o && to.length === te.length && to.some((t, i) => /^-?\d+\.\d+$/.test(t) && /^-?\d+\.\d+$/.test(te[i]) && t !== te[i]) && to.some((t, i) => Math.abs(parseFloat(t) - parseFloat(te[i])) < 0.051)) tips.push("Los decimales casi coinciden: revisa la cantidad de decimales y el redondeo, por ejemplo `f\"{x:.1f}\"`.");
    if (o && to.length !== te.length && !tips.length) tips.push(`Imprimiste ${to.length} valor(es) y se esperaban ${te.length}. Revisa si te falta o sobra algo (o si un \`print\` está dentro de un ciclo).`);
    if (o && to.length === te.length && !tips.length) {
      const i = to.findIndex((t, k) => t !== te[k]);
      tips.push(`El primer valor distinto es el número ${i + 1}: imprimiste \`${esc(to[i]).slice(0, 40)}\` y se esperaba \`${esc(te[i]).slice(0, 40)}\`. Prueba ese caso a mano con el botón “Usar este caso”.`);
    }
    return tips.map((t) => `<div class="box tip">💡 ${mdLite(t)}</div>`).join("");
  }

  return { error, salida, iguales, esc, mdLite };
})();
