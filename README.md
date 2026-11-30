# Touce Circle

**Tu círculo, sin vueltas. Creada por Touce.**

Página y panel para comparar tus seguidores y seguidos de Instagram. El sitio ofrece una demo interactiva y un botón para copiar el código completo, que se ejecuta en la consola de Instagram.

**Página:** https://TouceArg.github.io/touce-circle/

## Uso

1. Abrí la página y copiá el código.
2. Entrá a Instagram desde Chrome, con tu sesión iniciada.
3. Abrí la consola: `Ctrl + Shift + J` en Windows/Linux o `Cmd + Option + J` en Mac.
4. Revisá el código, pegalo y presioná Enter.
5. En el panel, tocá **Analizar mi cuenta**.

El panel muestra quién no te sigue de vuelta, seguimientos mutuos, quienes te siguen pero no seguís y las dos listas recibidas. Incluye búsqueda, orden, cuentas conservadas con estrella, copia, CSV, progreso y cancelación. El crédito **Creada por Touce** aparece tanto en la página como en el panel.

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

Node.js 22 o posterior. La página publicada no necesita dependencias de ejecución.

```sh
npm ci
npm run build
npm test
npm run preview
```

`npm run test:browser` usa Chrome instalado y el servidor de preview en `http://127.0.0.1:4173`. Comprueba la interfaz, la copia del script completo, filtros, CSV y el panel con respuestas de Instagram simuladas. No inicia sesión ni consulta cuentas reales. Las capturas se guardan en `.qa/`, excluida de Git.

`npm run test:management` comprueba la confirmación individual, cancelación antes del envío, bloqueo de cuentas conservadas, pausas al reabrir y en otra pestaña, errores 429, respuestas inciertas y cambios de sesión. Todas las solicitudes de esas pruebas se interceptan: no se ejecutan cambios sobre Instagram real.

## Archivos

- `src/core.mjs`: comparación, paginación y comprobaciones de integridad.
- `src/widget.js` y `src/widget.css`: panel, demo y estilos aislados mediante Shadow DOM.
- `src/management.js`: confirmaciones, cancelación previa al envío, conservación de cuentas e historial de acciones de la sesión.
- `dist/`: página estática y script autónomo generado.
- `scripts/build.mjs`: ensambla el código que se copia sin depender de un cargador remoto.
- `.github/workflows/pages.yml`: comprueba y publica el contenido de `dist/` en GitHub Pages al actualizar `main`.

## Publicación

En GitHub, **Settings → Pages → Source: GitHub Actions**. El workflow publica la página después de las comprobaciones. Ejecutá `npm run build` tras editar el panel para mantener actualizado el archivo que se distribuye.

Referencias de las consultas: [lectura de seguidores](https://github.com/WackyPingu/instagram-nonmutual-detector), [endpoint de acciones individuales](https://github.com/RanuK12/ig-unfollow). [Métricas oficiales de Instagram](https://developers.facebook.com/documentation/instagram-platform/api-reference/instagram-user/insights). [Documentación de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

Proyecto independiente, sin afiliación con Instagram o Meta. Licencia MIT.
