import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogOf, readReply } from '../src/lib/chat.js';
import { storiesOf } from '../src/lib/stories.js';
import { POST, readBody, tooMany } from '../api/sugestoes.js';

const hq = (id, series, extra = {}) => ({ id: String(id), title: `${series} #${id}`, series, collection: null, issue: String(id), year: 2006, created_at: '2026-12-01', finished: false, last_read_at: null, ...extra });
const stories = storiesOf([
  hq(1, 'Batman', { finished: true, last_read_at: '2026-12-02' }), hq(2, 'Batman', { year: 2008 }),
  hq(3, 'Guerra Civil'), hq(4, 'Thor', { finished: true }),
]);
const n = (name) => stories.findIndex((s) => s.name === name) + 1;

test('a estante vira linhas numeradas com o que já foi lido', () => {
  const lines = catalogOf(stories);
  assert.equal(lines.length, 3);
  assert.equal(lines[n('Batman') - 1], `[${n('Batman')}] Batman | série | DC | 2 HQs | 2006 a 2008 | lendo, 1 de 2 lidas`);
  assert.match(lines[n('Guerra Civil') - 1], /saga \| Marvel \| 1 HQ \| 2006 \| não começada$/);
  assert.match(lines[n('Thor') - 1], /\| lida$/);
});

test('os números da resposta viram sagas e séries, sem repetir nem inventar', () => {
  const a = n('Batman'), b = n('Guerra Civil');
  const { text, picks } = readReply(`Vai de **Batman** [${a}] ou Guerra Civil [${b}, 99]. Batman [${a}] é ótimo.`, stories);
  assert.equal(text, 'Vai de Batman ou Guerra Civil. Batman é ótimo.');
  assert.deepEqual(picks.map((s) => s.name), ['Batman', 'Guerra Civil']);
});

test('o servidor recusa pedido vazio ou exagerado e corta a conversa antiga', () => {
  assert.throws(() => readBody(null), /Escreva/);
  assert.throws(() => readBody({ question: 'oi', catalog: [] }), /inválido/);
  assert.throws(() => readBody({ question: 'oi', catalog: ['x'.repeat(401)] }), /inválido/);
  const history = Array.from({ length: 11 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: 'm' + i }));
  const { contents } = readBody({ question: ' oi ', catalog: ['[1] Thor'], history });
  assert.equal(contents[0].role, 'user');
  assert.equal(contents.length, 8);
  assert.deepEqual(contents.at(-1), { role: 'user', parts: [{ text: 'oi' }] });
});

test('limite por pessoa', () => {
  for (let i = 0; i < 20; i++) assert.equal(tooMany('a', 1000), false);
  assert.equal(tooMany('a', 1000), true);
  assert.equal(tooMany('b', 1000), false);
  assert.equal(tooMany('a', 1000 + 10 * 60_000), false);
});

test('sem entrar na conta não chega na IA', async () => {
  const res = await POST(new Request('https://x/api/sugestoes', { method: 'POST', body: '{}', headers: { origin: 'https://viniciuslopes-dev1.github.io' } }));
  assert.equal(res.status, 401);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://viniciuslopes-dev1.github.io');
});
