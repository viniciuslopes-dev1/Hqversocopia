// Lembra onde cada tela da estante estava. Entrar numa pasta começa do topo; voltar (pela seta, pelo
// aparelho ou da leitura) cai no mesmo ponto.
const spots = new Map();
let current = null;

const depth = (route) => { const p = route.split('/').filter(Boolean); return ['c', 'p', 'series'].includes(p[0]) ? p.length - 1 : 0; };

export const keepSpot = (route, y) => { spots.set(route, y); };
export function spotFor(route) {
  const from = current;
  current = route;
  if (from !== null && depth(route) > depth(from)) spots.delete(route);
  return spots.get(route) || 0;
}
export function forgetSpots() { spots.clear(); current = null; }
