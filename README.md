# Touce Circle

**Tu círculo, sin vueltas. Creada por Touce.**

Página y panel para comparar tus seguidores y seguidos de Instagram. En computadora, el código se ejecuta en la consola de Instagram. En celular, la página compara tu exportación de seguidores y seguidos dentro del navegador, sin iniciar sesión.

**Página:** https://TouceArg.github.io/touce-circle/

## Por archivo: computadora, Android y iPhone

**Modo celular:** https://toucearg.github.io/touce-circle/celular.html

1. Desde Instagram, entrá al Centro de cuentas y buscá la descarga o exportación en **Tu información y permisos**.
2. Elegí una cuenta, solo **Seguidores y seguidos**, formato **JSON** y período **Todo el tiempo**. Los nombres de las opciones pueden variar.
3. Cuando Instagram prepare la exportación, descargala en tu teléfono.
4. Abrí el modo celular y seleccioná el ZIP. Si ya está descomprimido, elegí `following.json` y **todos** los `followers_*.json` de la misma exportación.
5. Confirmá que incluiste todas las partes y tocá **Comparar mi círculo**.

Incluye una demo, búsqueda, orden, cinco filtros, paginación, copia y descarga CSV. Los perfiles se abren en Instagram para que hagas los cambios manualmente. No ejecuta acciones sobre Instagram ni aplica pausas a lo que hagas fuera de la página.

El ZIP y los JSON se procesan localmente en un Web Worker; no se suben ni se guardan en el navegador. No solicita credenciales, usa analítica ni carga servicios externos. El resultado permanece en memoria hasta borrar, cerrar o recargar. Los archivos que descargaste o copiaste permanecen donde los guardaste.

Admite ZIP de hasta 100 MB, hasta 25 MB de listas descomprimidas, 200 archivos y 250.000 entradas. Para evitar archivos enormes, exportá solo seguidores y seguidos. Detecta JSON inválido, partes numeradas faltantes, listas duplicadas y múltiples carpetas. No puede detectar que falta la última parte ni verificar que JSON sueltos pertenecen a una sola cuenta o fecha: el usuario debe incluir una exportación completa. Los resultados reflejan el archivo, no el estado actual de la cuenta.

## Computadora: código en Instagram

1. Abrí la página y copiá el código.
2. Entrá a Instagram desde Chrome, con tu sesión iniciada.
3. Abrí la consola: `Ctrl + Shift + J` en Windows/Linux o `Cmd + Option + J` en Mac.
4. Revisá el código, pegalo y presioná Enter.
5. En el panel, tocá **Analizar mi cuenta**.

El panel muestra quién no te sigue de vuelta, seguimientos mutuos, quienes te siguen pero no seguís y las dos listas recibidas. Incluye búsqueda, orden, cuentas conservadas con estrella, copia, CSV, progreso y cancelación. El crédito **Creada por Touce** aparece tanto en la página como en el panel.

Si Instagram responde con HTTP 429, el panel detiene la lectura y deshabilita los reintentos mientras ese panel siga abierto. No anuncia una duración garantizada ni reanuda las consultas automáticamente. Ofrece un enlace al modo de archivo, que funciona también en computadora y no consulta la cuenta. Otros errores de análisis también muestran esa alternativa; una cancelación voluntaria permite volver a empezar. Este cambio no elimina restricciones de Instagram.

## Gestión de seguimientos

Activá **Gestionar seguidos** para habilitar acciones individuales. Cada cuenta requiere confirmación y un contador cancelable de 5 segundos antes de enviar. Una vez enviada, la acción no se puede cancelar ni se presenta como reversible. Si la cuenta es privada, la confirmación informa que volver a seguirla puede requerir aprobación.

Entre acciones se espera al menos 60 segundos, con opciones de 2 o 5 minutos. El vencimiento se guarda en `localStorage`, bajo una clave por identificador de cuenta, y Web Locks coordina las pestañas del mismo origen. La pausa se conserva al recargar y solo puede ampliarse durante una acción. Si el navegador no permite esta coordinación, la gestión queda deshabilitada. Ningún intervalo garantiza evitar restricciones de Instagram.

Solo se actualizan las listas tras una respuesta que confirme `friendship_status.following === false`. Ante un error o resultado incierto se detienen los cambios: hay que revisar Instagram y volver a analizar manualmente. No hay reintentos automáticos ni acciones masivas. La demo simula el flujo sin consultar ni modificar cuentas reales.

## Datos y límites

- El código autónomo no carga dependencias ni servicios externos. Consulta listas con GET y realiza un POST al mismo origen de Instagram únicamente tras confirmar una acción individual.
- Las listas, cuentas conservadas y actividad del panel permanecen en memoria. Solo se guarda localmente el vencimiento de la pausa asociado al ID de cuenta. No se envían listas a GitHub Pages ni se persisten credenciales.
- No ofrece visitantes del perfil. Las métricas disponibles de Meta son agregadas; no inferir visitas a partir de otras interacciones.
- Las consultas internas de Instagram no son una API pública estable. Pueden fallar, cambiar o quedar limitadas.
- Se detiene ante errores, restricciones, páginas repetidas, cambios de cuenta o totales inconsistentes. Si el perfil no informa totales, muestra una advertencia para verificarlos manualmente.
- Es una consulta del estado recibido, no un historial de quién te dejó de seguir. Las relaciones pueden cambiar durante el análisis.

## Desarrollo

Node.js 22 o posterior. La página publicada es estática. La biblioteca MIT `fflate` se distribuye en el mismo sitio para leer ZIP, con su licencia; no usa un CDN.

```sh
npm ci
npm run build
npm test
npm run preview
```

`npm run test:browser` usa Chrome instalado y el servidor de preview en `http://127.0.0.1:4173`. Comprueba la interfaz, la copia del script completo, filtros, CSV y el panel con respuestas de Instagram simuladas. No inicia sesión ni consulta cuentas reales. Las capturas se guardan en `.qa/`, excluida de Git.

`npm run test:management` comprueba la confirmación individual, cancelación antes del envío, bloqueo de cuentas conservadas, pausas al reabrir y en otra pestaña, errores 429, respuestas inciertas y cambios de sesión. Todas las solicitudes de esas pruebas se interceptan: no se ejecutan cambios sobre Instagram real.

`npm run test:mobile` usa el servidor de preview para comprobar la lectura real de ZIP y JSON en un worker, filtros, búsqueda, CSV, copia, borrado, errores y cancelación. Emula pantallas de iPhone y Android en Chrome; no sustituye pruebas en teléfonos físicos ni en Safari real. `npm test` también cubre los distintos formatos JSON, multipartes, archivos dañados y límites de importación.

## Archivos

- `src/core.mjs`: comparación, paginación y comprobaciones de integridad.
- `src/widget.js` y `src/widget.css`: panel, demo y estilos aislados mediante Shadow DOM.
- `src/management.js`: confirmaciones, cancelación previa al envío, conservación de cuentas e historial de acciones de la sesión.
- `src/import.mjs` y `src/import-worker.mjs`: validación y lectura local de exportaciones.
- `dist/celular.html`, `dist/mobile.css` y `dist/mobile.mjs`: interfaz adaptable para comparar desde el teléfono.
- `dist/`: página estática y script autónomo generado.
- `scripts/build.mjs`: ensambla el código que se copia sin depender de un cargador remoto.
- `.github/workflows/pages.yml`: comprueba y publica el contenido de `dist/` en GitHub Pages al actualizar `main`.

## Publicación

En GitHub, **Settings → Pages → Source: GitHub Actions**. El workflow publica la página después de las comprobaciones. Ejecutá `npm run build` tras editar el panel para mantener actualizado el archivo que se distribuye.

Referencias de las consultas: [lectura de seguidores](https://github.com/WackyPingu/instagram-nonmutual-detector), [endpoint de acciones individuales](https://github.com/RanuK12/ig-unfollow). [Métricas oficiales de Instagram](https://developers.facebook.com/documentation/instagram-platform/api-reference/instagram-user/insights). [Documentación de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

Proyecto independiente, sin afiliación con Instagram o Meta. Licencia MIT.
