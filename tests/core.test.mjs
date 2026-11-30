import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUser, compareLists, readList, validateCounts, toCsv, abortableDelay, createActionGate, unfollowAccount } from '../src/core.mjs';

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
  await assert.rejects(readList('123', 'followers', { delay: immediate, fetcher: async () => { requests++; return { ok: false, status: 429 }; } }), error => {
    assert.equal(error.code, 'IG_RATE_LIMIT');
    assert.match(error.message, /limitó/);
    return true;
  });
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

test('conserva IDs exactos y rechaza IDs numéricos que perdieron precisión', () => {
  assert.equal(normalizeUser({ username: 'ana', pk_id: '12345678901234567890' }).id, '12345678901234567890');
  assert.equal(normalizeUser({ username: 'ana', pk: Number.MAX_SAFE_INTEGER + 1 }).id, null);
});

test('la pausa se comparte entre instancias, impide paralelismo y empieza al terminar', async () => {
  const data = new Map(); let time = 1000, locked = false, sends = 0, release;
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const locks = { async request(key, options, run) {
    if (locked) return run(null);
    locked = true;
    try { return await run({ name: key }); } finally { locked = false; }
  } };
  const make = () => createActionGate({ accountId: '123', storage, locks, now: () => time });
  const first = make(), second = make();
  const pending = first.run({ waitMs: 60000, action: () => { sends++; return new Promise(resolve => { release = resolve; }); } });
  await assert.rejects(second.run({ waitMs: 60000, action: () => sends++ }), /otra acción/);
  time = 11000; release(); await pending;
  assert.equal(second.remaining(), 60000);
  await assert.rejects(make().run({ waitMs: 60000, action: () => sends++ }), /espera/);
  assert.equal(sends, 1);
  time += 60000;
  await second.run({ waitMs: 120000, action: () => { sends++; } });
  assert.equal(make().remaining(), 120000); assert.equal(sends, 2);
});

test('una falla mantiene la pausa y un fallo de almacenamiento impide el envío', async () => {
  const data = new Map(); let sends = 0;
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const locks = { request: (key, options, run) => run({}) };
  const gate = createActionGate({ accountId: '123', storage, locks, now: () => 1000 });
  await assert.rejects(gate.run({ waitMs: 60000, action: () => { sends++; throw new Error('429'); } }), /429/);
  assert.equal(gate.remaining(), 60000);
  const unavailable = createActionGate({ accountId: '456', locks, storage: { getItem: () => null, setItem: () => { throw new Error('Storage bloqueado'); } } });
  await assert.rejects(unavailable.run({ waitMs: 60000, action: () => sends++ }), /Storage/);
  assert.equal(sends, 1);
  await assert.rejects(gate.run({ waitMs: 1000, action: () => sends++ }), /entre 1 y 5/);
});

test('envía una sola acción al ID confirmado y requiere confirmación explícita de Instagram', async () => {
  let sent = 0, checks = 0;
  const base = { csrf: 'fixture_csrf', assertSession: () => { checks++; } };
  assert.equal(await unfollowAccount('987', { ...base, fetcher: async (path, options) => {
    sent++; assert.equal(path, '/api/v1/friendships/destroy/987/'); assert.equal(options.method, 'POST');
    assert.equal(options.body, 'user_id=987'); assert.equal(options.headers['X-CSRFToken'], 'fixture_csrf');
    return response({ status: 'ok', friendship_status: { following: false } });
  } }), true);
  assert.equal(sent, 1); assert.equal(checks, 2);
  for (const data of [{ status: 'ok' }, { status: 'ok', friendship_status: { following: true } }, { status: 'fail' }]) {
    await assert.rejects(unfollowAccount('987', { ...base, fetcher: async () => response(data) }), /no confirmó/);
  }
  await assert.rejects(unfollowAccount('987', { ...base, fetcher: async () => ({ ok: false, status: 429 }) }), /limitó/);
});

test('un cambio de sesión impide modificar la cuenta', async () => {
  await assert.rejects(unfollowAccount('987', { csrf: 'fixture', assertSession: () => { throw new Error('Sesión distinta'); }, fetcher: () => assert.fail('No debe enviar') }), /Sesión distinta/);
});
