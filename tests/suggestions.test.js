import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestionsOf } from '../src/lib/suggestions.js';

const now = new Date(2026, 11, 31, 18), day = (n) => new Date(2026, 11, 31 + n, 9);
const story = (name, saga, extra = {}) => ({ name, saga, items: [1, 2].map((i) => ({ id: name + i, finished: false, last_read_at: null, ...extra })) });
const many = [...Array(20)].flatMap((_, i) => [story('Saga ' + i, true), story('Série ' + i, false)]);
const names = (list, d = now) => suggestionsOf(list, d).map((x) => x.story.name);

test('cinco por dia, misturando sagas e HQs, iguais o dia inteiro', () => {
  const list = suggestionsOf(many, now);
  assert.deepEqual([list.length, list.filter((x) => x.story.saga).length], [5, 2]);
  assert.deepEqual(names(many), names(many, new Date(2026, 11, 31, 0, 5)));
});
test('trocam a cada dia', () => {
  const days = [...Array(10)].map((_, i) => names(many, day(i)).join());
  assert.equal(new Set(days).size, 10);
});
test('o que já foi começado fica de fora; o que começou hoje continua na fileira', () => {
  const first = names(many)[0];
  const read = (at) => many.map((s) => (s.name === first ? story(s.name, s.saga, { last_read_at: at.toISOString() }) : s));
  assert.equal(names(read(day(-1))).includes(first), false);
  assert.deepEqual(names(read(day(0))), names(many));
});
test('acervo pequeno: usa o que tem e nunca sugere o que já foi todo lido', () => {
  assert.equal(names([story('A', true), story('B', true), story('C', true)]).length, 3);
  assert.deepEqual(names([story('Lida', false, { finished: true, last_read_at: day(-3).toISOString() }), story('Nova', false)]), ['Nova']);
  assert.deepEqual(names([]), []);
});
