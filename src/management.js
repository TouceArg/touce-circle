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
