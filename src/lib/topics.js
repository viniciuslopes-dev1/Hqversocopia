// Editora e personagem de cada HQ, tirados dos nomes que ela já tem (coleção, série, fase e título).
// Nada é gravado: HQ nova entra sozinha no lugar certo. Para criar um tópico, basta uma linha em TOPICS.
import { arcOf, seriesOf } from './groups.js';
import { naturalCompare } from './natural.js';
import { byReadingOrder } from './order.js';

const MARVEL = 'Marvel', DC = 'DC';
export const PUBLISHERS = [MARVEL, DC];
const MIN = 4; // com menos HQs que isso, o personagem não vira tópico

const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Na ordem em que aparecem no início
const TOPICS = [
  { name: 'Homem-Aranha', publisher: MARVEL, test: /homem-aranha|miles morales|amigao da vizinhanca|ilha-aranha|universo-aranha|aranhaverso/ },
  { name: 'Batman', publisher: DC, test: /\bbatman\b|detective comics|cavaleiro das trevas/ },
  { name: 'Vingadores', publisher: MARVEL, test: /\bvingadores\b|era de ultron|guerra civil|invasao secreta|imperio secreto|guerra dos reinos|\bo cerco\b|\bos supremos\b|saga de korvac/ },
  { name: 'Superman', publisher: DC, test: /\bsuperman\b|super-homem/ },
  { name: 'X-Men', publisher: MARVEL, test: /\bx-men\b|wolverine|velho logan|\bmagneto\b|dinastia m\b|era do apocalipse|programa de extermin|e de extincao|futuro esquecido/ },
  { name: 'Mulher-Maravilha', publisher: DC, test: /mulher-maravilha/ },
  { name: 'Liga da Justiça', publisher: DC, test: /liga da justica|guerra de darkseid/ },
  { name: 'Hulk', publisher: MARVEL, test: /\bhulk\b/ },
  { name: 'Demolidor', publisher: MARVEL, test: /\bdemolidor\b/ },
  { name: 'Lanterna Verde', publisher: DC, test: /lanternas? verdes?/ },
  { name: 'Thor', publisher: MARVEL, test: /\bthors?\b/ },
  { name: 'Quarteto Fantástico', publisher: MARVEL, test: /quarteto fantastico/ },
  { name: 'Flash', publisher: DC, test: /\bflash\b|flashpoint/ },
  { name: 'Surfista Prateado', publisher: MARVEL, test: /surfista prateado/ },
  { name: 'Asa Noturna', publisher: DC, test: /asa noturna/ },
  { name: 'Batgirl', publisher: DC, test: /\bbatgirl\b/ },
  { name: 'Aquaman', publisher: DC, test: /\baquaman\b/ },
  { name: 'Capitão América', publisher: MARVEL, test: /capitao america/ },
  { name: 'Homem de Ferro', publisher: MARVEL, test: /homem de ferro|guerra das armaduras/ },
  { name: 'Doutor Estranho', publisher: MARVEL, test: /doutor estranho/ },
  { name: 'Venom', publisher: MARVEL, test: /\bvenom\b|rei de preto/ },
  { name: 'Viúva Negra', publisher: MARVEL, test: /viuva negra/ },
  { name: 'Deadpool', publisher: MARVEL, test: /deadpool/ },
  { name: 'Arlequina', publisher: DC, test: /arlequina|sereias de gotham/ },
];

// O que diz a editora sem ser nome de personagem com tópico
const HINTS = [
  [MARVEL, /marvel|guerras secretas|meia-noite|ultimate|ultimato|desafio infinito|aniquilacao|pecado original|eternos|inumanos|guardioes da galaxia|justiceiro|cavaleiro da lua|feiticeira escarlate/],
  [DC, /\bdc\b|novos 52|gotham|injustica|infinitas terras|^invasao!|aves de rapina|watchmen|v de vinganca|vertigo|sandman|constantine|monstro do pantano|coringa|mulher-gato|jovens titas|shazam|adao negro/],
];
const guess = (text) => HINTS.find(([, re]) => re.test(text))?.[0] || TOPICS.find((t) => t.test.test(text))?.publisher || null;

// A coleção decide primeiro: num encontro das duas editoras, vale onde a HQ foi guardada
export function publisherOf(c) {
  return guess(norm(c.collection)) || guess(norm([c.series, c.arc, c.title].filter(Boolean).join(' ')));
}

// Editora de uma coleção: a da maioria das HQs dela
export function publisherOfAll(items) {
  const count = new Map();
  for (const c of items) { const p = publisherOf(c); count.set(p, (count.get(p) || 0) + 1); }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

const inTopic = (topic, c) => topic.test.test(norm([c.collection, c.series, c.arc, c.title].filter(Boolean).join(' · ')));

// Séries e sagas de um tópico: primeiro as que são dele, depois as participações
function setsOf(topic, items) {
  const sets = new Map();
  for (const c of items) {
    const series = seriesOf(c);
    // coleção sem série própria: vale a fase, se for a coleção do personagem ou se só a fase falar dele
    const byArc = c.collection === topic.name || (!topic.test.test(norm(c.collection)) && topic.test.test(norm(c.arc)));
    const name = series !== c.collection ? series : byArc ? arcOf(c) : c.collection;
    const key = c.collection + '\n' + name;
    if (!sets.has(key)) sets.set(key, { name, collection: c.collection, items: [] });
    sets.get(key).items.push(c);
  }
  // mesmo nome em coleções diferentes são séries diferentes (Dinastia M de 2005 e a das Guerras Secretas)
  const list = [...sets.values()], uses = (name) => list.filter((s) => s.name === name).length;
  const rank = (s) => (s.collection === topic.name ? 0 : norm(s.name).startsWith(norm(topic.name)) ? 1 : norm(s.name).includes(norm(topic.name)) ? 2 : topic.test.test(norm(s.name)) ? 3 : 4);
  return list.map((s) => ({ ...s, name: uses(s.name) > 1 && s.collection ? `${s.name} (${s.collection})` : s.name, items: s.items.sort(byReadingOrder) })).sort((a, b) => {
    const r = rank(a);
    return r - rank(b) || (r === 0 ? byReadingOrder(a.items[0], b.items[0]) : naturalCompare(a.name, b.name));
  });
}

export function topicsOf(all) {
  return TOPICS.map((t) => {
    const found = all.filter((c) => inTopic(t, c));
    const sets = found.length >= MIN ? setsOf(t, found) : [];
    return { name: t.name, publisher: t.publisher, sets, items: sets.flatMap((s) => s.items) };
  }).filter((t) => t.items.length);
}
