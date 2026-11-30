import { compareLists, normalizeUser, toCsv } from './core.mjs';

const $ = id => document.getElementById(id);
const labels = { nonMutual: 'No te siguen', mutual: 'Mutuos', fans: 'No seguís', followers: 'Seguidores', following: 'Seguidos' };
const explanations = { nonMutual: 'Los seguís, pero no aparecen en tu lista de seguidores.', mutual: 'Se siguen mutuamente según estas listas.', fans: 'Te siguen y no aparecen en tu lista de seguidos.', followers: 'Todas las cuentas de tu lista de seguidores.', following: 'Todas las cuentas de tu lista de seguidos.' };
let files = [], worker = null, lists = null, isDemo = false, active = 'nonMutual', currentPage = 1, toastTimer;
const pageSize = 30;
const number = value => value.toLocaleString('es-AR');

function notice(message, error = false) {
  $('import-status').textContent = message;
  $('import-status').dataset.error = String(error);
}
function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message; $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5000);
}
function controls() {
  $('analyze').disabled = !!worker || !files.length || !$('complete-export').checked;
  $('export-files').disabled = !!worker;
  $('complete-export').disabled = !!worker;
  $('demo').disabled = !!worker;
  $('cancel').hidden = !worker;
  $('import-form').setAttribute('aria-busy', String(!!worker));
  $('analyze').textContent = worker ? 'Comparando…' : 'Comparar mi círculo';
}
function selectFiles(next) {
  if (worker) return;
  files = [...next];
  $('complete-export').checked = false;
  $('selected-files').textContent = files.length ? files.map(file => file.name).join(' · ') : 'Todavía no elegiste un archivo.';
  $('file-title').textContent = files.length === 1 ? 'Tu archivo está listo' : files.length ? number(files.length) + ' archivos seleccionados' : 'Elegí el archivo de Instagram';
  notice(''); controls();
}
$('export-files').addEventListener('change', event => selectFiles(event.target.files));
$('complete-export').addEventListener('change', controls);
for (const type of ['dragover', 'dragleave', 'drop']) $('file-drop').addEventListener(type, event => {
  event.preventDefault();
  $('file-drop').classList.toggle('dragging', type === 'dragover' && !worker);
  if (type === 'drop') selectFiles(event.dataTransfer.files);
});
function stopWorker() { worker?.terminate(); worker = null; controls(); }
function failed(message) { stopWorker(); notice(message, true); }
$('import-form').addEventListener('submit', event => {
  event.preventDefault();
  if (worker || !files.length || !$('complete-export').checked) return;
  notice('Preparando la comparación en tu dispositivo…');
  try {
    worker = new Worker(new URL('./import-worker.mjs', import.meta.url), { type: 'module' });
    const running = worker;
    worker.onmessage = event => {
      if (running !== worker) return;
      const { type, message, result } = event.data;
      if (type === 'progress') notice(message);
      if (type === 'error') failed(message);
      if (type === 'result') { stopWorker(); showResult(result.lists, false, result.files.length); }
    };
    worker.onerror = event => { event.preventDefault(); if (running === worker) failed('No pudimos iniciar la lectura. Probá abrir el enlace en Safari o Chrome actualizado y elegí de nuevo el archivo.'); };
    worker.onmessageerror = () => { if (running === worker) failed('No pudimos leer el resultado. Volvé a elegir los archivos.'); };
    controls(); worker.postMessage({ files });
  } catch { failed('Tu navegador no pudo iniciar la lectura local. Abrí este enlace en Safari o Chrome actualizado.'); }
});
$('cancel').addEventListener('click', () => { stopWorker(); notice('Análisis cancelado. Podés volver a elegir los archivos.'); });

function showResult(next, demo, fileCount = 0) {
  lists = next; isDemo = demo; active = 'nonMutual'; currentPage = 1;
  files = []; $('export-files').value = ''; $('complete-export').checked = false;
  $('search').value = ''; $('sort').value = 'az';
  $('import-card').hidden = true; $('results').hidden = false;
  document.body.classList.add('has-results');
  $('result-kind').textContent = demo ? 'DEMO · CUENTAS DE EJEMPLO' : 'EXPORTACIÓN LOCAL';
  $('snapshot-note').textContent = demo ? 'Estos datos son inventados. Elegí “Borrar y volver” para comparar tu exportación.' : number(fileCount) + ' archivos comparados. Revisá los totales con tu exportación: el archivo no permite comprobar por sí solo si falta la última parte.';
  for (const key of ['following', 'followers', 'nonMutual']) $('count-' + key.toLowerCase()).textContent = number(lists[key].length);
  render();
  $('results-title').focus({ preventScroll: true });
  $('results').scrollIntoView({ block: 'start', behavior: 'instant' });
}
function filtered() {
  if (!lists) return [];
  const query = $('search').value.trim().replace(/^@/, '').toLowerCase();
  const users = lists[active].filter(user => user.key.includes(query));
  if ($('sort').value === 'za') users.reverse();
  return users;
}
function render() {
  const users = filtered(), pages = Math.max(1, Math.ceil(users.length / pageSize));
  currentPage = Math.min(currentPage, pages);
  document.querySelectorAll('[data-list]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.list === active));
    button.querySelector('span').textContent = number(lists[button.dataset.list].length);
  });
  $('list-count').textContent = number(users.length) + (users.length === 1 ? ' cuenta' : ' cuentas');
  $('list-explanation').textContent = explanations[active];
  const fragment = document.createDocumentFragment();
  for (const user of users.slice((currentPage - 1) * pageSize, currentPage * pageSize)) {
    const row = document.createElement('li'); row.className = 'account-row';
    const avatar = document.createElement('span'); avatar.className = 'account-avatar'; avatar.setAttribute('aria-hidden', 'true'); avatar.textContent = user.username.slice(0, 2).toUpperCase();
    const name = document.createElement('div'); name.className = 'account-user';
    const strong = document.createElement('strong'); strong.textContent = '@' + user.username;
    const caption = document.createElement('span'); caption.textContent = isDemo ? 'Cuenta de ejemplo' : 'En tu exportación'; name.append(strong, caption);
    row.append(avatar, name);
    if (!isDemo) {
      const link = document.createElement('a'); link.className = 'profile-link'; link.href = 'https://www.instagram.com/' + user.username + '/'; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'Ver perfil'; link.setAttribute('aria-label', 'Abrir perfil de ' + user.username + ' en Instagram'); row.append(link);
    }
    fragment.append(row);
  }
  $('account-list').replaceChildren(fragment);
  $('empty-state').hidden = !!users.length;
  $('empty-state').textContent = $('search').value.trim() ? 'No hay cuentas que coincidan con tu búsqueda.' : active === 'nonMutual' ? 'Todas las cuentas que seguís aparecen entre tus seguidores en estas listas.' : 'No hay cuentas en esta lista.';
  $('pagination').hidden = pages <= 1;
  $('page-number').textContent = currentPage + ' de ' + pages;
  $('previous').disabled = currentPage <= 1; $('next').disabled = currentPage >= pages;
  $('copy-list').disabled = !users.length; $('download-list').disabled = !users.length;
}
document.querySelectorAll('[data-list]').forEach(button => button.addEventListener('click', () => { active = button.dataset.list; currentPage = 1; render(); }));
for (const id of ['search', 'sort']) $(id).addEventListener(id === 'search' ? 'input' : 'change', () => { currentPage = 1; render(); });
for (const [id, step] of [['previous', -1], ['next', 1]]) $(id).addEventListener('click', () => { currentPage += step; render(); $('list-count').scrollIntoView({ block: 'center', behavior: 'instant' }); });
$('reset').addEventListener('click', () => {
  stopWorker(); lists = null; isDemo = false; $('account-list').replaceChildren();
  $('results').hidden = true; $('import-card').hidden = false;
  document.body.classList.remove('has-results');
  $('export-files').value = ''; selectFiles([]);
  $('export-files').focus({ preventScroll: true }); $('import-card').scrollIntoView({ block: 'start', behavior: 'instant' });
  toast('Listas borradas de esta página.');
});
$('demo').addEventListener('click', () => {
  const names = ['ana.ejemplo', 'bruno.ejemplo', 'cami.ejemplo', 'dani.ejemplo', 'emma.ejemplo', 'fran.ejemplo', 'gabi.ejemplo', 'luna.ejemplo'];
  const users = names.map(username => normalizeUser({ username }));
  showResult(compareLists(users.slice(0, 5), users.slice(2)), true);
});
$('copy-list').addEventListener('click', async () => {
  const text = filtered().map(user => '@' + user.username).join('\n');
  try { await navigator.clipboard.writeText(text); toast('Lista copiada con los filtros actuales.'); }
  catch {
    const field = document.createElement('textarea'); field.className = 'copy-fallback'; field.value = text; field.readOnly = true; field.setAttribute('aria-label', 'Lista para copiar manualmente');
    document.body.append(field); field.focus(); field.select();
    toast('Mantené presionado el texto para copiarlo. Tocá fuera para cerrar.');
    field.addEventListener('blur', () => field.remove(), { once: true });
  }
});
$('download-list').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([toCsv(filtered())], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = 'touce-circle-' + (isDemo ? 'demo-' : '') + active + '.csv';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast('CSV preparado con los filtros actuales. Buscalo en tus descargas.');
});
window.addEventListener('pagehide', () => { worker?.terminate(); worker = null; });
window.addEventListener('pageshow', controls);
controls();
