// Lembra onde cada tela da estante estava. Entrar numa pasta começa do topo; voltar (pela seta, pelo
// aparelho ou da leitura) cai no mesmo ponto.
const spots = new Map();
const rows = new Map(); // fileira do início -> quanto foi arrastada
const opened = new Set(); // fases com as HQs lidas à mostra: sem isso, o ponto guardado cairia em outra HQ
let current = null;

const depth = (route) => { const p = route.split('/').filter(Boolean); return ['c', 'p', 'series'].includes(p[0]) ? p.length - 1 : 0; };

export const keepSpot = (route, y) => { spots.set(route, y); };
export function spotFor(route) {
  const from = current;
  current = route;
  if (from !== null && depth(route) > depth(from)) { spots.delete(route); opened.delete(route); }
  return spots.get(route) || 0;
}
export const keepRow = (id, x) => { rows.set(id, x); };
export const rowSpot = (id) => rows.get(id) || 0;
export const showsRead = (route) => opened.has(route);
export const setShowsRead = (route, on) => { on ? opened.add(route) : opened.delete(route); };
export function forgetSpots() { spots.clear(); opened.clear(); rows.clear(); current = null; }
