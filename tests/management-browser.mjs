import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const source = await readFile('dist/touce-circle.js', 'utf8');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
try {
  for (const scenario of ['success', 'restricted', 'uncertain', 'session-change', 'unverified']) {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 1000 } });
    await ctx.addCookies([
      { name: 'ds_user_id', value: '123', domain: '.instagram.com', path: '/' },
      { name: 'csrftoken', value: 'fixture_csrf', domain: '.instagram.com', path: '/' }
    ]);
    let following = [{ username: 'ana', pk: '1' }, { username: 'bruno', pk: '2', is_private: true }, { username: 'carla', pk: '3' }], posts = 0;
    await ctx.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      assert.equal(url.hostname, 'www.instagram.com', 'Ninguna solicitud debe salir a terceros');
      if (!url.pathname.startsWith('/api/')) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body>Instagram simulado</body></html>' });
      if (request.method() === 'POST') {
        posts++; assert.equal(url.pathname, '/api/v1/friendships/destroy/2/');
        assert.equal(request.postData(), 'user_id=2'); assert.equal(request.headers()['x-csrftoken'], 'fixture_csrf');
        if (scenario === 'restricted') return route.fulfill({ status: 429, body: '{}' });
        if (scenario === 'uncertain') return route.fulfill({ json: { status: 'ok' } });
        following = following.filter(user => user.pk !== '2');
        return route.fulfill({ json: { status: 'ok', friendship_status: { following: false } } });
      }
      const data = url.pathname.includes('/users/')
        ? { status: 'ok', user: { username: 'touce_test', ...(scenario === 'unverified' ? {} : { follower_count: 1, following_count: following.length }) } }
        : { status: 'ok', users: url.pathname.includes('/followers/') ? [{ username: 'ana', pk: '1' }] : following };
      return route.fulfill({ json: data });
    });
    const open = async () => {
      const page = await ctx.newPage(); page.on('pageerror', error => errors.push(error.message));
      await page.goto('https://www.instagram.com/'); await page.evaluate(source);
      await page.getByRole('button', { name: 'Analizar mi cuenta', exact: true }).click();
      await page.locator('.row').first().waitFor(); return page;
    };
    const page = await open();
    if (scenario === 'unverified') {
      assert.ok(await page.getByRole('switch', { name: 'Gestionar seguidos' }).isDisabled());
      assert.equal(posts, 0); await ctx.close(); console.log('PASS: no permite cambios con totales no verificados.'); continue;
    }
    await page.getByRole('switch', { name: 'Gestionar seguidos' }).check();
    if (scenario === 'success') {
      await page.getByRole('button', { name: 'Conservar a bruno', exact: true }).click();
      assert.ok(await page.getByRole('button', { name: 'Dejar de seguir a bruno', exact: true }).isDisabled());
      await page.getByRole('button', { name: /^Conservadas/ }).click(); assert.equal(await page.locator('.row').count(), 1);
      await page.getByRole('button', { name: 'Quitar de conservadas a bruno', exact: true }).click();
      await page.getByRole('button', { name: 'No te siguen' }).click();
      await page.getByRole('button', { name: 'Dejar de seguir a bruno', exact: true }).click();
      await page.getByRole('button', { name: 'Cancelar', exact: true }).click(); assert.equal(posts, 0);
      await page.getByRole('button', { name: 'Dejar de seguir a bruno', exact: true }).click();
      await page.getByRole('button', { name: 'Confirmar y esperar 5 s', exact: true }).click();
      await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await page.locator('.feedback').filter({ hasText: 'Cancelado. No se envió' }).waitFor(); assert.equal(posts, 0);
    }
    await page.getByRole('button', { name: 'Dejar de seguir a bruno', exact: true }).click();
    assert.ok((await page.locator('#tc-confirm-description').innerText()).includes('privada'));
    if (scenario === 'success') await page.screenshot({ path: '.qa/confirmation.png' });
    await page.getByRole('button', { name: 'Confirmar y esperar 5 s', exact: true }).click();
    if (scenario === 'session-change') await ctx.addCookies([{ name: 'ds_user_id', value: '456', domain: '.instagram.com', path: '/' }]);
    await page.locator('.confirm-overlay').waitFor({ state: 'detached', timeout: 10000 });
    if (scenario === 'success') {
      assert.equal(posts, 1); assert.equal(await page.locator('.row').count(), 1);
      assert.equal(await page.locator('.username').innerText(), '@carla');
      assert.ok(await page.getByRole('button', { name: 'Dejar de seguir a carla', exact: true }).isDisabled());
      assert.ok((await page.locator('.cooldown-text').innerText()).includes('Próxima acción en'));
      await page.screenshot({ path: '.qa/cooldown.png' });
      await page.getByRole('button', { name: 'Cerrar Touce Circle' }).click();
      await page.reload();
      await page.evaluate(source); await page.getByRole('button', { name: 'Analizar mi cuenta', exact: true }).click(); await page.locator('.row').first().waitFor();
      await page.getByRole('switch', { name: 'Gestionar seguidos' }).check();
      assert.ok(await page.getByRole('button', { name: 'Dejar de seguir a carla', exact: true }).isDisabled());
      const otherTab = await open(); await otherTab.getByRole('switch', { name: 'Gestionar seguidos' }).check();
      assert.ok(await otherTab.getByRole('button', { name: 'Dejar de seguir a carla', exact: true }).isDisabled());
      assert.equal(posts, 1);
    } else {
      assert.equal(posts, scenario === 'session-change' ? 0 : 1);
      assert.equal(await page.locator('.row').count(), 2);
      assert.ok(await page.getByRole('switch', { name: 'Gestionar seguidos' }).isDisabled());
      assert.ok(await page.getByRole('button', { name: 'Dejar de seguir a carla', exact: true }).isDisabled());
    }
    await ctx.close(); console.log('PASS: gestión / ' + scenario);
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
