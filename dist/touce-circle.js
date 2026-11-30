/* Touce Circle v1.0.0 — Creada por Touce. Solo consultas GET a Instagram. */
(() => {
"use strict";
function normalizeUser(user) {
  if (!user || !/^[a-zA-Z0-9._]{1,30}$/.test(user.username || '')) {
    throw new Error('Instagram devolvió una cuenta que no pudimos interpretar.');
  }
  return { username: user.username, name: String(user.full_name || ''), key: user.username.toLowerCase() };
}

function compareLists(followers, following) {
  const followerKeys = new Set(followers.map(user => user.key));
  const followingKeys = new Set(following.map(user => user.key));
  return {
    followers,
    following,
    nonMutual: following.filter(user => !followerKeys.has(user.key)),
    mutual: following.filter(user => followerKeys.has(user.key)),
    fans: followers.filter(user => !followingKeys.has(user.key))
  };
}

function validateCounts(result, expected) {
  if (!expected || !Number.isInteger(expected.followers) || !Number.isInteger(expected.following)) {
    return false;
  }
  if (result.followers.length !== expected.followers || result.following.length !== expected.following) {
    throw new Error('Los totales recibidos no coinciden con tu perfil. No mostramos resultados para evitar confusiones. Podés volver a intentar más tarde.');
  }
  return true;
}

function toCsv(users) {
  const cell = value => '"' + String(value).replace(/"/g, '""') + '"';
  return '\uFEFFUsuario,Perfil\r\n' + users.map(user => [
    '@' + user.username, 'https://www.instagram.com/' + user.username + '/'
  ].map(cell).join(',')).join('\r\n');
}

function abortableDelay(ms, signal) {
  return new Promise((resolve, reject) => {
    const aborted = () => {
      clearTimeout(timer);
      reject(new DOMException('Análisis cancelado', 'AbortError'));
    };
    if (signal?.aborted) return reject(new DOMException('Análisis cancelado', 'AbortError'));
    const timer = setTimeout(() => { signal?.removeEventListener('abort', aborted); resolve(); }, ms);
    signal?.addEventListener('abort', aborted, { once: true });
  });
}

async function instagramJson(path, { fetcher = fetch, signal, assertSession = () => {} } = {}) {
  assertSession();
  const response = await fetcher(path, {
    method: 'GET', credentials: 'same-origin', redirect: 'error', signal,
    headers: { 'X-IG-App-ID': '936619743392459' }
  });
  if (!response.ok) {
    if (response.status === 429) throw new Error('Instagram limitó las consultas. Detuvimos el análisis; esperá antes de volver a intentarlo.');
    if ([401, 403].includes(response.status)) throw new Error('Instagram no permitió la consulta. Revisá tu sesión antes de volver a intentarlo.');
    throw new Error('Instagram respondió con un error (' + response.status + ').');
  }
  let data;
  try { data = await response.json(); } catch { throw new Error('Instagram devolvió una respuesta inesperada. Revisá si te pide iniciar sesión.'); }
  if (data.status !== 'ok' || data.challenge || data.feedback_message) {
    throw new Error('Instagram no habilitó esta consulta. Revisá tu cuenta y volvé a intentarlo más tarde.');
  }
  assertSession();
  return data;
}

async function readList(id, type, options = {}) {
  if (!/^\d+$/.test(id) || !['followers', 'following'].includes(type)) throw new Error('Consulta inválida.');
  const { signal, onProgress = () => {}, delay = abortableDelay } = options;
  const users = new Map();
  const cursors = new Set();
  let cursor = '';
  do {
    if (cursors.has(cursor) || cursors.size >= 1000) throw new Error('La lista no pudo completarse. El análisis se detuvo sin generar resultados.');
    cursors.add(cursor);
    await delay(1500, signal);
    const data = await instagramJson('/api/v1/friendships/' + id + '/' + type + '/?count=50&max_id=' + encodeURIComponent(cursor), options);
    if (!Array.isArray(data.users) || data.should_limit_list_of_followers) throw new Error('Instagram entregó una lista incompleta. No se generaron resultados.');
    const previousSize = users.size;
    for (const raw of data.users) {
      const user = normalizeUser(raw);
      users.set(user.key, user);
    }
    onProgress(type, users.size);
    if (data.next_max_id != null && !['string', 'number'].includes(typeof data.next_max_id)) throw new Error('Instagram cambió el formato de sus listas.');
    cursor = String(data.next_max_id ?? '');
    if ((data.has_more || data.more_available) && !cursor) throw new Error('Instagram no entregó todas las páginas de la lista.');
    if (cursor && users.size === previousSize) throw new Error('Instagram dejó de entregar cuentas nuevas. El análisis se detuvo.');
  } while (cursor);
  return [...users.values()].sort((a, b) => a.key.localeCompare(b.key));
}

const WIDGET_CSS = ":host{all:initial;color:#f2f4f8;font-family:Inter,-apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif;font-size:16px;line-height:1.5;color-scheme:dark}*{box-sizing:border-box}button,input{font:inherit}button,a,input{ -webkit-tap-highlight-color:transparent}button{cursor:pointer}button:disabled{opacity:.45;cursor:not-allowed}button:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid #c5fb79;outline-offset:4px}.backdrop{position:fixed;inset:0;background:#03050cc9;backdrop-filter:blur(10px);display:grid;place-items:center;padding:24px}.panel{width:min(860px,100%);max-height:92vh;overflow:auto;background:#11151d;border:1px solid #323945;border-radius:24px;box-shadow:0 32px 120px #0008}.demo .panel{width:100%;max-height:none;box-shadow:0 30px 90px #0005}.head{display:flex;align-items:center;gap:12px;padding:22px 26px;border-bottom:1px solid #292e38}.logo{width:36px;height:36px;border:2px solid #c5fb79;border-radius:50%;display:grid;place-items:center;position:relative;flex:none}.logo:after{content:\"\";width:13px;height:13px;border:2px solid #c5fb79;border-radius:50%}.brand{font-size:17px;font-weight:750;letter-spacing:-.6px}.brand small{display:block;color:#9da6b7;letter-spacing:0;font-size:12px;font-weight:400}.tag{margin-left:auto;color:#c7b8ff;background:#c1acff12;border:1px solid #c1acff30;padding:5px 10px;border-radius:100px;font-size:12px}.icon-btn{width:34px;height:34px;border:1px solid #373e4b;background:transparent;color:#c4cbd6;border-radius:50%;font-size:22px;line-height:1}.body{padding:26px}.intro-label{font-size:12px;color:#c5fb79;letter-spacing:1.7px;text-transform:uppercase;font-weight:650}.title{margin:8px 0;font-size:30px;line-height:1.17;font-weight:650;letter-spacing:-1px}.subtitle{margin:0;color:#9da6b7;font-size:14px;line-height:1.65}.intro-top{display:flex;justify-content:space-between;align-items:center;gap:12px}.primary{border:0;border-radius:10px;background:#c5fb79;color:#172012;padding:13px 19px;font-size:14px;font-weight:700;white-space:nowrap;transition:background .2s,transform .2s}.primary:hover{background:#d5ff9b;transform:translateY(-1px)}.secondary{border:1px solid #3a4351;border-radius:9px;background:transparent;color:#e2e7ef;padding:10px 14px;font-size:14px}.secondary:hover{background:#ffffff08}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:24px 0 20px}.metric{background:#181d27;border:1px solid #282f3b;border-radius:12px;padding:15px 18px}.metric.accent{background:#c5fb7908;border-color:#c5fb7933}.metric strong{display:block;font-size:30px;font-weight:600;letter-spacing:-1px;line-height:1.2}.metric span{font-size:13px;color:#a6afbf}.metric.accent strong{color:#c5fb79}.notice{border:1px solid #333b47;background:#1c2230;border-radius:10px;padding:12px 14px;color:#b7c1d2;font-size:13px;margin-bottom:16px;line-height:1.6}.notice.error{color:#ffc2b9;border-color:#ff827b55;background:#ff827b0a}.notice.good{color:#d1e8b5;border-color:#c5fb7933;background:#c5fb7908}.notice:empty{display:none}.progress{height:4px;background:#2d3541;border-radius:4px;overflow:hidden;margin-top:12px}.progress span{display:block;height:100%;background:#c5fb79;width:35%;animation:scan 1.4s infinite ease-in-out}.progress.determinate span{animation:none;transition:width .3s}.tabs{display:flex;gap:5px;overflow:auto;border-bottom:1px solid #2c3340;padding-bottom:10px;margin-top:18px}.tab{border:0;background:transparent;color:#9fa9ba;border-radius:7px;padding:9px 11px;white-space:nowrap;font-size:13px}.tab[aria-pressed=true]{color:#d0ff96;background:#c5fb7910}.tab span{margin-left:6px;color:inherit;font-size:12px}.tools{display:flex;gap:10px;margin:16px 0}.search-wrap{position:relative;flex:1;min-width:0}.search-icon{position:absolute;top:12px;left:14px;width:14px;height:14px;border:1.5px solid #7e8ba0;border-radius:50%}.search-icon:after{position:absolute;content:\"\";width:5px;height:1.5px;background:#7e8ba0;transform:rotate(45deg);right:-4px;bottom:-2px}.search{width:100%;background:#0e121a;border:1px solid #303847;border-radius:9px;padding:10px 12px 10px 39px;color:#e2e7ef;font-size:14px}.search::placeholder{color:#8d98ac}.list{padding:0;margin:0;list-style:none}.row{display:flex;align-items:center;gap:12px;padding:12px 3px;border-bottom:1px solid #272e3a}.avatar{display:grid;place-items:center;width:37px;height:37px;border-radius:50%;color:#e0d6ff;background:#9e7df324;font-size:13px;font-weight:650;flex:none}.row:nth-child(3n+2) .avatar{color:#ffc4ac;background:#e4a47b1c}.row:nth-child(3n) .avatar{color:#b7dcd8;background:#65b4a71c}.user{min-width:0;flex:1}.username{display:block;color:#e5eaf3;font-size:14px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;font-weight:550}.name{display:block;color:#96a1b5;font-size:12px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}.profile{color:#c0c8d6;text-decoration:none;font-size:12px;border:1px solid #354050;border-radius:7px;padding:6px 10px;white-space:nowrap}.profile:hover{background:#ffffff0a;color:white}.list-footer{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:14px;color:#9ca8bc;font-size:12px}.list-footer button{font-size:12px;padding:6px 10px}.empty{padding:36px 12px;text-align:center;color:#9da6b7;font-size:14px}.empty strong{display:block;color:#e2e7ef;font-size:17px;margin-bottom:7px}.foot{display:flex;justify-content:space-between;gap:12px;padding:15px 26px;border-top:1px solid #2b323e;color:#8e99ac;font-size:12px}.foot strong{color:#c6cedd;font-weight:550}.hint{font-size:12px;color:#8e99ac;margin:16px 0 0}.demo .body{padding:22px}.demo .title{font-size:25px}.demo .metrics{margin:20px 0 8px}.demo .head{padding:16px 22px}.demo .metric{padding:12px}.demo .metric strong{font-size:27px}.demo .row{padding:10px 3px}.demo .hint{display:none}[hidden]{display:none!important}@keyframes scan{0%{transform:translateX(-110%)}100%{transform:translateX(390%)}}@media(max-width:600px){.backdrop{padding:10px}.panel{border-radius:17px;max-height:96vh}.body,.demo .body{padding:18px}.head,.demo .head{padding:16px 18px}.intro-top{align-items:flex-start;flex-direction:column}.title{font-size:26px}.metrics{gap:6px}.metric{padding:12px 9px}.metric strong{font-size:26px}.metric span{font-size:12px}.tools{flex-wrap:wrap}.tools .secondary{padding:9px 10px;font-size:12px}.search-wrap{flex-basis:100%}.tabs{gap:0}.tab{padding:8px;font-size:12px}.foot{padding:14px 18px;font-size:11px}.tag{font-size:11px;padding:4px 8px}.demo .intro-top{flex-direction:row}.demo .intro-top .primary{padding:10px;font-size:12px}.demo .title{font-size:22px}}@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important}}\n.backdrop,.demo{color:#f2f4f8;font-family:Inter,-apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif;font-size:16px;line-height:1.5;color-scheme:dark}\n";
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
const definitions = [['nonMutual', 'No te siguen'], ['mutual', 'Mutuos'], ['followers', 'Te siguen'], ['following', 'Seguís']];
const number = value => new Intl.NumberFormat('es-AR').format(value);
const makeMetric = (label, accent = false) => {
  const value = el('strong', {}, '—');
  return { value, element: el('div', { class: 'metric' + (accent ? ' accent' : '') }, value, el('span', {}, label)) };
};
const followingMetric = makeMetric('Seguís');
const followerMetric = makeMetric('Te siguen');
const nonMutualMetric = makeMetric('No te siguen', true);
const notice = el('div', { class: 'notice', role: 'status', 'aria-live': 'polite', 'data-testid': 'notice' });
const title = el('h2', { class: 'title', id: 'tc-title' }, 'Conocé tu círculo.');
const subtitle = el('p', { class: 'subtitle' }, demo ? 'Una vista previa con cuentas de ejemplo.' : 'Compará tus seguidores y seguidos, desde acá.');
const startButton = el('button', { class: 'primary', type: 'button', onclick: () => busy ? controller?.abort() : start() }, demo ? 'Repetir demo' : 'Analizar mi cuenta');
const tabs = el('div', { class: 'tabs', role: 'group', 'aria-label': 'Filtrar cuentas' });
const search = el('input', { class: 'search', type: 'search', placeholder: 'Buscar una cuenta…', 'aria-label': 'Buscar una cuenta', oninput: () => { visibleCount = 6; renderRows(); } });
const list = el('ul', { class: 'list', 'aria-label': 'Cuentas', 'data-testid': 'accounts' });
const listFooter = el('div', { class: 'list-footer' });
const copyButton = el('button', { class: 'secondary', onclick: copyUsers, type: 'button' }, 'Copiar lista');
const csvButton = el('button', { class: 'secondary', onclick: downloadCsv, type: 'button' }, 'CSV');
const resultsArea = el('section', { hidden: '', 'aria-label': 'Resultados' }, tabs,
  el('div', { class: 'tools' }, el('div', { class: 'search-wrap' }, el('span', { class: 'search-icon', 'aria-hidden': 'true' }), search), copyButton, csvButton), list, listFooter);
const idle = el('div', { class: 'empty' }, el('strong', {}, 'Todo empieza con una comparación.'), 'Tocá “Analizar mi cuenta”. Vas a ver el progreso acá.');
const close = () => { controller?.abort(); document.removeEventListener('keydown', trapFocus, true); host.remove(); previousFocus?.focus?.(); result = null; };
const panel = el('section', { class: 'panel', role: demo ? 'region' : 'dialog', 'aria-modal': demo ? null : 'true', 'aria-labelledby': 'tc-title' },
  el('header', { class: 'head' }, el('span', { class: 'logo', 'aria-hidden': 'true' }), el('div', { class: 'brand' }, 'touce circle', el('small', {}, 'Un poco de claridad.')),
    el('span', { class: 'tag' }, demo ? 'DEMO INTERACTIVA' : 'SOLO LECTURA'), demo ? null : el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Cerrar Touce Circle', onclick: close }, '×')),
  el('div', { class: 'body' }, el('div', { class: 'intro-top' }, el('div', {}, el('div', { class: 'intro-label' }, 'Tu gente, a la vista'), title, subtitle), startButton),
    el('div', { class: 'metrics' }, followingMetric.element, followerMetric.element, nonMutualMetric.element), notice, idle, resultsArea,
    el('p', { class: 'hint' }, 'Se consulta la cuenta con la sesión abierta. Las listas pueden cambiar durante el análisis.')),
  el('footer', { class: 'foot' }, el('span', {}, 'Creada por ', el('strong', {}, 'Touce')), el('span', {}, demo ? 'Datos de ejemplo' : 'Tus listas quedan en esta pestaña')));
shadow.append(el('div', { class: demo ? 'demo' : 'backdrop' }, panel));

function trapFocus(event) {
  if (event.key === 'Escape') { event.preventDefault(); close(); return; }
  if (event.key !== 'Tab') return;
  const focusable = [...shadow.querySelectorAll('button:not(:disabled),a,input')].filter(node => node.getClientRects().length);
  const first = focusable[0], last = focusable.at(-1), current = shadow.activeElement;
  if (event.shiftKey && (current === first || !current)) { event.preventDefault(); last?.focus(); }
  else if (!event.shiftKey && (current === last || !current)) { event.preventDefault(); first?.focus(); }
}
if (!demo) { document.addEventListener('keydown', trapFocus, true); startButton.focus(); }

function getVisibleUsers() {
  const query = search.value.trim().toLowerCase().replace(/^@/, '');
  return (result?.[activeTab] || []).filter(user => user.key.includes(query) || user.name.toLowerCase().includes(query));
}
function renderTabs() {
  tabs.replaceChildren(...definitions.map(([key, label]) => el('button', {
    class: 'tab', type: 'button', 'aria-pressed': String(key === activeTab),
    onclick: () => { activeTab = key; visibleCount = 6; renderTabs(); renderRows(); }
  }, label, el('span', {}, number(result[key].length)))));
}
function renderRows() {
  const users = getVisibleUsers();
  copyButton.disabled = csvButton.disabled = !users.length;
  const rows = users.slice(0, visibleCount).map(user => el('li', { class: 'row' },
    el('span', { class: 'avatar', 'aria-hidden': 'true' }, user.username.slice(0, 2).toUpperCase()),
    el('div', { class: 'user' }, el('span', { class: 'username' }, '@' + user.username), el('span', { class: 'name' }, user.name || 'Cuenta de Instagram')),
    demo ? el('span', { class: 'profile' }, 'Ejemplo') : el('a', { class: 'profile', href: 'https://www.instagram.com/' + user.username + '/', target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Ver perfil de ' + user.username }, 'Ver perfil')));
  if (!rows.length) rows.push(el('li', { class: 'empty' }, el('strong', {}, search.value ? 'No hay coincidencias.' : 'Ninguna cuenta en esta lista.'), search.value ? 'Probá con otro nombre.' : 'Ya revisamos las listas recibidas.'));
  list.replaceChildren(...rows);
  listFooter.replaceChildren(el('span', {}, Math.min(visibleCount, users.length) + ' de ' + number(users.length) + ' cuentas'),
    users.length > visibleCount ? el('button', { class: 'secondary', type: 'button', onclick: () => { visibleCount += 30; renderRows(); } }, 'Ver más') : el('span', {}, demo ? 'Vista de ejemplo' : 'Según listas recibidas'));
}
function showResult(data, verified, accountName) {
  result = data;
  followingMetric.value.textContent = number(data.following.length);
  followerMetric.value.textContent = number(data.followers.length);
  nonMutualMetric.value.textContent = number(data.nonMutual.length);
  title.textContent = 'Tu círculo, más claro.';
  subtitle.textContent = accountName ? '@' + accountName + ' · Análisis terminado' : 'Elegí una lista y encontrá lo que buscás.';
  notice.className = 'notice' + (verified ? ' good' : '');
  notice.replaceChildren(demo ? '' : verified ? 'Listas completas según los totales consultados en tu perfil.' : 'No pudimos verificar los totales. Compará los números con tu perfil: una lista incompleta puede producir errores.');
  idle.hidden = true; resultsArea.hidden = false; renderTabs(); renderRows();
}
function reset() {
  result = null; activeTab = 'nonMutual'; visibleCount = 6; search.value = '';
  for (const metric of [followingMetric, followerMetric, nonMutualMetric]) metric.value.textContent = '—';
  resultsArea.hidden = true; idle.hidden = true; notice.className = 'notice'; notice.replaceChildren();
}
async function start() {
  if (busy) return;
  reset(); busy = true; controller = new AbortController(); startButton.textContent = 'Cancelar';
  title.textContent = 'Mirando tu círculo…';
  const progressText = el('span', {}, 'Preparando la consulta…');
  const progressBar = el('span');
  const progress = el('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Progreso del análisis' }, progressBar);
  notice.append(progressText, progress);
  try {
    if (demo) {
      for (const message of ['Leyendo seguidores de ejemplo…', 'Comparando las listas…']) { progressText.textContent = message; await abortableDelay(650, controller.signal); }
      showResult(demoData(), false); return;
    }
    const getId = () => document.cookie.match(/(?:^|;\s*)ds_user_id=(\d+)/)?.[1];
    const id = getId();
    if (!id) throw new Error('No pudimos identificar tu cuenta. Iniciá sesión en Instagram y volvé a abrir Touce Circle.');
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
    const verified = validateCounts(compared, expected);
    showResult(compared, verified, profile.user?.username);
  } catch (error) {
    title.textContent = error.name === 'AbortError' ? 'Análisis cancelado.' : 'No pudimos completar el análisis.';
    notice.className = 'notice' + (error.name === 'AbortError' ? '' : ' error');
    notice.replaceChildren(error.name === 'AbortError' ? 'Las consultas se detuvieron. Podés empezar de nuevo cuando quieras.' : error.message);
    result = null;
    for (const metric of [followingMetric, followerMetric, nonMutualMetric]) metric.value.textContent = '—';
  } finally { busy = false; controller = null; startButton.textContent = demo ? 'Repetir demo' : 'Volver a analizar'; }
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
  ].map(([username, full_name]) => normalizeUser({ username, full_name }));
  return compareLists(samples.slice(4), samples.slice(0, 10));
}
if (demo) showResult(demoData(), false);

})();
