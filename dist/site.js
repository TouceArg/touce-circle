(() => {
  const textarea = document.getElementById('source-code');
  const details = document.getElementById('source-details');
  const toast = document.getElementById('toast');
  let toastTimer, sourcePromise;
  const loadSource = () => sourcePromise ||= fetch('touce-circle.js', { cache: 'no-cache' })
    .then(response => { if (!response.ok) throw new Error('No se pudo cargar el código.'); return response.text(); })
    .then(source => { if (!source.startsWith('/* Touce Circle')) throw new Error('El archivo no es el esperado.'); textarea.value = source; return source; })
    .catch(error => { sourcePromise = null; textarea.value = 'No se pudo cargar el código. Recargá la página para volver a intentar.'; throw error; });
  const notify = (message, error = false) => {
    clearTimeout(toastTimer); toast.textContent = message; toast.classList.toggle('error', error); toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, error ? 8000 : 5000);
  };
  document.querySelectorAll('[data-copy]').forEach(button => button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const source = await loadSource();
      try { await navigator.clipboard.writeText(source); notify('¡Código copiado! Pegalo en la consola de Instagram.'); }
      catch {
        details.open = true; textarea.focus(); textarea.select(); details.scrollIntoView({ behavior: 'smooth', block: 'center' });
        notify('El código está seleccionado. Copialo con Ctrl+C o Cmd+C.', true);
      }
    } catch { notify('No pudimos cargar el código. Recargá la página e intentá otra vez.', true); }
    finally { button.disabled = false; }
  }));
  document.getElementById('view-code').addEventListener('click', () => {
    details.open = true; details.scrollIntoView({ behavior: 'smooth', block: 'start' }); loadSource().catch(() => {});
  });
  details.addEventListener('toggle', () => { if (details.open) loadSource().catch(() => {}); });
  const setOs = os => {
    document.querySelectorAll('[data-os]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.os === os)));
    const shortcut = document.getElementById('shortcut'); shortcut.replaceChildren();
    (os === 'mac' ? ['⌘ Cmd', '⌥ Option', 'J'] : ['Ctrl', 'Shift', 'J']).forEach((key, index) => {
      if (index) { const plus = document.createElement('span'); plus.textContent = '+'; shortcut.append(plus); }
      const kbd = document.createElement('kbd'); kbd.textContent = key; shortcut.append(kbd);
    });
  };
  document.querySelectorAll('[data-os]').forEach(button => button.addEventListener('click', () => setOs(button.dataset.os)));
  if (/Mac/.test(navigator.platform)) setOs('mac');
  loadSource().catch(() => {});
})();
