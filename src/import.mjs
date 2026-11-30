import { normalizeUser, compareLists } from './core.mjs';

export const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024;
export const MAX_LIST_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 200;
const MAX_USERS = 250000;

export function listFileInfo(path) {
  const normalized = String(path).replace(/\\/g, '/');
  const basename = normalized.split('/').at(-1);
  const match = /^(followers|following)(?:_(\d+))?\.json$/i.exec(basename);
  if (!match) return null;
  if (normalized.split('/').includes('..')) throw new Error('La ruta de un archivo no es válida. Elegí la exportación original.');
  return { kind: match[1].toLowerCase(), part: match[2] == null ? null : Number(match[2]), directory: normalized.slice(0, -basename.length), basename };
}

function validateParts(entries) {
  const directories = new Set(entries.map(entry => entry.info.directory));
  if (directories.size > 1) throw new Error('Hay listas en carpetas distintas. Usá una sola cuenta y una sola exportación por análisis.');
  for (const kind of ['followers', 'following']) {
    const parts = entries.filter(entry => entry.info.kind === kind).map(entry => entry.info.part);
    const label = kind === 'followers' ? 'seguidores' : 'seguidos';
    if (!parts.length) throw new Error('Falta la lista de ' + label + '. Elegí el ZIP completo o todos los JSON de seguidores y seguidos.');
    if (parts.includes(null)) {
      if (parts.length !== 1) throw new Error('Hay listas de ' + label + ' duplicadas o de distintas exportaciones.');
    } else {
      parts.sort((a, b) => a - b);
      if (parts.some((part, index) => part !== index + 1)) throw new Error('Faltan partes o hay partes repetidas en la lista de ' + label + '. Elegí todas las partes desde la primera.');
    }
  }
}

function usernameFromRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('Una cuenta de la exportación tiene un formato desconocido.');
  const items = record.string_list_data;
  if (!Array.isArray(items) || items.length > 1) throw new Error('El formato de una cuenta no es compatible. Pedí otra exportación en JSON.');
  const value = items[0]?.value;
  const title = record.title;
  let username = typeof value === 'string' && value ? value : typeof title === 'string' && title ? title : '';
  if (!username && typeof items[0]?.href === 'string') {
    try {
      const url = new URL(items[0].href);
      if (url.protocol !== 'https:' || !['instagram.com', 'www.instagram.com'].includes(url.hostname)) throw new Error();
      const match = /^\/(?:_u\/)?([A-Za-z0-9._]{1,30})\/?$/.exec(url.pathname);
      username = match?.[1] || '';
    } catch { throw new Error('Una cuenta no tiene un enlace válido de Instagram.'); }
  }
  return normalizeUser({ username });
}

export function parseExportEntries(entries) {
  if (!entries.length || entries.length > MAX_FILES) throw new Error('No encontramos las listas JSON de seguidores y seguidos, o hay demasiados archivos.');
  const selected = entries.map(entry => ({ ...entry, info: listFileInfo(entry.name) }));
  if (selected.some(entry => !entry.info)) throw new Error('Elegí únicamente following.json y todos los followers*.json, o el ZIP de Instagram.');
  validateParts(selected);
  const followers = new Map(), following = new Map();
  let totalRows = 0;
  for (const entry of selected) {
    let data;
    try { data = JSON.parse(entry.text.replace(/^\uFEFF/, '')); }
    catch { throw new Error(entry.info.basename + ' no contiene JSON válido. Volvé a descargar el archivo original.'); }
    const property = entry.info.kind === 'followers' ? 'relationships_followers' : 'relationships_following';
    const rows = Array.isArray(data) ? data : data?.[property];
    if (!Array.isArray(rows)) throw new Error(entry.info.basename + ' no contiene la lista esperada. No se generó una comparación.');
    totalRows += rows.length;
    if (totalRows > MAX_USERS) throw new Error('Esta exportación supera las 250.000 entradas admitidas por el modo celular.');
    const target = entry.info.kind === 'followers' ? followers : following;
    for (const record of rows) {
      const user = usernameFromRecord(record);
      target.set(user.key, user);
    }
  }
  const order = values => [...values].sort((a, b) => a.key.localeCompare(b.key));
  return {
    lists: compareLists(order(followers.values()), order(following.values())),
    files: selected.map(entry => entry.info.basename)
  };
}

export async function readExportFiles(files, unzipSync, onProgress = () => {}) {
  if (!files.length || files.length > MAX_FILES) throw new Error('Elegí un ZIP o los archivos JSON de tu exportación.');
  const zipFiles = files.filter(file => /\.zip$/i.test(file.name));
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const decode = bytes => {
    try { return decoder.decode(bytes); }
    catch { throw new Error('Un archivo tiene una codificación inválida. Usá la exportación original de Instagram.'); }
  };
  let entries = [];
  if (zipFiles.length) {
    if (files.length !== 1) throw new Error('Elegí un solo ZIP a la vez, sin mezclarlo con otros archivos.');
    const file = zipFiles[0];
    if (file.size > MAX_ARCHIVE_BYTES) throw new Error('El ZIP supera 100 MB. Pedí una exportación solo de “Seguidores y seguidos”, sin fotos ni mensajes.');
    onProgress('Leyendo el ZIP en tu dispositivo…');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let selectedBytes = 0, selectedCount = 0;
    const names = new Set();
    let extracted;
    try {
      extracted = unzipSync(bytes, { filter(info) {
        if (!listFileInfo(info.name)) return false;
        if (names.has(info.name.toLowerCase())) throw new Error('El ZIP contiene listas duplicadas. Usá la exportación original.');
        names.add(info.name.toLowerCase());
        selectedBytes += info.originalSize; selectedCount++;
        if (!Number.isSafeInteger(info.originalSize) || info.originalSize < 0 || selectedBytes > MAX_LIST_BYTES || selectedCount > MAX_FILES) throw new Error('Las listas superan el límite de 25 MB del modo celular.');
        return true;
      } });
    } catch (error) {
      if (error instanceof Error && !('code' in error)) throw error;
      throw new Error('No pudimos abrir este ZIP. Verificá que esté completo y no tenga contraseña.');
    }
    entries = Object.entries(extracted).map(([name, bytes]) => ({ name, text: decode(bytes) }));
    if (!entries.length) throw new Error('El ZIP no contiene followers*.json y following.json. Pedí “Seguidores y seguidos” en formato JSON, no HTML.');
  } else {
    if (files.some(file => !listFileInfo(file.name))) throw new Error('Elegí following.json y todos los followers*.json, o un ZIP con esos archivos.');
    if (files.reduce((sum, file) => sum + file.size, 0) > MAX_LIST_BYTES) throw new Error('Las listas superan el límite de 25 MB del modo celular.');
    onProgress('Leyendo tus listas en este dispositivo…');
    for (const file of files) entries.push({ name: file.name, text: decode(await file.arrayBuffer()) });
  }
  onProgress('Comparando seguidores y seguidos…');
  return parseExportEntries(entries);
}
