import test from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, unzipSync, strToU8 } from 'fflate';
import { parseExportEntries, readExportFiles, MAX_ARCHIVE_BYTES, MAX_LIST_BYTES } from '../src/import.mjs';

const record = username => ({ title: '', string_list_data: [{ value: username, href: 'https://www.instagram.com/' + username + '/', timestamp: 1700000000 }] });
const entry = (name, data) => ({ name, text: JSON.stringify(data) });
const following = names => ({ relationships_following: names.map(username => ({ title: username, string_list_data: [{ href: 'https://www.instagram.com/_u/' + username }] })) });
const simple = () => [entry('followers_1.json', [record('Ana'), record('cami')]), entry('following.json', following(['ana', 'bruno']))];
const file = entry => new File([entry.text], entry.name, { type: 'application/json' });
const archive = entries => new File([zipSync(Object.fromEntries(entries.map(item => [item.name, strToU8(item.text)])))], 'instagram.zip', { type: 'application/zip' });

test('current title-only following schema and case-insensitive comparison', () => {
  const { lists } = parseExportEntries(simple());
  assert.deepEqual(lists.nonMutual.map(user => user.username), ['bruno']);
  assert.deepEqual(lists.mutual.map(user => user.username), ['ana']);
  assert.deepEqual(lists.fans.map(user => user.username), ['cami']);
  assert.equal(lists.nonMutual[0].id, null);
});
test('old wrappers, BOM, href fallback and deduplication', () => {
  const followers = entry('followers.json', { relationships_followers: [record('ana'), record('ANA')] });
  followers.text = '\uFEFF' + followers.text;
  const { lists } = parseExportEntries([followers, entry('following_1.json', [{ string_list_data: [{ href: 'https://www.instagram.com/_u/ana/' }] }, record('b')])]);
  assert.equal(lists.followers.length, 1);
  assert.equal(lists.mutual.length, 1);
  assert.equal(lists.nonMutual.length, 1);
});
test('all numbered parts are merged regardless of selection order', () => {
  const entries = [entry('followers_2.json', [record('bruno')]), ...simple()];
  assert.equal(parseExportEntries(entries).lists.nonMutual.length, 0);
});
test('empty complete lists produce valid empty results', () => {
  const { lists } = parseExportEntries([entry('followers_1.json', []), entry('following.json', following([]))]);
  assert.equal(lists.followers.length, 0); assert.equal(lists.nonMutual.length, 0);
});
test('missing lists, gaps, duplicates and mixed directories fail closed', () => {
  assert.throws(() => parseExportEntries(simple().slice(0, 1)), /Falta la lista/);
  for (const name of ['followers_3.json', 'followers_0.json', 'followers_1.json', 'followers.json']) {
    assert.throws(() => parseExportEntries([...simple(), entry(name, [])]), /partes|duplicadas/);
  }
  const mixed = simple(); mixed[0].name = 'another-account/' + mixed[0].name;
  assert.throws(() => parseExportEntries(mixed), /carpetas distintas/);
});
test('invalid JSON, wrong schema and unknown usernames never produce partial results', () => {
  for (const bad of ['{', '{}', 'null', '[{"string_list_data":[{"value":"<img src=x onerror=alert(1)>"}]}]', '[{"string_list_data":[{"href":"https://evil.example/ana"}]}]', '[{"string_list_data":[{},{}]}]']) {
    const entries = simple(); entries[0].text = bad;
    assert.throws(() => parseExportEntries(entries));
  }
  assert.throws(() => parseExportEntries([entry('../followers_1.json', []), simple()[1]]), /ruta/);
});
test('reads a real ZIP, selects relationship lists and ignores unrelated data', async () => {
  const entries = simple().map(item => ({ ...item, name: 'connections/followers_and_following/' + item.name }));
  entries.push(entry('messages/irrelevant.json', { secret: 'never parsed as a list' }));
  const progress = [];
  const result = await readExportFiles([archive(entries)], unzipSync, message => progress.push(message));
  assert.equal(result.files.length, 2); assert.equal(result.lists.nonMutual[0].username, 'bruno');
  assert.equal(progress.length, 2);
});
test('reads selected JSON files without zip library', async () => {
  const result = await readExportFiles(simple().map(file));
  assert.equal(result.lists.following.length, 2);
});
test('rejects corrupt ZIP, HTML-only ZIP, ZIP mixed with JSON and wrong files', async () => {
  await assert.rejects(readExportFiles([new File(['not a zip'], 'bad.zip')], unzipSync), /ZIP/);
  await assert.rejects(readExportFiles([archive([{ name: 'followers.html', text: '<html></html>' }])], unzipSync), /JSON/);
  await assert.rejects(readExportFiles([archive(simple()), file(simple()[0])], unzipSync), /solo ZIP/);
  await assert.rejects(readExportFiles([new File(['[]'], 'photo.json')], unzipSync), /following.json/);
});
test('limits input and selected decompressed size before allocation', async () => {
  await assert.rejects(readExportFiles([{ name: 'huge.zip', size: MAX_ARCHIVE_BYTES + 1 }], unzipSync), /100 MB/);
  await assert.rejects(readExportFiles([{ name: 'followers_1.json', size: MAX_LIST_BYTES + 1 }], unzipSync), /25 MB/);
  await assert.rejects(readExportFiles([new File(['zip'], 'x.zip')], (_bytes, { filter }) => {
    filter({ name: 'followers_1.json', originalSize: MAX_LIST_BYTES + 1 });
  }), /25 MB/);
  await assert.rejects(readExportFiles(Array.from({ length: 201 }, () => file(simple()[0])), unzipSync), /Elegí un ZIP/);
});
test('invalid UTF-8 and duplicate ZIP entry names are rejected', async () => {
  await assert.rejects(readExportFiles([new File([new Uint8Array([255])], 'followers_1.json'), file(simple()[1])]), /codificación/);
  await assert.rejects(readExportFiles([new File(['zip'], 'x.zip')], (_bytes, { filter }) => {
    filter({ name: 'followers_1.json', originalSize: 2 });
    filter({ name: 'followers_1.json', originalSize: 2 });
  }), /duplicadas/);
});
