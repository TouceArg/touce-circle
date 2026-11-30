import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUser, compareLists, readList, validateCounts, toCsv, abortableDelay } from '../src/core.mjs';

const user = username => ({ username, full_name: username });
const normalized = names => names.map(name => normalizeUser(user(name)));
const response = data => ({ ok: true, status: 200, json: async () => data });
const pages = data => {
  let index = 0;
  return async (path, options) => {
    assert.match(path, /^\/api\/v1\/friendships\/123\/(followers|following)\//);
    assert.equal(options.method, 'GET'); assert.equal(options.credentials, 'same-origin');
    assert.ok(index < data.length, 'No debe consultar páginas extra');
    return response(data[index++]);
  };
};
const immediate = async () => {};

test('compara seguimientos en ambos sentidos sin distinguir mayúsculas', () => {
  const data = compareLists(normalized(['ANA', 'bruno']), normalized(['ana', 'carla']));
  assert.deepEqual(data.nonMutual.map(x => x.username), ['carla']);
  assert.deepEqual(data.mutual.map(x => x.username), ['ana']);
  assert.deepEqual(data.fans.map(x => x.username), ['bruno']);
});
test('pagina, elimina duplicados y conserva las cuentas de la segunda página', async () => {
  const users = await readList('123', 'followers', { delay: immediate, fetcher: pages([
    { status: 'ok', users: [user('ana'), user('bruno')], next_max_id: 'page&2' },
    { status: 'ok', users: [user('ana'), user('carla')] }
  ]) });
  assert.deepEqual(users.map(x => x.username), ['ana', 'bruno', 'carla']);
});
test('no presenta datos cuando se repite el cursor', async () => {
  await assert.rejects(readList('123', 'followers', { delay: immediate, fetcher: pages([
    { status: 'ok', users: [user('ana')], next_max_id: 'same' },
    { status: 'ok', users: [user('bruno')], next_max_id: 'same' }
  ]) }), /no pudo completarse/);
});
test('un límite 429 detiene las solicitudes sin reintentos', async () => {
  let requests = 0;
  await assert.rejects(readList('123', 'followers', { delay: immediate, fetcher: async () => { requests++; return { ok: false, status: 429 }; } }), /limitó/);
  assert.equal(requests, 1);
});
test('rechaza listas limitadas, paginación incompleta y formato inválido', async () => {
  for (const data of [
    { status: 'ok', users: [], should_limit_list_of_followers: true },
    { status: 'ok', users: [user('ana')], has_more: true },
    { status: 'ok', users: [user('ana')], next_max_id: {} },
    { status: 'ok', users: [user('<img>')] },
    { status: 'fail', message: 'challenge_required' }
  ]) await assert.rejects(readList('123', 'followers', { delay: immediate, fetcher: pages([data]) }));
});
test('solo marca completos los resultados cuyos totales coinciden', () => {
  const result = compareLists(normalized(['ana']), normalized(['bruno']));
  assert.equal(validateCounts(result, { followers: 1, following: 1 }), true);
  assert.equal(validateCounts(result, {}), false);
  assert.throws(() => validateCounts(result, { followers: 2, following: 1 }), /no coinciden/);
});
test('un cambio de cuenta interrumpe la lectura', async () => {
  let calls = 0;
  await assert.rejects(readList('123', 'followers', {
    delay: immediate, fetcher: pages([{ status: 'ok', users: [user('ana')] }]),
    assertSession() { if (++calls === 2) throw new Error('Cuenta distinta'); }
  }), /Cuenta distinta/);
});
test('la cancelación interrumpe la espera sin consultar Instagram', async () => {
  const controller = new AbortController();
  const pending = abortableDelay(60000, controller.signal); controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  await assert.rejects(readList('123', 'followers', { signal: controller.signal, fetcher: () => { throw new Error('No debe consultar'); } }), { name: 'AbortError' });
});
test('CSV contiene usuario y enlace, sin nombres interpretables como fórmulas', () => {
  const csv = toCsv([{ username: 'ana', name: '=SUM(1,2)' }]);
  assert.ok(csv.startsWith('\uFEFFUsuario,Perfil\r\n'));
  assert.ok(csv.includes('"@ana","https://www.instagram.com/ana/"'));
  assert.ok(!csv.includes('=SUM'));
});
