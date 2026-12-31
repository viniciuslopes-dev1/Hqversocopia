import test from 'node:test';
import assert from 'node:assert/strict';
import { byReadingOrder } from '../src/lib/order.js';
import { dayName, newsOf, storiesOf, storyPath } from '../src/lib/stories.js';

let id = 0;
const now = new Date(2026, 11, 31, 18);
const ago = (d) => new Date(now - d * 86400e3).toISOString();
const hq = (collection, arc, series, extra = {}) => ({ id: ++id, title: series, collection, arc, series, issue: String(id), arc_order: 1, reading_order: id, created_at: ago(1), ...extra });
const find = (all, name) => storiesOf(all).find((s) => s.name === name);

test('saga recém-adicionada, ainda sem coleção, aparece como saga', () => {
  for (const s of ['Batman – A Queda do Morcego', 'Crise Infinita', 'Homem-Aranha – A Saga do Clone', 'Noites de Trevas – Death Metal', 'Tartarugas Ninja – O Último Ronin']) {
    const st = find([hq(null, null, s), hq(null, null, s)], s);
    assert.deepEqual([st.saga, st.items.length], [true, 2], s);
  }
});
test('coleção que junta séries se abre; a que é uma saga fica inteira, com as fases', () => {
  const all = [hq('Essenciais Marvel', 'Guerra Civil', 'Guerra Civil'), hq('Essenciais Marvel', 'Visão', 'Visão'),
    hq('Guerras Secretas', 'Prelúdio', 'Vingadores', { arc_order: 1 }), hq('Guerras Secretas', 'Final', 'Thors', { arc_order: 2 }), hq('Grandes Sagas Marvel', 'Eclipse', 'Eclipse')];
  assert.deepEqual(storiesOf(all).map((s) => [s.name, s.saga, s.sets.length]), [['Eclipse', true, 1], ['Guerra Civil', true, 1], ['Guerras Secretas', true, 2], ['Visão', false, 1]]);
});
test('saga dentro da coleção do personagem aparece nos dois lugares', () => {
  const all = [hq('Superman', 'A Morte do Superman', 'Superman'), hq('Superman', 'As Quatro Estações', 'Superman', { arc_order: 2 })];
  assert.deepEqual(storiesOf(all).map((s) => [s.name, s.saga, s.items.length]), [['A Morte do Superman', true, 1], ['Superman', false, 2]]);
});
test('mesmo nome em coleções diferentes não se mistura', () => {
  const names = storiesOf([hq('Essenciais Marvel', 'Eternos', 'Eternos'), hq('Marvel Moderna', 'Eternos', 'Eternos')]).map((s) => s.name);
  assert.deepEqual(names, ['Eternos (Essenciais Marvel)', 'Eternos (Marvel Moderna)']);
});
test('novidades: um lote é uma novidade só, por dia, e abre na fase certa', () => {
  const all = [hq('Guerras Secretas', 'Prelúdio', 'Vingadores', { created_at: ago(20) }), hq('Guerras Secretas', 'Final', 'Thors', { created_at: ago(0), arc_order: 2 }), hq('Guerras Secretas', 'Final', 'Thors', { created_at: ago(0), arc_order: 2 }),
    hq(null, null, 'Crise Infinita', { created_at: ago(1) }), hq(null, null, 'Antiga', { created_at: ago(90) })];
  const news = newsOf(storiesOf(all), now);
  assert.deepEqual(news.map((d) => [d.day, d.groups.map((g) => [g.story.name, g.items.length])]), [['Hoje', [['Guerras Secretas', 2]]], ['Ontem', [['Crise Infinita', 1]]], ['11 de dezembro', [['Guerras Secretas', 1]]]]);
  assert.equal(decodeURIComponent(storyPath(news[0].groups[0].story, news[0].groups[0].set)), '/s/Guerras Secretas/Final');
  assert.equal(dayName(new Date(2025, 0, 5), now), '5 de janeiro de 2025');
});
test('o prólogo vem antes do número 1', () => {
  const list = ['1', '2B', 'Prólogo', '10', '2'].map((issue) => ({ title: 'x', series: 'x', issue })).sort(byReadingOrder);
  assert.deepEqual(list.map((c) => c.issue), ['Prólogo', '1', '2', '2B', '10']);
});
test('HQ solta com o nome da coleção fica junto dela, sem repetir o nome', () => {
  const all = [hq('Batman', 'Ano Um', 'Batman'), hq(null, null, 'Batman')];
  assert.deepEqual(storiesOf(all).map((s) => [s.name, s.items.length]), [['Batman', 2]]);
});
test('série com o nome de uma saga da mesma coleção não some das novidades', () => {
  const all = [hq('Superman', 'A Morte do Superman', 'Superman'), hq('Superman', 'Funeral', 'A Morte do Superman', { created_at: ago(0) })];
  assert.equal(find(all, 'A Morte do Superman').extra, false);
  assert.equal(newsOf(storiesOf(all), now)[0].groups[0].story.name, 'A Morte do Superman');
});
test('"guerra" no nome do personagem não faz uma saga', () => {
  for (const s of ['Máquina de Guerra', 'Justiceiro – Diário de Guerra']) assert.equal(find([hq(null, null, s)], s).saga, false, s);
  assert.equal(find([hq(null, null, 'Guerra Civil')], 'Guerra Civil').saga, true);
});
