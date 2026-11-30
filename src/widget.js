const demoTarget = document.querySelector('[data-touce-demo]');
const isInstagram = ['instagram.com', 'www.instagram.com'].includes(location.hostname);
const demo = !isInstagram && Boolean(demoTarget);
if (!isInstagram && !demo) {
  console.error('Touce Circle: abrí instagram.com con tu cuenta y pegá el código en la consola.');
  return;
}
const existing = document.getElementById('touce-circle-panel');
if (existing) { existing.shadowRoot?.querySelector('button')?.focus(); return; }

const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value != null) node.setAttribute(key, value);
  }
  children.flat().forEach(child => { if (child != null) node.append(child instanceof Node ? child : document.createTextNode(String(child))); });
  return node;
};
const host = el('div', { id: 'touce-circle-panel' });
if (!demo) host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;display:block!important;';
(demo ? demoTarget : document.body).append(host);
const shadow = host.attachShadow({ mode: 'open' });
shadow.append(el('style', {}, WIDGET_CSS));
const previousFocus = document.activeElement;
let controller = null, result = null, activeTab = 'nonMutual', visibleCount = 6, busy = false;
let ownerId = null, verified = false, ownerName = '', queryLimited = false;
const definitions = [['nonMutual', 'No te siguen'], ['mutual', 'Mutuos'], ['fans', 'No seguís'], ['followers', 'Te siguen'], ['following', 'Seguís'], ['protected', 'Conservadas']];
const number = value => new Intl.NumberFormat('es-AR').format(value);
const makeMetric = (label, accent = false) => {
  const value = el('strong', {}, '—');
  return { value, element: el('div', { class: 'metric' + (accent ? ' accent' : '') }, value, el('span', {}, label)) };
};
const followingMetric = makeMetric('Seguís');
const followerMetric = makeMetric('Te siguen');
const nonMutualMetric = makeMetric('No te siguen', true);
const notice = el('div', { class: 'notice', role: 'status', 'aria-live': 'polite', 'data-testid': 'notice' });
const fileAlternative = el('section', { class: 'file-alternative', hidden: '', 'aria-labelledby': 'tc-file-title' },
  el('span', { class: 'recovery-label' }, 'OTRA FORMA DE COMPARAR'),
  el('h3', { id: 'tc-file-title' }, 'Seguí con tu archivo de Instagram.'),
  el('p', {}, 'Elegí el ZIP o los JSON de seguidores y seguidos. Se comparan en tu dispositivo, sin hacer consultas a tu cuenta.'),
  el('a', { class: 'primary file-link', href: 'https://toucearg.github.io/touce-circle/celular.html', target: '_blank', rel: 'noopener noreferrer' }, 'Comparar un archivo'),
  el('p', { class: 'recovery-note' }, 'Funciona en computadora y celular. La página explica cómo descargar el archivo; el resultado refleja esa exportación.'));
const title = el('h2', { class: 'title', id: 'tc-title' }, 'Conocé tu círculo.');
const subtitle = el('p', { class: 'subtitle' }, demo ? 'Una vista previa con cuentas de ejemplo.' : 'Compará tus seguidores y seguidos, desde acá.');
const startButton = el('button', { class: 'primary', type: 'button', onclick: () => busy ? controller?.abort() : start() }, demo ? 'Repetir demo' : 'Analizar mi cuenta');
const tabs = el('div', { class: 'tabs', role: 'group', 'aria-label': 'Filtrar cuentas' });
const search = el('input', { class: 'search', type: 'search', placeholder: 'Buscar una cuenta…', 'aria-label': 'Buscar una cuenta', oninput: () => { visibleCount = 6; renderRows(); } });
const list = el('ul', { class: 'list', 'aria-label': 'Cuentas', 'data-testid': 'accounts' });
const listFooter = el('div', { class: 'list-footer' });
const copyButton = el('button', { class: 'secondary', onclick: copyUsers, type: 'button' }, 'Copiar lista');
const csvButton = el('button', { class: 'secondary', onclick: downloadCsv, type: 'button' }, 'CSV');
const manager = createManagement({ el, shadow, demo,
  context: () => ({ result, ownerId, verified, busy }),
  refresh: () => { renderTabs(); renderRows(); },
  changed: next => { showResult(next, true, ownerName); notice.replaceChildren(demo ? '' : 'Lista actualizada con las acciones confirmadas de esta sesión.'); },
  setBusy: value => { startButton.disabled = value || queryLimited; }
});
const resultsArea = el('section', { hidden: '', 'aria-label': 'Resultados' }, tabs,
  el('div', { class: 'tools' }, el('div', { class: 'search-wrap' }, el('span', { class: 'search-icon', 'aria-hidden': 'true' }), search), copyButton, csvButton), manager.controls, manager.feedback, list, listFooter, manager.history);
const idle = el('div', { class: 'empty' }, el('strong', {}, 'Todo empieza con una comparación.'), 'Tocá “Analizar mi cuenta”. Vas a ver el progreso acá.');
const close = () => { if (!manager.dispose()) return; controller?.abort(); document.removeEventListener('keydown', trapFocus, true); host.remove(); previousFocus?.focus?.(); result = null; };
const panel = el('section', { class: 'panel', role: demo ? 'region' : 'dialog', 'aria-modal': demo ? null : 'true', 'aria-labelledby': 'tc-title' },
  el('header', { class: 'head' }, el('span', { class: 'logo', 'aria-hidden': 'true' }), el('div', { class: 'brand' }, 'touce circle', el('small', {}, 'Un poco de claridad.')),
    el('span', { class: 'tag' }, demo ? 'DEMO INTERACTIVA' : 'VOS DECIDÍS'), demo ? null : el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Cerrar Touce Circle', onclick: close }, '×')),
  el('div', { class: 'body' }, el('div', { class: 'intro-top' }, el('div', {}, el('div', { class: 'intro-label' }, 'Tu gente, a la vista'), title, subtitle), startButton),
    el('div', { class: 'metrics' }, followingMetric.element, followerMetric.element, nonMutualMetric.element), notice, fileAlternative, idle, resultsArea,
    el('p', { class: 'hint' }, 'Las listas pueden cambiar durante el análisis. Esta herramienta no identifica visitantes del perfil.')),
  el('footer', { class: 'foot' }, el('span', {}, 'Creada por ', el('strong', {}, 'Touce')), el('span', {}, demo ? 'Datos de ejemplo' : 'Tus listas quedan en esta pestaña')));
shadow.append(el('div', { class: demo ? 'demo' : 'backdrop' }, panel));

function trapFocus(event) {
  if (event.key === 'Escape') { event.preventDefault(); if (manager.dialog) manager.cancel(); else close(); return; }
  if (event.key !== 'Tab') return;
  const focusable = [...(manager.dialog || shadow).querySelectorAll('button:not(:disabled),a,input:not(:disabled),select:not(:disabled)')].filter(node => node.getClientRects().length);
  const first = focusable[0], last = focusable.at(-1), current = shadow.activeElement;
  if (event.shiftKey && (current === first || !current)) { event.preventDefault(); last?.focus(); }
  else if (!event.shiftKey && (current === last || !current)) { event.preventDefault(); first?.focus(); }
}
if (!demo) { document.addEventListener('keydown', trapFocus, true); startButton.focus(); }
else shadow.addEventListener('keydown', event => { if (manager.dialog) trapFocus(event); });

function getVisibleUsers() {
  const query = search.value.trim().toLowerCase().replace(/^@/, '');
  const users = activeTab === 'protected' ? manager.protectedUsers() : result?.[activeTab] || [];
  return manager.sorted(users.filter(user => user.key.includes(query) || user.name.toLowerCase().includes(query)));
}
function renderTabs() {
  tabs.replaceChildren(...definitions.map(([key, label]) => el('button', {
    class: 'tab', type: 'button', 'aria-pressed': String(key === activeTab),
    onclick: () => { activeTab = key; visibleCount = 6; renderTabs(); renderRows(); }
  }, label, el('span', {}, number(key === 'protected' ? manager.protectedUsers().length : result[key].length)))));
}
function renderRows() {
  const users = getVisibleUsers();
  copyButton.disabled = csvButton.disabled = !users.length;
  const rows = users.slice(0, visibleCount).map(user => el('li', { class: 'row' },
    el('span', { class: 'avatar', 'aria-hidden': 'true' }, user.username.slice(0, 2).toUpperCase()),
    el('div', { class: 'user' }, el('span', { class: 'username' }, '@' + user.username), el('span', { class: 'name' }, user.name || 'Cuenta de Instagram')),
    el('div', { class: 'row-actions' }, manager.actions(user), demo ? el('span', { class: 'profile' }, 'Ejemplo') : el('a', { class: 'profile', href: 'https://www.instagram.com/' + user.username + '/', target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Ver perfil de ' + user.username }, 'Ver perfil'))));
  if (!rows.length) rows.push(el('li', { class: 'empty' }, el('strong', {}, search.value ? 'No hay coincidencias.' : 'Ninguna cuenta en esta lista.'), search.value ? 'Probá con otro nombre.' : 'Ya revisamos las listas recibidas.'));
  list.replaceChildren(...rows);
  listFooter.replaceChildren(el('span', {}, Math.min(visibleCount, users.length) + ' de ' + number(users.length) + ' cuentas'),
    users.length > visibleCount ? el('button', { class: 'secondary', type: 'button', onclick: () => { visibleCount += 30; renderRows(); } }, 'Ver más') : el('span', {}, demo ? 'Vista de ejemplo' : 'Según listas recibidas'));
  manager.update();
}
function showResult(data, complete, accountName) {
  result = data;
  verified = demo || complete;
  ownerName = accountName || '';
  followingMetric.value.textContent = number(data.following.length);
  followerMetric.value.textContent = number(data.followers.length);
  nonMutualMetric.value.textContent = number(data.nonMutual.length);
  title.textContent = 'Tu círculo, más claro.';
  subtitle.textContent = accountName ? '@' + accountName + ' · Análisis terminado' : 'Elegí una lista y encontrá lo que buscás.';
  notice.className = 'notice' + (complete ? ' good' : '');
  notice.replaceChildren(demo ? '' : complete ? 'Listas completas según los totales consultados en tu perfil.' : 'No pudimos verificar los totales. Comparalos con tu perfil; la gestión de seguimientos está deshabilitada.');
  idle.hidden = true; resultsArea.hidden = false; renderTabs(); renderRows();
}
function reset() {
  result = null; verified = false; activeTab = 'nonMutual'; visibleCount = 6; search.value = ''; manager.reset();
  for (const metric of [followingMetric, followerMetric, nonMutualMetric]) metric.value.textContent = '—';
  resultsArea.hidden = true; idle.hidden = true; notice.className = 'notice'; notice.replaceChildren();
  fileAlternative.hidden = true;
}
async function start() {
  if (busy || manager.isBusy || queryLimited) return;
  reset(); busy = true; controller = new AbortController(); startButton.textContent = 'Cancelar';
  title.textContent = 'Mirando tu círculo…';
  subtitle.textContent = demo ? 'Comparando cuentas de ejemplo.' : 'Consultando tus listas. Podés cancelar cuando quieras.';
  const progressText = el('span', {}, 'Preparando la consulta…');
  const progressBar = el('span');
  const progress = el('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Progreso del análisis' }, progressBar);
  notice.append(progressText, progress);
  try {
    if (demo) {
      for (const message of ['Leyendo seguidores de ejemplo…', 'Comparando las listas…']) { progressText.textContent = message; await abortableDelay(650, controller.signal); }
      manager.reviewed(); showResult(demoData(), true); return;
    }
    const getId = () => document.cookie.match(/(?:^|;\s*)ds_user_id=(\d+)/)?.[1];
    const id = getId();
    if (!id) throw new Error('No pudimos identificar tu cuenta. Iniciá sesión en Instagram y volvé a abrir Touce Circle.');
    ownerId = id;
    const options = { signal: controller.signal, assertSession: () => { if (getId() !== id) throw new Error('Cambiaste de cuenta durante el análisis. Volvé a empezar con la sesión correcta.'); } };
    const profile = await instagramJson('/api/v1/users/' + id + '/info/', options);
    const expected = { followers: profile.user?.follower_count, following: profile.user?.following_count };
    const validTotals = Number.isInteger(expected.followers) && Number.isInteger(expected.following);
    if (validTotals) progress.classList.add('determinate');
    let followersRead = 0, followingRead = 0;
    options.onProgress = (type, count) => {
      if (type === 'followers') { followersRead = count; followerMetric.value.textContent = number(count); }
      else { followingRead = count; followingMetric.value.textContent = number(count); }
      progressText.textContent = (type === 'followers' ? 'Leyendo seguidores: ' : 'Leyendo seguidos: ') + number(count) + '. Podés cancelar cuando quieras.';
      if (validTotals) {
        const percent = Math.min(99, Math.round((followersRead + followingRead) / Math.max(1, expected.followers + expected.following) * 100));
        progressBar.style.width = percent + '%'; progress.setAttribute('aria-valuenow', percent); progress.setAttribute('aria-valuemin', '0'); progress.setAttribute('aria-valuemax', '100');
      }
    };
    const followers = await readList(id, 'followers', options);
    const following = await readList(id, 'following', options);
    options.assertSession();
    const compared = compareLists(followers, following);
    const complete = validateCounts(compared, expected);
    manager.reviewed(); showResult(compared, complete, profile.user?.username);
  } catch (error) {
    queryLimited = error.code === 'IG_RATE_LIMIT';
    title.textContent = error.name === 'AbortError' ? 'Análisis cancelado.' : 'No pudimos completar el análisis.';
    subtitle.textContent = error.name === 'AbortError' ? 'Las consultas se detuvieron.' : 'No se recibieron listas completas para comparar.';
    notice.className = 'notice' + (error.name === 'AbortError' ? '' : ' error');
    notice.replaceChildren(error.name === 'AbortError' ? 'Las consultas se detuvieron. Podés empezar de nuevo cuando quieras.' : error.message);
    if (queryLimited) notice.append(el('p', { class: 'limit-explanation' }, 'Los reintentos quedan deshabilitados en este panel. No podemos garantizar cuándo Instagram permitirá consultar de nuevo.'));
    fileAlternative.hidden = demo || error.name === 'AbortError';
    result = null;
    for (const metric of [followingMetric, followerMetric, nonMutualMetric]) metric.value.textContent = '—';
  } finally { busy = false; controller = null; startButton.textContent = demo ? 'Repetir demo' : queryLimited ? 'Consulta pausada' : 'Volver a analizar'; manager.update(); }
}
async function copyUsers() {
  const value = getVisibleUsers().map(user => '@' + user.username).join('\n');
  try {
    await navigator.clipboard.writeText(value);
    copyButton.textContent = '¡Copiada!';
    setTimeout(() => { copyButton.textContent = 'Copiar lista'; }, 1800);
  } catch { notice.className = 'notice'; notice.replaceChildren('El navegador no permitió copiar. Podés descargar la lista con el botón CSV.'); }
}
function downloadCsv() {
  const blob = new Blob([toCsv(getVisibleUsers())], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = el('a', { href: url, download: 'touce-circle-' + (demo ? 'demo-' : '') + activeTab + '.csv' });
  shadow.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function demoData() {
  const samples = [
    ['luna.ejemplo', 'Luna · Cuenta de ejemplo'], ['mateo.demo', 'Mateo · Cuenta de ejemplo'], ['sofi.creativa', 'Sofi · Cuenta de ejemplo'], ['niko.fotos', 'Niko · Cuenta de ejemplo'],
    ['valen.estudio', 'Valen · Cuenta de ejemplo'], ['fran.diseno', 'Fran · Cuenta de ejemplo'], ['juli.viajes', 'Juli · Cuenta de ejemplo'], ['tomi.cafe', 'Tomi · Cuenta de ejemplo'],
    ['mora.ilustra', 'Mora · Cuenta de ejemplo'], ['paz.musica', 'Paz · Cuenta de ejemplo'], ['nacho.hace', 'Nacho · Cuenta de ejemplo'], ['emma.cine', 'Emma · Cuenta de ejemplo']
  ].map(([username, full_name], index) => normalizeUser({ username, full_name, pk: String(1000 + index), is_private: index === 0 }));
  return compareLists(samples.slice(4), samples.slice(0, 10));
}
if (demo) showResult(demoData(), false);
