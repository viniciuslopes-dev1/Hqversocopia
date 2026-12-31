import { arcOf, seriesItems, seriesOf } from './groups.js';
import { byReadingOrder } from './order.js';

const byLast = (a, b) => b.last_read_at.localeCompare(a.last_read_at);

// O que continuar no início. Terminar uma HQ diz mais que abrir: a saga em leitura é a da última
// HQ terminada, e abrir outra só para espiar não a tira do lugar. Sem nenhuma terminada, vale a última aberta.
// "last": a última aberta, quando não é a mesma.
export function resumeOf(all) {
  const opened = all.filter((c) => c.last_read_at && !c.finished).sort(byLast)[0] || null;
  for (const done of all.filter((c) => c.last_read_at && c.finished).sort(byLast)) {
    const list = done.collection ? all.filter((c) => c.collection === done.collection).sort(byReadingOrder) : seriesItems(all, seriesOf(done));
    const comic = list.slice(list.findIndex((c) => c.id === done.id) + 1).find((c) => !c.finished) || list.find((c) => !c.finished);
    if (!comic) continue; // terminou tudo: vale a leitura anterior
    const items = comic.collection ? list.filter((c) => arcOf(c) === arcOf(comic)) : list;
    return { comic, read: items.filter((c) => c.finished).length, total: items.length, last: opened?.id === comic.id ? null : opened };
  }
  return opened && { comic: opened, read: 0, total: 0, last: null };
}
