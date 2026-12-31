// Lembra onde cada tela da estante estava. Entrar numa pasta começa do topo; voltar (pela seta, pelo
// aparelho ou da leitura) cai no mesmo ponto.
const spots = new Map();
const rows = new Map(); // fileira do início -> quanto foi arrastada
const opened = new Set(); // fases com as HQs lidas à mostra: sem isso, o ponto guardado cairia em outra HQ
const parents = new Map(); // pasta -> tela de onde se entrou nela
let current = null;

// 0: abas; meio: telas de "Ver todas"; daí para dentro, as pastas
const OWN = ['novidades', 'personagens', 'colecoes', 'favoritas'];
const depth = (route) => { const p = route.split('/').filter(Boolean); if (OWN.includes(p[0])) return 0.5; return ['c', 'p', 's', 'series'].includes(p[0]) ? p.length - 1 : 0; };

export const keepSpot = (route, y) => { spots.set(route, y); };
export function spotFor(route) {
  const from = current;
  current = route;
  if (from !== null && depth(route) > depth(from)) { spots.delete(route); opened.delete(route); parents.set(route, from); }
  return spots.get(route) || 0;
}
export const parentOf = (route) => parents.get(route) || null;
// Primeira tela do caminho até aqui: é a aba que fica acesa
export const rootOf = (route) => { while (parents.has(route)) route = parents.get(route); return route; };
export const keepRow = (id, x) => { rows.set(id, x); };
export const rowSpot = (id) => rows.get(id) || 0;
export const showsRead = (route) => opened.has(route);
export const setShowsRead = (route, on) => { on ? opened.add(route) : opened.delete(route); };
export function forgetSpots() { spots.clear(); opened.clear(); rows.clear(); parents.clear(); current = null; }
