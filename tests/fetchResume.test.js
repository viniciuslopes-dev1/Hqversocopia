import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchResume } from '../src/lib/fetchResume.js';

const DATA = Uint8Array.from({ length: 1000 }, (_, i) => i % 251);

// servidor de mentira: "cuts" diz em quantos bytes cada pedido cai
function setup({ cuts = [], ranges = true, full = Infinity } = {}) {
  const disk = { blocks: [], size: 0 };
  const asked = [];
  const parts = {
    load: async () => ({ blocks: [...disk.blocks], size: disk.size }),
    add: async (b, size) => { if (disk.blocks.length >= full) throw Object.assign(new Error('cheio'), { name: 'QuotaExceededError' }); disk.blocks.push(b); disk.size = size; return b; },
    clear: async () => { disk.blocks = []; disk.size = 0; },
  };
  const fetch = async (_, { headers = {} }) => {
    const from = Number(/\d+/.exec(headers.Range || '')?.[0] || 0);
    asked.push(from);
    if (from && ranges === 'erro') throw new TypeError('Failed to fetch');
    const at = ranges ? from : 0, cut = cuts.shift();
    let p = at;
    const body = new ReadableStream({ pull(c) {
      if (cut !== undefined && p - at >= cut) return c.error(new TypeError('network error'));
      if (p >= DATA.length) return c.close();
      c.enqueue(DATA.slice(p, p += 50));
    } }, { highWaterMark: 0 });
    return new Response(body, { status: at ? 206 : 200, headers: { 'content-length': String(DATA.length - at) } });
  };
  const run = (o = {}) => fetchResume({ getUrl: async () => 'u', parts, fetch, wait: async () => {}, block: 100, ...o });
  return { disk, asked, run };
}
const same = async (r) => assert.deepEqual(new Uint8Array(await r.blob.arrayBuffer()), DATA);

test('a conexão cai duas vezes: continua de onde parou', async () => {
  const s = setup({ cuts: [350, 200] });
  const seen = [];
  const r = await s.run({ onProgress: (p) => seen.push(p) });
  await same(r);
  assert.deepEqual(s.asked, [0, 350, 550]);
  assert.ok(r.saved);
  assert.deepEqual(seen, [...seen].sort((a, b) => a - b), 'o progresso nunca volta');
});

test('o app fechou no meio: a próxima abertura aproveita o que já veio', async () => {
  const s = setup({ cuts: [500] });
  await assert.rejects(s.run({ online: () => false }), (e) => e.offline);
  await same(await s.run());
  assert.deepEqual(s.asked, [0, 500]);
});

test('servidor que ignora ou recusa a continuação: recomeça e entrega o arquivo certo', async () => {
  for (const ranges of [false, 'erro']) {
    const s = setup({ cuts: [300], ranges });
    await same(await s.run());
    assert.equal(s.disk.blocks.reduce((n, b) => n + b.size, 0), DATA.length);
  }
});

test('aparelho cheio: a leitura segue, mas não diz que guardou', async () => {
  const r = await setup({ full: 3 }).run();
  await same(r);
  assert.equal(r.saved, false);
  assert.equal(r.saveError.name, 'QuotaExceededError');
});

test('tudo já guardado: não pede nada ao servidor', async () => {
  const s = setup();
  await s.run();
  s.asked.length = 0;
  await same(await s.run());
  assert.deepEqual(s.asked, []);
});

test('sem conseguir nada, desiste em vez de insistir para sempre', async () => {
  const s = setup({ cuts: Array(20).fill(0) });
  await assert.rejects(s.run());
  assert.equal(s.asked.length, 4);
});

test('cancelar para o download na hora', async () => {
  const s = setup(), stop = new AbortController();
  await assert.rejects(s.run({ signal: stop.signal, wait: async () => {}, getUrl: async () => { stop.abort(); throw new TypeError('x'); } }));
  assert.equal(s.asked.length, 0);
});
