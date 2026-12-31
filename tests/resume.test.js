import test from 'node:test';
import assert from 'node:assert/strict';
import { resumeOf } from '../src/lib/resume.js';

const hq = (id, collection, arc, order, extra = {}) => ({ id, title: id, collection, arc, arc_order: arc, reading_order: order, series: id, finished: false, last_read_at: null, ...extra });
const read = (d) => ({ finished: true, last_read_at: `2026-12-${d}` });
const peek = (d) => ({ last_read_at: `2026-12-${d}`, current_page: 3 });

test('espiar outra HQ não tira a saga do lugar', () => {
  const all = [hq('a1', 'GS', 1, 1, read(20)), hq('a2', 'GS', 1, 2, read(21)), hq('a3', 'GS', 1, 3), hq('b1', 'Batman', 1, 1, peek(30))];
  const r = resumeOf(all);
  assert.deepEqual([r.comic.id, r.read, r.total, r.last.id], ['a3', 2, 3, 'b1']);
});
test('segue da última terminada, atravessa a fase e volta às puladas no fim', () => {
  const all = [hq('a1', 'GS', 1, 1), hq('a2', 'GS', 1, 2, read(21)), hq('b1', 'GS', 2, 1)];
  assert.equal(resumeOf(all).comic.id, 'b1');
  Object.assign(all[2], read(22));
  assert.equal(resumeOf(all).comic.id, 'a1');
});
test('a saga toda lida dá lugar à leitura anterior', () => {
  const all = [hq('a1', 'Watchmen', 1, 1, read(25)), hq('b1', 'GS', 1, 1, read(20)), hq('b2', 'GS', 1, 2, peek(24))];
  const r = resumeOf(all);
  assert.deepEqual([r.comic.id, r.last], ['b2', null]);
});
test('sem nenhuma terminada, vale a última aberta; sem leitura, nada', () => {
  assert.equal(resumeOf([hq('a', 'X', 1, 1, peek(20)), hq('b', 'Y', 1, 1, peek(22))]).comic.id, 'b');
  assert.equal(resumeOf([hq('a', 'X', 1, 1)]), null);
});
