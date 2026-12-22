# Entrenamiento ONI · Python

Sitio estático para preparar la ronda final de la ONI en Python, con NumPy como tema principal.

- **Unidades 01–06** basadas en *Fundamentos de Programación* (FIEC · ESPOL), con teoría, ejemplos ejecutables y 33 ejercicios autoevaluados. La unidad de NumPy tiene 5 lecciones y 15 ejercicios; Pandas tiene 2 ejercicios.
- **24 problemas ONI** del [Banco de Pruebas de OIEC](https://github.com/OIEC/Banco-de-Pruebas/tree/main/ONI) que tienen enunciado (2020, 2024 y la Fase 1 de 2026), evaluados con sus casos oficiales. Cada uno trae modo guiado paso a paso, pistas graduadas, errores comunes y una solución explicada en Python (con versión NumPy cuando conviene).
- **Editor en el navegador**: Python 3.13 + NumPy (Pyodide). No hay que instalar nada.
- **Diagnóstico en español** de los errores de Python y de las diferencias de salida (por ejemplo `/` en lugar de `//`, varios números en una línea o mayúsculas).
- **Avance**: se guarda en el navegador y, si lo configuras, también en una Hoja de Google que puedes revisar desde `docente.html`.

## 1. Publicar en GitHub Pages

1. Crea un repositorio nuevo en GitHub (por ejemplo `entrenamiento-oni`).
2. Sube **todo el contenido de esta carpeta** a la raíz del repositorio: *Add file → Upload files* y arrastra los archivos y carpetas.
3. Entra en *Settings → Pages*. En *Source* elige **Deploy from a branch**, rama `main` y carpeta `/ (root)`. Guarda.
4. Espera 1 o 2 minutos. El sitio quedará en `https://TU-USUARIO.github.io/entrenamiento-oni/`.

## 2. Guardar el avance en una Hoja de Google (para monitorear)

1. Crea una Hoja de cálculo nueva en Google Drive (por ejemplo «Avance ONI»).
2. Abre *Extensiones → Apps Script*. Borra el contenido y pega el de `apps-script/Code.gs`.
3. En la línea `const CLAVE_DOCENTE = "cambia-esta-clave";`, pon una clave tuya. Guarda.
4. Pulsa *Implementar → Nueva implementación*. En el tipo elige **Aplicación web** y configura:
   - *Ejecutar como*: **Yo**
   - *Quién tiene acceso*: **Cualquier persona**
5. Pulsa *Implementar*, autoriza los permisos y copia la **URL de la aplicación web** (termina en `/exec`).
6. En `config.js`, pega esa URL en `APPS_SCRIPT_URL` y sube el archivo cambiado al repositorio.

En la hoja aparecerán dos pestañas:
- **Progreso**: una fila por ejercicio, con estado, intentos, mejor puntaje, pistas usadas, si vio la solución y su último código.
- **Eventos**: el registro de cada acción, con fecha y hora.

> Si más adelante cambias `Code.gs`, usa *Implementar → Gestionar implementaciones → Editar → Versión nueva* para que la URL siga siendo la misma.

## 3. Panel docente

Abre `https://TU-USUARIO.github.io/entrenamiento-oni/docente.html` y pega la URL de Apps Script y tu clave. El panel muestra:
- Ejercicios y problemas resueltos.
- Evaluaciones, pistas usadas y soluciones vistas.
- El estado de cada ejercicio y el último código del estudiante.
- La actividad reciente.

El panel se actualiza cada 2 minutos.

**Sin Hoja de Google:** el estudiante puede usar *Cuenta → Exportar mi avance* y enviarte el archivo `.json`. Tú lo abres en el panel con **Abrir archivo de avance**.

## Notas

- El estudiante entra con su nombre. Debe usar siempre el mismo nombre; así, en otra computadora se recupera su avance desde la hoja.
- Los casos se evalúan en el navegador. Se omitieron 6 casos:
  - Uno de «El segundo café más caro» que pesa 38 MB.
  - Cinco del grupo 4 de «El mensajero de Ismaning», que están mal formados en el repositorio (también fallan con la solución oficial).
- Cada caso tiene un tiempo máximo de 10 s (ajustable en `config.js`). Python en el navegador es unas 2 o 3 veces más lento que en el juez.
- Las soluciones están dentro de `data/problemas.json`. Un estudiante curioso podría encontrarlas ahí. El panel solo registra cuando las abre desde el botón **Solución**.
- Pyodide (Python y NumPy) se carga desde `cdn.jsdelivr.net`. CodeMirror y KaTeX vienen incluidos en `vendor/`.
