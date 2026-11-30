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

El panel muestra quién no te sigue de vuelta, seguimientos mutuos y las dos listas completas recibidas. Incluye búsqueda, copia, CSV, progreso y cancelación. El crédito **Creada por Touce** aparece tanto en la página como en el panel.

## Datos y límites

- El código autónomo no carga dependencias ni servicios externos. Solo hace solicitudes GET al mismo origen de Instagram, usando la sesión del navegador.
- Las listas se comparan en memoria; no se envían a GitHub Pages ni se guardan en una base de datos o almacenamiento local.
- No sigue ni deja de seguir cuentas. La demo usa datos ficticios, identificados como ejemplos.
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

## Archivos

- `src/core.mjs`: comparación, paginación y comprobaciones de integridad.
- `src/widget.js` y `src/widget.css`: panel, demo y estilos aislados mediante Shadow DOM.
- `dist/`: página estática y script autónomo generado.
- `scripts/build.mjs`: ensambla el código que se copia sin depender de un cargador remoto.
- `.github/workflows/pages.yml`: comprueba y publica el contenido de `dist/` en GitHub Pages al actualizar `main`.

## Publicación

En GitHub, **Settings → Pages → Source: GitHub Actions**. El workflow publica la página después de las comprobaciones. Ejecutá `npm run build` tras editar el panel para mantener actualizado el archivo que se distribuye.

Referencia del mecanismo de consultas: [implementación pública de consulta de seguidores](https://github.com/WackyPingu/instagram-nonmutual-detector). [Documentación de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

Proyecto independiente, sin afiliación con Instagram o Meta. Licencia MIT.
