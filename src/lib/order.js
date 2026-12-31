import { naturalCompare } from './natural.js';

// Número da edição, com o prólogo antes da 1
const rank = (i) => (/^(pr[oó]logo|prel[uú]dio)/i.test(i || '') ? 0 : 1);
export const byIssue = (a, b) => rank(a.issue) - rank(b.issue) || naturalCompare(a.issue || '', b.issue || '');

// Ordem de leitura: coleção -> fase -> posição na fase -> série/número
export function byReadingOrder(a, b) {
  return (a.arc_order ?? 1e9) - (b.arc_order ?? 1e9)
    || naturalCompare(a.arc || '', b.arc || '')
    || (a.reading_order ?? 1e9) - (b.reading_order ?? 1e9)
    || naturalCompare(a.series || a.title, b.series || b.title)
    || byIssue(a, b);
}

export const comicLabel = (c) => c.title;

// Onde a HQ fica: "Coleção › Fase", ou a série quando não está numa coleção
export const comicPlace = (c) => (c.collection ? [c.collection, c.arc].filter(Boolean).join(' › ') : c.series && c.series !== c.title ? c.series : '');
