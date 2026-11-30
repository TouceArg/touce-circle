import { chromium } from 'playwright';
import { readFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

await mkdir('.qa', { recursive: true });
const source = await readFile('dist/touce-circle.js', 'utf8');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:4173');
  await page.locator('#touce-circle-panel .row').first().waitFor();
  assert.equal(await page.locator('#touce-circle-panel .row').count(), 4);
  await page.getByRole('button', { name: 'Copiar código', exact: true }).first().click();
  await page.locator('#toast:not([hidden])').waitFor();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(clipboard.replace(/\r\n/g, '\n') === source.replace(/\r\n/g, '\n'), 'El clipboard debe contener el script completo (normalizando saltos de Windows)');
  await page.getByRole('button', { name: 'Mac', exact: true }).click();
  assert.ok((await page.locator('#shortcut').innerText()).includes('Option'));
  await page.locator('#touce-circle-panel').getByRole('button', { name: 'Mutuos' }).click();
  assert.equal(await page.locator('#touce-circle-panel .row').count(), 6);
  await page.getByRole('searchbox', { name: 'Buscar una cuenta' }).fill('valen');
  assert.equal(await page.locator('#touce-circle-panel .row').count(), 1);
  await page.getByRole('searchbox', { name: 'Buscar una cuenta' }).fill('no_existe');
  assert.ok(await page.locator('#touce-circle-panel').getByText('No hay coincidencias.').isVisible());
  await page.getByRole('searchbox', { name: 'Buscar una cuenta' }).fill('');
  await page.locator('#touce-circle-panel').getByRole('button', { name: 'No te siguen' }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#touce-circle-panel').getByRole('button', { name: 'CSV', exact: true }).click();
  const download = await downloadPromise;
  const csv = await readFile(await download.path(), 'utf8');
  assert.ok(csv.includes('luna.ejemplo')); assert.ok(!csv.includes('valen.estudio'));
  await page.locator('#touce-circle-panel').getByRole('button', { name: 'Repetir demo' }).click();
  await page.locator('#touce-circle-panel').getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.locator('#touce-circle-panel').getByText('Análisis cancelado.').waitFor();
  await page.locator('#touce-circle-panel').getByRole('button', { name: 'Repetir demo' }).click();
  await page.locator('#touce-circle-panel .row').first().waitFor();
  await page.getByRole('combobox', { name: 'Ordenar cuentas' }).selectOption('za');
  assert.equal(await page.locator('#touce-circle-panel .username').first().innerText(), '@sofi.creativa');
  await page.getByRole('combobox', { name: 'Ordenar cuentas' }).selectOption('az');
  await page.getByRole('switch', { name: 'Gestionar seguidos' }).check();
  await page.getByRole('button', { name: 'Dejar de seguir a luna.ejemplo', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar simulación', exact: true }).click();
  await page.locator('.feedback').filter({ hasText: 'Demo: dejaste de seguir a @luna.ejemplo' }).waitFor();
  assert.equal(await page.locator('#touce-circle-panel .row').count(), 3);
  await page.reload(); await page.locator('#touce-circle-panel .row').first().waitFor();
  await page.evaluate(() => { window.scrollTo({ top: 0, behavior: 'instant' }); document.activeElement?.blur(); document.getElementById('toast').hidden = true; });
  await page.screenshot({ path: '.qa/desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No horizontal overflow on mobile');
  await page.screenshot({ path: '.qa/mobile.png', fullPage: true });
  console.log('PASS: demo, filtros, búsqueda, clipboard, CSV, cancelación y mobile.');

  for (const scenario of ['success', 'limited', 'limited-after-page', 'mismatch', 'cancel']) {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 1000 } });
    await ctx.addCookies([{ name: 'ds_user_id', value: '123', domain: '.instagram.com', path: '/' }]);
    const app = await ctx.newPage(); let requests = 0;
    app.on('pageerror', error => errors.push(error.message));
    await app.route('**/*', async route => {
      const request = route.request(); const url = new URL(request.url());
      assert.equal(url.hostname, 'www.instagram.com'); assert.equal(request.method(), 'GET');
      if (!url.pathname.startsWith('/api/')) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><button>Instagram simulado</button></body></html>' });
      requests++;
      if (scenario === 'limited' || (scenario === 'limited-after-page' && requests === 3)) return route.fulfill({ status: 429, contentType: 'application/json', body: '{}' });
      const data = url.pathname.includes('/users/')
        ? { status: 'ok', user: { username: 'touce_test', follower_count: scenario === 'mismatch' ? 20 : 1, following_count: 2 } }
        : { status: 'ok', users: url.pathname.includes('/followers/') ? [{ username: 'ana' }] : [{ username: 'ana' }, { username: 'bruno' }] };
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
    });
    await app.goto('https://www.instagram.com/');
    await app.evaluate(source); await app.evaluate(source);
    assert.equal(await app.locator('#touce-circle-panel').count(), 1);
    const panelStyle = await app.locator('.title').evaluate(node => ({ color: getComputedStyle(node).color, font: getComputedStyle(node).fontFamily }));
    assert.equal(panelStyle.color, 'rgb(242, 244, 248)', 'El panel debe tener texto claro aunque la página anfitriona use negro');
    assert.ok(panelStyle.font.includes('Segoe UI'), 'La tipografía debe estar aislada de Instagram');
    await app.getByRole('button', { name: 'Analizar mi cuenta', exact: true }).click();
    if (scenario === 'cancel') {
      await app.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await app.getByText('Análisis cancelado.').waitFor();
      assert.equal(await app.locator('.row').count(), 0);
      assert.equal(await app.locator('.file-alternative').isVisible(), false);
    } else if (scenario === 'success') {
      await app.locator('.row').first().waitFor();
      assert.equal(await app.locator('.row').count(), 1);
      assert.equal(await app.locator('.username').innerText(), '@bruno');
      assert.ok((await app.locator('[data-testid="notice"]').innerText()).includes('Listas completas'));
      assert.equal(requests, 3);
      await app.screenshot({ path: '.qa/instagram-panel.png' });
    } else {
      await app.getByText('No pudimos completar el análisis.').waitFor();
      assert.equal(await app.locator('.row').count(), 0);
      const fileLink = app.getByRole('link', { name: 'Comparar un archivo', exact: true });
      assert.ok(await fileLink.isVisible());
      assert.equal(await fileLink.getAttribute('href'), 'https://toucearg.github.io/touce-circle/celular.html');
      assert.equal(await fileLink.getAttribute('rel'), 'noopener noreferrer');
      if (scenario.startsWith('limited')) {
        const expectedRequests = scenario === 'limited' ? 1 : 3;
        assert.equal(requests, expectedRequests);
        assert.deepEqual(await app.locator('.metric strong').allTextContents(), ['—', '—', '—']);
        const retry = app.getByRole('button', { name: 'Consulta pausada', exact: true });
        assert.ok(await retry.isDisabled());
        // Even a dispatched event must respect the internal guard, including after management updates.
        await retry.dispatchEvent('click');
        await app.clock.install(); await app.clock.fastForward(65000);
        await app.evaluate(source);
        await retry.dispatchEvent('click');
        assert.ok(await retry.isDisabled());
        assert.equal(requests, expectedRequests);
        if (scenario === 'limited') {
          await app.locator('.icon-btn').focus();
          await app.screenshot({ path: '.qa/instagram-limited.png' });
          await app.setViewportSize({ width: 390, height: 844 });
          assert.ok(await app.locator('.panel').evaluate(node => node.scrollWidth <= node.clientWidth));
          await app.screenshot({ path: '.qa/instagram-limited-mobile.png' });
        }
      } else {
        assert.ok(await app.getByRole('button', { name: 'Volver a analizar', exact: true }).isEnabled());
      }
    }
    await app.keyboard.press('Escape'); assert.equal(await app.locator('#touce-circle-panel').count(), 0);
    await ctx.close();
    console.log('PASS: panel Instagram simulado / ' + scenario);
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
