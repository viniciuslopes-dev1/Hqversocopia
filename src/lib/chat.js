// Chat de sugestões: o acervo vira uma lista numerada, a IA responde citando os números e aqui eles
// voltam a ser sagas e séries. Assim ela só consegue indicar o que existe na estante.
const PHASES = 160; // letras para os nomes das fases, em cada linha
export const MAX_QUESTION = 500;

// Uma linha por saga ou série. O número é a posição em "stories".
export function catalogOf(stories) {
  return stories.map((s, i) => {
    const total = s.items.length, done = s.items.filter((c) => c.finished).length;
    const years = s.items.map((c) => Number(c.year)).filter((y) => y > 1900);
    const from = Math.min(...years), to = Math.max(...years);
    const state = done === total ? 'lida' : done || s.items.some((c) => c.last_read_at) ? `lendo, ${done} de ${total} lidas` : 'não começada';
    let phases = s.sets.length > 1 ? s.sets.map((x) => x.name).join(', ') : '';
    if (phases.length > PHASES) phases = phases.slice(0, PHASES).replace(/,[^,]*$/, '') + '…';
    return [`[${i + 1}] ${s.name}`, s.saga ? 'saga' : 'série', s.publisher, `${total} ${total === 1 ? 'HQ' : 'HQs'}`,
      years.length ? (from === to ? `${from}` : `${from} a ${to}`) : null, state, phases && 'fases: ' + phases]
      .filter(Boolean).join(' | ').replace(/\s+/g, ' ').slice(0, 390); // o servidor aceita até 400
  });
}

// { text, picks }: a resposta sem os números e as sagas e séries citadas, sem repetir
export function readReply(raw, stories) {
  const picks = [];
  const text = raw.replace(/\s*\[(\d+(?:\s*,\s*\d+)*)\]/g, (_, list) => {
    for (const n of list.split(',')) {
      const s = stories[Number(n) - 1];
      if (s && !picks.includes(s)) picks.push(s);
    }
    return '';
  }).replace(/\*\*|^#+\s*/gm, '').trim();
  return { text, picks };
}

// Só a Vercel tem a parte que fala com a IA; o GitHub Pages chama o endereço dela
const API = () => (location.hostname.endsWith('.vercel.app') ? '' : 'https://hqverso.vercel.app') + '/api/sugestoes';

export async function ask(client, { question, history, catalog }) {
  const { data } = await client.auth.getSession();
  const res = await fetch(API(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (data.session?.access_token || '') },
    body: JSON.stringify({ question, history, catalog }),
  }).catch(() => null);
  const body = await res?.json().catch(() => null);
  if (!res || !body) throw new Error('Não consegui falar com o servidor. Confira sua internet e tente de novo.');
  if (!res.ok) throw new Error(body.error || 'Algo deu errado. Tente de novo.');
  return body.text;
}
