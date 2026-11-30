import { readFile, writeFile, mkdir } from 'node:fs/promises';
const core = (await readFile('src/core.mjs', 'utf8')).replace(/^export /gm, '');
const widget = await readFile('src/widget.js', 'utf8');
const css = await readFile('src/widget.css', 'utf8');
await mkdir('dist', { recursive: true });
const script = '/* Touce Circle v1.0.0 — Creada por Touce. Solo consultas GET a Instagram. */\n(() => {\n"use strict";\n' + core + '\nconst WIDGET_CSS = ' + JSON.stringify(css) + ';\n' + widget + '\n})();\n';
await writeFile('dist/touce-circle.js', script);
await writeFile('dist/.nojekyll', '');
console.log('Código autónomo generado: dist/touce-circle.js (' + Math.round(Buffer.byteLength(script) / 1024) + ' KB)');
