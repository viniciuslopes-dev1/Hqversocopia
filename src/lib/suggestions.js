// Sugestões do dia: sagas e HQs sorteadas no que ainda não foi começado. O sorteio sai da data, então é
// o mesmo o dia inteiro, em qualquer aparelho, e troca à meia-noite.
const SAGAS = 2;
const dateKey = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-');

function draw(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

// [{ story, comic }]: "comic" é a HQ por onde começar; saga é sugerida inteira
export function suggestionsOf(stories, now = new Date(), count = 5) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), key = dateKey(now);
  // o que foi aberto hoje não conta: começar uma sugestão não pode tirá-la da fileira
  const before = (c) => (c.last_read_at ? new Date(c.last_read_at).getTime() < today : c.finished);
  const pool = stories.filter((s) => !s.extra).map((story) => ({
    story, comic: story.items.find((c) => !(c.finished && before(c))), begun: story.items.some(before), n: draw(key + '\n' + story.name),
  })).filter((x) => x.comic).sort((a, b) => a.begun - b.begun || a.n - b.n);
  const sagas = pool.filter((x) => x.story.saga), others = pool.filter((x) => !x.story.saga);
  const few = Math.max(SAGAS, count - others.length); // sem HQs bastantes, completa com sagas
  const picked = sagas.slice(0, few);
  return [...picked, ...others.slice(0, count - picked.length)].sort((a, b) => a.n - b.n).map(({ story, comic }) => ({ story, comic }));
}
