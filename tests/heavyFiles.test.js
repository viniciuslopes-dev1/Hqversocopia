import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { zipSync } from 'fflate';
import unrarFactory from 'node-unrar-js/esm/js/unrar.js';
import { canRead, zipEntries, zipEntryBlob } from '../src/lib/zipFile.js';
import { buffered, createRarReader } from '../src/lib/rarFile.js';

const at = (p) => new URL(p, import.meta.url);
const text = (n) => new TextEncoder().encode(`página ${n} `.repeat(4000));

// Blob que anota quanto foi trazido para a memória
function watched(data) {
  const blob = new Blob([data]);
  const seen = { bytes: 0 };
  return { seen, blob: { size: blob.size, slice(a, b, type) {
    const s = blob.slice(a, b, type), read = s.arrayBuffer.bind(s);
    s.arrayBuffer = () => { seen.bytes += s.size; return read(); };
    return s;
  } } };
}

test('CBZ: abre e lê uma página sem carregar o arquivo inteiro', async () => {
  const pages = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`cap/p${i}.jpg`, new Uint8Array(100_000).fill(i)]));
  const { blob, seen } = watched(zipSync(pages, { level: 0 }));
  const list = await zipEntries(blob);
  assert.equal(list.length, 40);
  const page = await zipEntryBlob(blob, list[7], 'image/jpeg');
  assert.ok(seen.bytes < 100_000, `leu ${seen.bytes} de ${blob.size}`);
  assert.equal(page.type, 'image/jpeg');
  assert.deepEqual(new Uint8Array(await page.arrayBuffer()), pages['cap/p7.jpg']);
});

test('CBZ comprimido e com acento no nome', async () => {
  const blob = new Blob([zipSync({ 'edição/1.jpg': text(1), 'edição/2.jpg': text(2) }, { level: 6, comment: 'fim' })]);
  const list = await zipEntries(blob);
  assert.deepEqual(list.map((e) => e.name), ['edição/1.jpg', 'edição/2.jpg']);
  assert.ok(list.every((e) => e.method === 8 && canRead(e)));
  assert.deepEqual(new Uint8Array(await (await zipEntryBlob(blob, list[1])).arrayBuffer()), text(2));
});

test('CBZ no formato ZIP64', async () => {
  const blob = new Blob([readFileSync(at('fixtures/zip64.cbz'))]);
  const list = await zipEntries(blob);
  assert.deepEqual(list.map((e) => e.name), ['p1.jpg', 'p2.jpg']);
  assert.match(await (await zipEntryBlob(blob, list[1])).text(), /^pagina 2 /);
});

test('CBZ cortado no meio dá erro em vez de abrir pela metade', async () => {
  const data = zipSync({ '1.jpg': text(1) });
  await assert.rejects(zipEntries(new Blob([data.subarray(0, data.length - 40)])));
});

const wasmBinary = readFileSync(at('../node_modules/node-unrar-js/esm/js/unrar.wasm'));
async function openRar(name) {
  const data = new Uint8Array(readFileSync(at('fixtures/' + name)));
  return createRarReader(await unrarFactory({ wasmBinary }), buffered(data.length, (a, b) => data.slice(a, b), 64, 1024));
}
const joined = (parts) => Buffer.concat(parts).toString();

for (const [file, solid] of [['normal.cbr', false], ['solido.cbr', true]]) {
  test(`CBR ${solid ? 'sólido' : 'comum'}: qualquer página, em qualquer ordem`, async () => {
    const rar = await openRar(file);
    const list = rar.list();
    assert.equal(list.solid, solid);
    const pages = list.files.filter((f) => f.name.endsWith('.jpg'));
    assert.deepEqual(pages.map((f) => f.name), ['p1.jpg', 'p10.jpg', 'p2.jpg', 'p3.jpg']);
    for (const i of [2, 3, 0, 1, 1]) {
      assert.ok(joined(rar.extract(pages[i].at)).startsWith(`pagina ${pages[i].name.slice(1, -4)} `));
    }
    rar.close();
  });
}

test('CBR com senha avisa que tem senha', async () => {
  const rar = await openRar('senha.cbr');
  assert.throws(() => rar.list(), (e) => e.locked && /senha/.test(e.message));
});
