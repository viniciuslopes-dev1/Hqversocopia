import test from 'node:test';
import assert from 'node:assert/strict';
import { matches, publisherOf, publisherOfAll, topicsOf } from '../src/lib/topics.js';

let id = 0;
const hq = (collection, arc, series, title = series, order = 1) => ({ id: ++id, title, collection, arc, series, arc_order: order, reading_order: id });
const many = (n, ...a) => Array.from({ length: n }, () => hq(...a));

test('separa DC e Marvel pelo nome da coleção', () => {
  for (const c of ['Essenciais Marvel', 'Marvel Moderna', 'Guerras Secretas', 'Guerras Secretas (1984)', 'Filhos da Meia-Noite', 'Universo Ultimate']) assert.equal(publisherOf(hq(c, 'x', 'x')), 'Marvel', c);
  for (const c of ['A Guerra de Darkseid', 'Aquaman', 'Asa Noturna', 'Aves de Rapina', 'Batgirl', 'Batman', 'Crise nas Infinitas Terras', 'Essenciais DC', 'Flashpoint', 'Gotham', 'Injustiça', 'Invasão!', 'Lanternas Verdes', 'Liga da Justiça', 'Mulher-Maravilha', 'Sereias de Gotham', 'Superman', 'V de Vingança', 'Watchmen']) assert.equal(publisherOf(hq(c, 'x', 'x')), 'DC', c);
});
test('sem coleção, vale a série ou o título; desconhecida fica sem editora', () => {
  assert.equal(publisherOf(hq(null, null, 'Homem-Aranha – Azul')), 'Marvel');
  assert.equal(publisherOf(hq(null, null, null, 'Batman 01')), 'DC');
  assert.equal(publisherOf(hq(null, null, 'Turma da Mônica')), null);
  assert.equal(publisherOf(hq('Grandes Sagas', 'Invasão Secreta', 'Invasão Secreta')), 'Marvel');
});
test('encontro das duas editoras fica na coleção onde foi guardado e nos dois tópicos', () => {
  const both = hq('Batman', 'Demolidor e Batman • Olho por Olho', 'Batman');
  const all = [both, ...many(4, 'Batman', 'Estufa', 'Batman'), ...many(4, 'Marvel Moderna', 'Demolidor (2019)', 'Demolidor (2019)')];
  assert.equal(publisherOf(both), 'DC');
  assert.deepEqual(topicsOf(all).filter((t) => t.items.includes(both)).map((t) => [t.name, t.publisher]), [['Batman', 'DC'], ['Demolidor', 'Marvel']]);
  assert.deepEqual(topicsOf(all).find((t) => t.name === 'Demolidor').sets.map((s) => s.name), ['Demolidor (2019)', 'Demolidor e Batman • Olho por Olho']);
});
test('editora da coleção é a da maioria', () => {
  assert.equal(publisherOfAll([hq(null, null, 'Thor'), hq(null, null, 'Hulk'), hq(null, null, 'Batman')]), 'Marvel');
  assert.equal(publisherOfAll([]), null);
});
test('tópico com poucas HQs não aparece', () => {
  assert.deepEqual(topicsOf(many(3, 'Aquaman', 'Os Novos 52', 'Aquaman')), []);
});
test('dentro do tópico: as séries dele antes das participações, sem repetir HQ', () => {
  const all = [
    ...many(2, 'Invasão!', 'Ordem de leitura', 'Invasão!', 'Batman 429'),
    ...many(1, 'Batman', 'Silêncio', 'Batman', 'Silêncio', 3),
    ...many(2, 'Batman', 'A Piada Mortal', 'Batman', 'A Piada Mortal', 2),
  ];
  const [t] = topicsOf(all);
  assert.deepEqual(t.sets.map((s) => [s.name, s.items.length]), [['A Piada Mortal', 2], ['Silêncio', 1], ['Invasão!', 2]]);
  assert.equal(new Set(t.items).size, 5);
});
test('Gotham não conta como Batman, e Mulher-Aranha não conta como Homem-Aranha', () => {
  assert.deepEqual(topicsOf([...many(5, 'Gotham', 'Caçadora', 'Caçadora'), ...many(5, 'Guerras Secretas', 'Últimos Dias', 'Mulher-Aranha')]), []);
});
test('mesmo nome em coleções diferentes continua separado', () => {
  const [t] = topicsOf([...many(3, 'Essenciais Marvel', 'Dinastia M', 'Dinastia M'), ...many(2, 'Guerras Secretas', 'Zonas de Guerra 3', 'Dinastia M')]).filter((x) => x.name === 'X-Men');
  assert.deepEqual(t.sets.map((s) => [s.name, s.items.length]), [['Dinastia M (Essenciais Marvel)', 3], ['Dinastia M (Guerras Secretas)', 2]]);
});
test('saga sem o nome do personagem entra no tópico, mas só na mesma editora', () => {
  const names = (all) => topicsOf(all).map((t) => t.name);
  assert.deepEqual(names(many(4, 'Grandes Sagas Marvel', 'Império Secreto', 'Império Secreto')), ['Vingadores', 'Capitão América']);
  assert.deepEqual(names(many(4, 'Essenciais DC', 'Guerra Civil dos Lanternas', 'Guerra Civil dos Lanternas')), []);
  assert.deepEqual(names(many(4, 'Essenciais Marvel', 'Desafio Infinito', 'Desafio Infinito')), []);
  assert.deepEqual(names(many(4, null, null, 'Flash Gordon')), []);
});
test('sem hífen também vale, e HQs sem série ficam juntas', () => {
  const [t] = topicsOf([1, 2, 3, 4].map((n) => hq(null, null, null, 'Homem Aranha especial ' + n)));
  assert.deepEqual([t.name, t.sets.map((s) => [s.name, s.items.length])], ['Homem-Aranha', [['Avulsas', 4]]]);
});
test('a busca acha com ou sem travessão e acento, em qualquer ordem', () => {
  assert.equal(matches('batman a queda do morcego', 'Batman – A Queda do Morcego'), true);
  assert.equal(matches('clone homem aranha', 'Homem-Aranha – A Saga do Clone'), true);
  assert.equal(matches('homem formiga', 'Homem-Aranha – A Saga do Clone'), false);
});
test('sagas conhecidas da DC que não dizem a editora', () => {
  for (const series of ['A Noite Mais Densa', 'Crise Final', 'Crise de Identidade', 'O Reino do Amanhã']) assert.equal(publisherOf({ series, title: series }), 'DC', series);
});
