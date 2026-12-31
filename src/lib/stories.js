// O acervo em sagas e séries, que é como se procura uma HQ. Sai dos nomes que ela já tem e nada é
// gravado: HQ nova aparece no lugar certo mesmo sem coleção.
import { arcOf } from './groups.js';
import { naturalCompare } from './natural.js';
import { byReadingOrder } from './order.js';
import { norm, publisherOfAll } from './topics.js';

// O que conta como saga. Uma que não esteja aqui entra se a coleção tiver "Saga" no nome.
const SAGA = new RegExp([
  'sagas?\\b', 'crise\\b', 'guerras?\\b', 'invasao\\b', 'cerco\\b', 'massacre\\b', 'imperio secreto', 'dinastia m\\b', 'desafio infinito', 'infinito$',
  'era (de ultron|das trevas|do apocalipse)', 'aniquilacao', 'rei de preto', 'pecado original', 'ultimato$', 'hulk contra o mundo', 'planeta hulk',
  'filhos da meia noite', 'reinado sombrio', 'vingadores (vs|contra)', 'ilha aranha', 'aranhaverso', 'flashpoint', 'ponto de ignicao', 'injustica\\b',
  'queda do morcego', 'terra de ninguem', 'corte das corujas', 'noites? de trevas', 'death metal', 'morte do superman', 'reino do amanha',
  'noite mais densa', 'dia mais claro', 'hora zero', 'convergencia', 'ultimo ronin', 'ultima cacada',
].map((s) => '\\b' + s).join('|'));
const NOT = /\b(maquina|diario|cao) de guerra\b/; // personagem ou série com "guerra" no nome
const isSaga = (name) => SAGA.test(norm(name).replace(NOT, ''));

// { name, items, sets: fases na ordem de leitura, saga, publisher }
// Coleção que é uma saga, ou que é uma série só, vira um item com as fases dentro. Coleção que só junta
// séries (Essenciais Marvel) se abre: cada série é um item.
export function storiesOf(all) {
  const map = new Map();
  const add = (key, name, saga, extra, c) => {
    if (!map.has(key)) map.set(key, { name, saga, extra, from: c.collection, items: [] });
    const s = map.get(key);
    if (!extra) s.extra = false; // também existe como série: não pode sumir das outras telas
    s.items.push(c);
  };
  const collections = new Set(all.map((c) => c.collection).filter(Boolean));
  for (const c of all) {
    const series = c.series || c.title;
    if (!c.collection) {
      // HQ solta com o nome de uma coleção fica junto dela
      add(collections.has(series) ? series : '\n' + series, series, isSaga(series), false, c);
      continue;
    }
    // "Grandes Sagas Marvel" junta sagas; "Guerras Secretas" é uma
    const shelf = /\bsagas\b/.test(norm(c.collection));
    if (!shelf && isSaga(c.collection)) add(c.collection, c.collection, true, false, c);
    else if (series === c.collection) {
      add(c.collection, c.collection, false, false, c);
      // saga dentro da coleção de um personagem: aparece também entre as sagas
      if (isSaga(arcOf(c))) add(c.collection + '\n' + arcOf(c), arcOf(c), true, true, c);
    } else add(c.collection + '\n' + series, series, shelf || isSaga(series), false, c);
  }
  const list = [...map.values()], uses = new Map();
  for (const s of list) uses.set(s.name, (uses.get(s.name) || 0) + 1);
  return list.map((s) => {
    const items = s.items.sort(byReadingOrder), sets = new Map();
    for (const c of items) { const k = c.collection ? arcOf(c) : s.name; if (!sets.has(k)) sets.set(k, []); sets.get(k).push(c); }
    return {
      name: uses.get(s.name) > 1 && s.from ? `${s.name} (${s.from})` : s.name,
      items, saga: s.saga, extra: s.extra, publisher: publisherOfAll(items),
      sets: [...sets].map(([name, list2]) => ({ name, items: list2 })),
    };
  }).sort((a, b) => naturalCompare(a.name, b.name));
}

const enc = encodeURIComponent;
export const storyPath = (s, set) => '/s/' + enc(s.name) + (set && s.sets.length > 1 ? '/' + enc(set.name) : '');

const DAY = 86400e3;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export function dayName(date, now = new Date()) {
  const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY);
  if (days <= 0) return 'Hoje';
  if (days === 1) return 'Ontem';
  return date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
}

// O que foi adicionado, do mais novo para o mais antigo: [{ day, groups: [{ story, set, items }] }]
// Dez números da mesma saga no mesmo dia são uma novidade só, e ela abre na fase certa.
export function newsOf(stories, now = new Date(), limit = 30) {
  const days = new Map();
  for (const story of stories) {
    if (story.extra) continue;
    for (const c of story.items) {
      const at = new Date(c.created_at), day = startOfDay(at);
      if (now - at > limit * DAY) continue;
      if (!days.has(day)) days.set(day, new Map());
      const groups = days.get(day);
      if (!groups.has(story)) groups.set(story, { story, items: [], last: '' });
      const g = groups.get(story);
      g.items.push(c);
      if (c.created_at > g.last) g.last = c.created_at;
    }
  }
  return [...days].sort((a, b) => b[0] - a[0]).map(([day, groups]) => ({
    day: dayName(new Date(day), now),
    groups: [...groups.values()].sort((a, b) => b.last.localeCompare(a.last)).map((g) => {
      const ids = new Set(g.items.map((c) => c.id));
      return { ...g, set: g.story.sets.find((s) => g.items.length === s.items.filter((c) => ids.has(c.id)).length) || null };
    }),
  }));
}
