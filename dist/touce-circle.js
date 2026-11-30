/* Touce Circle v1.2.1 — Creada por Touce. Lectura y acciones individuales confirmadas. */
(() => {
"use strict";
function normalizeUser(user) {
  if (!user || !/^[a-zA-Z0-9._]{1,30}$/.test(user.username || '')) {
    throw new Error('Instagram devolvió una cuenta que no pudimos interpretar.');
  }
  const rawId = user.pk_id ?? user.pk ?? user.id;
  const id = (typeof rawId === 'string' || Number.isSafeInteger(rawId)) && /^\d+$/.test(String(rawId)) ? String(rawId) : null;
  return { username: user.username, name: String(user.full_name || ''), key: user.username.toLowerCase(), id, isPrivate: user.is_private === true };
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
    if (response.status === 429) {
      const error = new Error('Instagram limitó esta consulta. El análisis se detuvo sin generar resultados.');
      error.code = 'IG_RATE_LIMIT';
      throw error;
    }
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

function createActionGate({ accountId, storage, locks, now = Date.now }) {
  if (!/^\d+$/.test(accountId) || !storage || !locks?.request) throw new Error('Este navegador no permite coordinar las pausas entre pestañas. Usá los controles de Instagram.');
  const key = 'touce-circle:cooldown:' + accountId;
  const readUntil = () => {
    const raw = storage.getItem(key);
    if (raw === null) return 0;
    if (!/^\d{1,16}$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw new Error('No pudimos comprobar la espera guardada. Las acciones están deshabilitadas.');
    return Number(raw);
  };
  return {
    remaining: () => Math.max(0, readUntil() - now()),
    async run({ waitMs, action }) {
      if (!Number.isInteger(waitMs) || waitMs < 60000 || waitMs > 300000) throw new Error('Elegí una espera entre 1 y 5 minutos.');
      return locks.request(key, { ifAvailable: true }, async lock => {
        if (!lock) throw new Error('Hay otra acción en curso en una pestaña de Touce Circle.');
        if (readUntil() > now()) throw new Error('Todavía falta completar la espera entre acciones.');
        // Guardar antes de enviar también conserva la pausa si se recarga la página.
        storage.setItem(key, String(now() + waitMs));
        try { return await action(); }
        finally { storage.setItem(key, String(Math.max(readUntil(), now() + waitMs))); }
      });
    }
  };
}

async function unfollowAccount(targetId, { csrf, assertSession, fetcher = fetch, signal } = {}) {
  if (!/^\d+$/.test(targetId) || !csrf || typeof assertSession !== 'function') throw new Error('No pudimos verificar los datos de la cuenta. Volvé a analizar.');
  assertSession();
  const response = await fetcher('/api/v1/friendships/destroy/' + targetId + '/', {
    method: 'POST', credentials: 'same-origin', redirect: 'error', signal,
    headers: { 'X-IG-App-ID': '936619743392459', 'X-CSRFToken': csrf, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ user_id: targetId }).toString()
  });
  if (!response.ok) {
    if (response.status === 429) throw new Error('Instagram limitó las acciones. Se detuvieron los cambios; esperá y revisá tu cuenta.');
    throw new Error('Instagram no confirmó la acción (HTTP ' + response.status + '). Revisá tu cuenta antes de intentar otra vez.');
  }
  let data;
  try { data = await response.json(); } catch { throw new Error('No se pudo confirmar el resultado. Revisá el seguimiento directamente en Instagram.'); }
  assertSession();
  if (data.status !== 'ok' || data.challenge || data.feedback_message || data.friendship_status?.following !== false) {
    throw new Error('Instagram no confirmó que dejaste de seguir la cuenta. Los cambios están detenidos.');
  }
  return true;
}

const WIDGET_CSS = ":host{all:initial;color:#f2f4f8;font-family:Inter,-apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif;font-size:16px;line-height:1.5;color-scheme:dark}*{box-sizing:border-box}button,input{font:inherit}button,a,input{ -webkit-tap-highlight-color:transparent}button{cursor:pointer}button:disabled{opacity:.45;cursor:not-allowed}button:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid #c5fb79;outline-offset:4px}.backdrop{position:fixed;inset:0;background:#03050cc9;backdrop-filter:blur(10px);display:grid;place-items:center;padding:24px}.panel{width:min(860px,100%);max-height:92vh;overflow:auto;background:#11151d;border:1px solid #323945;border-radius:24px;box-shadow:0 32px 120px #0008}.demo .panel{width:100%;max-height:none;box-shadow:0 30px 90px #0005}.head{display:flex;align-items:center;gap:12px;padding:22px 26px;border-bottom:1px solid #292e38}.logo{width:36px;height:36px;border:2px solid #c5fb79;border-radius:50%;display:grid;place-items:center;position:relative;flex:none}.logo:after{content:\"\";width:13px;height:13px;border:2px solid #c5fb79;border-radius:50%}.brand{font-size:17px;font-weight:750;letter-spacing:-.6px}.brand small{display:block;color:#9da6b7;letter-spacing:0;font-size:12px;font-weight:400}.tag{margin-left:auto;color:#c7b8ff;background:#c1acff12;border:1px solid #c1acff30;padding:5px 10px;border-radius:100px;font-size:12px}.icon-btn{width:34px;height:34px;border:1px solid #373e4b;background:transparent;color:#c4cbd6;border-radius:50%;font-size:22px;line-height:1}.body{padding:26px}.intro-label{font-size:12px;color:#c5fb79;letter-spacing:1.7px;text-transform:uppercase;font-weight:650}.title{margin:8px 0;font-size:30px;line-height:1.17;font-weight:650;letter-spacing:-1px}.subtitle{margin:0;color:#9da6b7;font-size:14px;line-height:1.65}.intro-top{display:flex;justify-content:space-between;align-items:center;gap:12px}.primary{border:0;border-radius:10px;background:#c5fb79;color:#172012;padding:13px 19px;font-size:14px;font-weight:700;white-space:nowrap;transition:background .2s,transform .2s}.primary:hover{background:#d5ff9b;transform:translateY(-1px)}.secondary{border:1px solid #3a4351;border-radius:9px;background:transparent;color:#e2e7ef;padding:10px 14px;font-size:14px}.secondary:hover{background:#ffffff08}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:24px 0 20px}.metric{background:#181d27;border:1px solid #282f3b;border-radius:12px;padding:15px 18px}.metric.accent{background:#c5fb7908;border-color:#c5fb7933}.metric strong{display:block;font-size:30px;font-weight:600;letter-spacing:-1px;line-height:1.2}.metric span{font-size:13px;color:#a6afbf}.metric.accent strong{color:#c5fb79}.notice{border:1px solid #333b47;background:#1c2230;border-radius:10px;padding:12px 14px;color:#b7c1d2;font-size:13px;margin-bottom:16px;line-height:1.6}.notice.error{color:#ffc2b9;border-color:#ff827b55;background:#ff827b0a}.notice.good{color:#d1e8b5;border-color:#c5fb7933;background:#c5fb7908}.notice:empty{display:none}.progress{height:4px;background:#2d3541;border-radius:4px;overflow:hidden;margin-top:12px}.progress span{display:block;height:100%;background:#c5fb79;width:35%;animation:scan 1.4s infinite ease-in-out}.progress.determinate span{animation:none;transition:width .3s}.tabs{display:flex;gap:5px;overflow:auto;border-bottom:1px solid #2c3340;padding-bottom:10px;margin-top:18px}.tab{border:0;background:transparent;color:#9fa9ba;border-radius:7px;padding:9px 11px;white-space:nowrap;font-size:13px}.tab[aria-pressed=true]{color:#d0ff96;background:#c5fb7910}.tab span{margin-left:6px;color:inherit;font-size:12px}.tools{display:flex;gap:10px;margin:16px 0}.search-wrap{position:relative;flex:1;min-width:0}.search-icon{position:absolute;top:12px;left:14px;width:14px;height:14px;border:1.5px solid #7e8ba0;border-radius:50%}.search-icon:after{position:absolute;content:\"\";width:5px;height:1.5px;background:#7e8ba0;transform:rotate(45deg);right:-4px;bottom:-2px}.search{width:100%;background:#0e121a;border:1px solid #303847;border-radius:9px;padding:10px 12px 10px 39px;color:#e2e7ef;font-size:14px}.search::placeholder{color:#8d98ac}.list{padding:0;margin:0;list-style:none}.row{display:flex;align-items:center;gap:12px;padding:12px 3px;border-bottom:1px solid #272e3a}.avatar{display:grid;place-items:center;width:37px;height:37px;border-radius:50%;color:#e0d6ff;background:#9e7df324;font-size:13px;font-weight:650;flex:none}.row:nth-child(3n+2) .avatar{color:#ffc4ac;background:#e4a47b1c}.row:nth-child(3n) .avatar{color:#b7dcd8;background:#65b4a71c}.user{min-width:0;flex:1}.username{display:block;color:#e5eaf3;font-size:14px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;font-weight:550}.name{display:block;color:#96a1b5;font-size:12px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}.profile{color:#c0c8d6;text-decoration:none;font-size:12px;border:1px solid #354050;border-radius:7px;padding:6px 10px;white-space:nowrap}.profile:hover{background:#ffffff0a;color:white}.list-footer{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:14px;color:#9ca8bc;font-size:12px}.list-footer button{font-size:12px;padding:6px 10px}.empty{padding:36px 12px;text-align:center;color:#9da6b7;font-size:14px}.empty strong{display:block;color:#e2e7ef;font-size:17px;margin-bottom:7px}.foot{display:flex;justify-content:space-between;gap:12px;padding:15px 26px;border-top:1px solid #2b323e;color:#8e99ac;font-size:12px}.foot strong{color:#c6cedd;font-weight:550}.hint{font-size:12px;color:#8e99ac;margin:16px 0 0}.demo .body{padding:22px}.demo .title{font-size:25px}.demo .metrics{margin:20px 0 8px}.demo .head{padding:16px 22px}.demo .metric{padding:12px}.demo .metric strong{font-size:27px}.demo .row{padding:10px 3px}.demo .hint{display:none}[hidden]{display:none!important}@keyframes scan{0%{transform:translateX(-110%)}100%{transform:translateX(390%)}}@media(max-width:600px){.backdrop{padding:10px}.panel{border-radius:17px;max-height:96vh}.body,.demo .body{padding:18px}.head,.demo .head{padding:16px 18px}.intro-top{align-items:flex-start;flex-direction:column}.title{font-size:26px}.metrics{gap:6px}.metric{padding:12px 9px}.metric strong{font-size:26px}.metric span{font-size:12px}.tools{flex-wrap:wrap}.tools .secondary{padding:9px 10px;font-size:12px}.search-wrap{flex-basis:100%}.tabs{gap:0}.tab{padding:8px;font-size:12px}.foot{padding:14px 18px;font-size:11px}.tag{font-size:11px;padding:4px 8px}.demo .intro-top{flex-direction:row}.demo .intro-top .primary{padding:10px;font-size:12px}.demo .title{font-size:22px}}@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important}}\n.backdrop,.demo{color:#f2f4f8;font-family:Inter,-apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif;font-size:16px;line-height:1.5;color-scheme:dark}\n.list-options{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:0 0 14px;color:#9ba8bd;font-size:12px}.select-wrap{position:relative;display:inline-flex}.select-wrap:after{content:\"\";position:absolute;right:12px;top:12px;width:6px;height:6px;border-right:1.5px solid #a9b5c8;border-bottom:1.5px solid #a9b5c8;transform:rotate(45deg);pointer-events:none}.sorter{appearance:none;background:#141b26;color:#d6deeb;border:1px solid #354154;border-radius:7px;padding:7px 30px 7px 10px;font:inherit;font-size:12px;max-width:100%}.sorter:focus-visible{outline:3px solid #c5fb79;outline-offset:3px}.manage-box{border:1px solid #303a49;border-radius:10px;margin:0 0 16px;background:#151c28}.manage-heading{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px}.switch-label{display:flex;align-items:center;gap:9px;font-size:13px;color:#dbe3f0;cursor:pointer;position:relative}.switch-label input{position:absolute;opacity:0;width:32px;height:20px;margin:0}.switch-track{display:block;width:31px;height:18px;border-radius:20px;background:#3f4a5b;position:relative;flex:none}.switch-track:after{content:\"\";position:absolute;width:12px;height:12px;top:3px;left:3px;background:#e2e8f1;border-radius:50%;transition:transform .2s}.switch-label input:checked+.switch-track{background:#97bf5c}.switch-label input:checked+.switch-track:after{transform:translateX(13px);background:#172012}.switch-label input:focus-visible+.switch-track{outline:3px solid #c5fb79;outline-offset:3px}.switch-label input:disabled~*{opacity:.45}.manage-caption{font-size:11px;color:#91a0b8}.manage-options{border-top:1px solid #303a49;padding:13px;display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px}.wait-label{display:flex;align-items:center;gap:10px;font-size:12px;color:#bcc8da}.manage-options p{flex-basis:100%;margin:0;font-size:12px;color:#9aa9c0;line-height:1.6}.cooldown-text{color:#d0eba9;font-variant-numeric:tabular-nums;font-size:12px}.row-actions{display:flex;align-items:center;justify-content:flex-end;gap:7px;flex-wrap:wrap;max-width:52%}.protect{background:transparent;border:1px solid #354050;border-radius:7px;width:30px;height:30px;font-size:20px;color:#aab7c9;line-height:1}.protect[aria-pressed=true]{color:#c5fb79;border-color:#c5fb7955;background:#c5fb790a}.unfollow{background:#ffa3960a;border:1px solid #ffa39644;color:#ffc1b6;border-radius:7px;padding:6px 9px;font-size:12px}.unfollow:not(:disabled):hover{background:#ffa39618}.feedback{margin-top:12px}.history{margin-top:20px;border-top:1px solid #303a49;color:#a5b3ca;font-size:12px}.history summary{padding:13px 0;cursor:pointer}.activity-list{list-style:none;margin:0;padding:0}.activity-list li{display:flex;justify-content:space-between;gap:10px;border-top:1px solid #303a49;padding:9px 0;font-size:12px;flex-wrap:wrap}.activity-list time{color:#7f90a9}.confirm-overlay{position:fixed;inset:0;z-index:2;background:#050910cc;backdrop-filter:blur(8px);display:grid;place-items:center;padding:20px;font-family:Inter,-apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif;font-size:16px;line-height:1.5;color:#f2f4f8}.confirm-card{width:min(460px,100%);background:#161d29;border:1px solid #49556a;border-radius:18px;padding:28px;box-shadow:0 24px 80px #0008;max-height:90vh;overflow:auto}.confirm-card h3{font-size:23px;line-height:1.3;letter-spacing:-.6px;margin:15px 0;overflow-wrap:anywhere}.confirm-card p{font-size:14px;line-height:1.7;color:#adbbcf;margin:0 0 18px}.confirm-card .confirm-status{background:#ffffff06;border:1px solid #384458;border-radius:9px;padding:12px;color:#d3ddeb}.confirm-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:22px}.danger-primary{background:#ffb7a9;color:#371b18;border:0;border-radius:9px;padding:11px 14px;font-size:14px;font-weight:650}.confirm-actions button{white-space:normal}.confirm-actions button:disabled{opacity:.45;cursor:not-allowed}@media(max-width:600px){.list-options{font-size:11px;gap:8px}.manage-heading{align-items:flex-start}.manage-caption{max-width:90px;text-align:right;line-height:1.4}.row-actions{max-width:45%;gap:5px}.unfollow{font-size:11px;padding:6px}.profile{font-size:11px}.confirm-card{padding:22px}.confirm-card h3{font-size:22px}.confirm-actions{flex-wrap:wrap}.wait-label{flex-wrap:wrap}}\n.switch-track,.switch-track:after{pointer-events:none}.switch-label input{z-index:1;cursor:pointer}\n.file-alternative{padding:22px;border:1px solid #bfa5ff40;border-radius:13px;background:#bfa5ff08}.recovery-label{color:#c8b6f5;font-size:12px;letter-spacing:1.3px}.file-alternative h3{font-size:22px;font-weight:600;letter-spacing:-.5px;line-height:1.3;margin:10px 0}.file-alternative p{color:#b5bfd0;font-size:16px;line-height:1.7;margin:0 0 18px;max-width:630px}.file-alternative .file-link{display:inline-flex;text-decoration:none;white-space:normal;min-height:44px;align-items:center}.file-alternative .recovery-note{font-size:13px;color:#9eabc0;margin:15px 0 0}.notice .limit-explanation{margin:8px 0 0;color:#d8b4b2}.primary:disabled:hover{transform:none;background:#c5fb79}@media(max-width:600px){.file-alternative{padding:17px}.file-alternative h3{font-size:21px}.file-alternative p{font-size:15px}.file-alternative .file-link{width:100%;justify-content:center}}\n";
function createManagement({ el, shadow, demo, context, refresh, changed, setBusy }) {
  const protectedKeys = new Set(), activity = [], memory = new Map();
  let gate = null, gateOwner = null, blocked = false, stage = '', dialog = null, aborter = null, origin = null;
  let order = 'az', remainingSeconds = -1;
  const feedback = el('div', { class: 'notice feedback', role: 'status', 'aria-live': 'polite' });
  const logList = el('ul', { class: 'activity-list' });
  const history = el('details', { class: 'history', hidden: '' }, el('summary', {}, 'Actividad de esta sesión'), logList);
  const manage = el('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Gestionar seguidos', onchange: refresh });
  const interval = el('select', { class: 'sorter', 'aria-label': 'Espera entre acciones' },
    el('option', { value: '60000' }, '1 minuto'), el('option', { value: '120000' }, '2 minutos'), el('option', { value: '300000' }, '5 minutos'));
  const countdown = el('span', { class: 'cooldown-text', role: 'timer', 'aria-live': 'off' });
  const options = el('div', { class: 'manage-options', hidden: '' },
    el('label', { class: 'wait-label' }, 'Espera entre acciones', el('span', { class: 'select-wrap' }, interval)), countdown,
    el('p', {}, 'Confirmación por cuenta. La pausa no garantiza evitar restricciones de Instagram.'));
  const controls = el('div', {},
    el('div', { class: 'list-options' }, el('span', {}, 'Una estrella conserva esa cuenta.'), el('span', { class: 'select-wrap' },
      el('select', { class: 'sorter', 'aria-label': 'Ordenar cuentas', onchange: event => { order = event.target.value; refresh(); } },
        el('option', { value: 'az' }, 'Usuario A–Z'), el('option', { value: 'za' }, 'Usuario Z–A'), el('option', { value: 'name' }, 'Por nombre')))),
    el('div', { class: 'manage-box' }, el('div', { class: 'manage-heading' },
      el('label', { class: 'switch-label' }, manage, el('span', { class: 'switch-track', 'aria-hidden': 'true' }), 'Gestionar seguidos'),
      el('span', { class: 'manage-caption' }, demo ? 'Solo una simulación' : 'Una cuenta por vez')), options));
  const note = (text, error = false) => { feedback.className = 'notice feedback' + (error ? ' error' : ''); feedback.replaceChildren(text); };
  const assertSession = () => {
    if (!demo && document.cookie.match(/(?:^|;\s*)ds_user_id=(\d+)/)?.[1] !== context().ownerId) throw new Error('Cambiaste de cuenta. Volvé a analizar con la sesión correcta.');
  };
  function ensureGate() {
    const owner = demo ? '0' : context().ownerId;
    if (!owner) return;
    if (gateOwner === owner && gate) return;
    if (gateOwner !== owner) { protectedKeys.clear(); activity.length = 0; history.hidden = true; }
    gateOwner = owner;
    gate = createActionGate({ accountId: owner, locks: navigator.locks,
      storage: demo ? { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) } : localStorage });
  }
  function update() {
    let remaining = 0;
    try { ensureGate(); remaining = Math.ceil((gate?.remaining() || 0) / 1000); }
    catch { blocked = true; if (context().result) note('No pudimos coordinar las pausas en este navegador. La gestión está deshabilitada.', true); }
    if (remainingSeconds !== remaining) {
      remainingSeconds = remaining;
      countdown.textContent = remaining ? 'Próxima acción en ' + Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0') : 'Sin acciones pendientes';
    }
    options.hidden = !manage.checked;
    manage.disabled = Boolean(stage) || !context().verified || !gate || blocked || context().busy;
    interval.disabled = Boolean(stage); setBusy(Boolean(stage));
    for (const button of shadow.querySelectorAll('.unfollow')) {
      const key = button.getAttribute('data-key'), user = context().result?.following.find(item => item.key === key);
      button.disabled = !user?.id || !context().verified || blocked || Boolean(stage) || remaining > 0 || protectedKeys.has(key);
      button.title = protectedKeys.has(key) ? 'Quitá la estrella para permitir cambios en esta cuenta.' : remaining ? 'Esperá a que termine el contador.' : blocked ? 'Revisá Instagram y volvé a analizar.' : !user?.id ? 'Instagram no entregó un identificador válido.' : 'Revisar y confirmar esta cuenta';
    }
  }
  const timer = setInterval(update, 1000);
  window.addEventListener('storage', update);
  function cancel() {
    if (stage === 'sending') return;
    aborter?.abort(); dialog?.remove(); dialog = null;
    if (stage !== 'countdown') stage = '';
    origin?.focus(); update();
  }
  function record(user, status) {
    activity.unshift({ username: user.username, status, time: new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) });
    activity.splice(50); history.hidden = false;
    logList.replaceChildren(...activity.map(item => el('li', {}, el('span', {}, '@' + item.username), el('span', {}, item.status), el('time', {}, item.time))));
  }
  function open(user, button) {
    if (stage || blocked || !context().verified || !manage.checked || protectedKeys.has(user.key) || !user.id) return;
    try { assertSession(); if (!gate || gate.remaining()) return; } catch (error) { note(error.message, true); return; }
    stage = 'confirming'; origin = button;
    const message = el('p', { class: 'confirm-status', role: 'status', 'aria-live': 'polite' }, demo ? 'Solo modifica los datos de ejemplo de esta demo.' : 'Esta acción modificará un seguimiento en tu cuenta de Instagram.');
    const cancelButton = el('button', { class: 'secondary', type: 'button', onclick: cancel }, 'Cancelar');
    const confirmButton = el('button', { class: 'danger-primary', type: 'button' }, demo ? 'Confirmar simulación' : 'Confirmar y esperar 5 s');
    dialog = el('div', { class: 'confirm-overlay' }, el('section', { class: 'confirm-card', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'tc-confirm-title', 'aria-describedby': 'tc-confirm-description' },
      el('span', { class: 'intro-label' }, demo ? 'DEMO · SIN CAMBIOS REALES' : 'REVISÁ ANTES DE CONFIRMAR'),
      el('h3', { id: 'tc-confirm-title' }, '¿Dejar de seguir a @' + user.username + '?'),
      el('p', { id: 'tc-confirm-description' }, (context().result.mutual.some(item => item.key === user.key) ? 'Esta cuenta también te sigue. ' : '') +
        (user.isPrivate ? 'Es privada: volver a seguirla puede requerir su aprobación. ' : '') + 'Tenés 5 segundos para cancelar después de confirmar, antes del envío.'),
      message, el('div', { class: 'confirm-actions' }, cancelButton, confirmButton)));
    shadow.append(dialog); update(); cancelButton.focus();
    confirmButton.addEventListener('click', async () => {
      if (stage !== 'confirming') return;
      stage = 'countdown'; aborter = new AbortController(); confirmButton.disabled = true;
      const waitMs = Number(interval.value); let sent = false;
      try {
        for (let seconds = 5; seconds > 0; seconds--) {
          message.textContent = (demo ? 'Simulación' : 'Envío') + ' en ' + seconds + ' s. Todavía podés cancelar.';
          await abortableDelay(1000, aborter.signal);
        }
        assertSession();
        if (!context().result?.following.some(item => item.id === user.id && item.key === user.key) || protectedKeys.has(user.key)) throw new Error('La cuenta cambió o está conservada. Revisá la lista.');
        stage = 'sending'; cancelButton.disabled = true; message.textContent = demo ? 'Simulando…' : 'Enviando. Ya no se puede cancelar; esperá la confirmación.'; update();
        await gate.run({ waitMs, action: async () => {
          sent = true;
          if (demo) return abortableDelay(350);
          const csrf = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith('csrftoken='))?.slice(10);
          return unfollowAccount(user.id, { csrf, assertSession, signal: AbortSignal.timeout(20000) });
        } });
        const current = context().result;
        changed(compareLists(current.followers, current.following.filter(item => item.id !== user.id)));
        record(user, demo ? 'Simulado' : 'Confirmado');
        note((demo ? 'Demo: dejaste de seguir a @' : 'Dejaste de seguir a @') + user.username + '. La espera entre acciones está activa.');
      } catch (error) {
        if (error.name === 'AbortError' && !sent) { record(user, 'Cancelado antes de enviar'); note('Cancelado. No se envió ninguna acción.'); }
        else {
          blocked = true; record(user, sent ? 'Sin confirmar' : 'No enviado');
          note((error.name === 'TimeoutError' ? 'Instagram no respondió a tiempo; el resultado es incierto.' : error.message) + ' Revisá el perfil en Instagram y volvé a analizar antes de hacer cambios. No se reintentará automáticamente.', true);
        }
      } finally {
        stage = ''; aborter = null; dialog?.remove(); dialog = null; update();
        if (origin?.isConnected) origin.focus(); else shadow.querySelector('.search')?.focus();
      }
    });
  }
  return {
    controls, feedback, history, update, cancel,
    get dialog() { return dialog; }, get isBusy() { return Boolean(stage); },
    reset() { manage.checked = false; feedback.replaceChildren(); },
    reviewed() { blocked = false; },
    protectedUsers() { return (context().result?.following || []).filter(user => protectedKeys.has(user.key)); },
    sorted(users) { return [...users].sort((a, b) => order === 'name' ? (a.name || a.username).localeCompare(b.name || b.username) : (order === 'za' ? -1 : 1) * a.key.localeCompare(b.key)); },
    actions(user) {
      if (!context().result?.following.some(item => item.key === user.key)) return [];
      const protectedUser = protectedKeys.has(user.key);
      const protect = el('button', { class: 'protect', type: 'button', 'aria-pressed': String(protectedUser),
        'aria-label': (protectedUser ? 'Quitar de conservadas a ' : 'Conservar a ') + user.username,
        title: protectedUser ? 'Conservada en esta sesión' : 'Conservar en esta sesión', onclick: () => {
          if (protectedKeys.has(user.key)) protectedKeys.delete(user.key); else protectedKeys.add(user.key);
          refresh();
        } }, protectedUser ? '★' : '☆');
      return [protect, manage.checked ? el('button', { class: 'unfollow', type: 'button', 'data-key': user.key, 'aria-label': 'Dejar de seguir a ' + user.username, onclick: event => open(user, event.currentTarget) }, 'Dejar de seguir') : null];
    },
    dispose() {
      if (stage === 'sending') { note('La acción ya fue enviada. Esperá la confirmación antes de cerrar.'); return false; }
      aborter?.abort(); clearInterval(timer); window.removeEventListener('storage', update); return true;
    }
  };
}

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

})();
