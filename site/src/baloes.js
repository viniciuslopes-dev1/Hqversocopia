// Letreiramento da HQ da página. As coordenadas são as da página desenhada (1024 x 1536).
// O mesmo desenho serve para o gibi 3D (arte-fonte/gerar.mjs grava nas imagens) e para a demonstração do toque.
export const PAGINAS = {
  p1: [
    { tipo: 'legenda', x: 172, y: 72, w: 262, h: 66, t: ['Sertão, 2099.'], f: 34 },
    { tipo: 'fala', x: 268, y: 206, w: 400, h: 164, t: ['Devolve o rio,', 'sua lata velha!'], f: 44, para: [392, 372] },
    { tipo: 'som', x: 800, y: 1244, t: ['VRUUUM'], f: 66, giro: -8, cor: '#ffd23f' },
  ],
  p2: [
    { tipo: 'fala', x: 520, y: 100, w: 590, h: 148, t: ['Cinco dias de estrada', 'e eu não passei da página 3.'], f: 37, para: [408, 248] },
    { tipo: 'fala', x: 256, y: 590, w: 462, h: 146, t: ['Quem é que enxerga', 'uma letrinha dessas?!'], f: 35, para: [322, 742] },
    { tipo: 'fala', x: 636, y: 622, w: 232, h: 196, t: ['Moça...', 'toca no', 'balão.'], f: 40, para: [752, 772] },
    { tipo: 'som', x: 146, y: 1096, t: ['TOC!'], f: 76, giro: -10, cor: '#ffd23f' },
    { tipo: 'fala', x: 838, y: 1106, w: 318, h: 150, t: ['Oxente! Ele', 'vem até mim!'], f: 42, para: [664, 1262] },
  ],
  p3: [
    { tipo: 'som', x: 742, y: 712, t: ['ZAAAP!'], f: 100, giro: -9, cor: '#fff' },
    { tipo: 'fala', x: 560, y: 1168, w: 262, h: 112, t: ['Próximo!'], f: 44, para: [742, 1208] },
  ],
  p4: [
    { tipo: 'fala', x: 262, y: 108, w: 420, h: 146, t: ['Só mais uma página', 'e eu durmo.'], f: 38, para: [462, 208] },
    { tipo: 'legenda', x: 868, y: 1456, w: 226, h: 62, t: ['Continua...'], f: 34 },
  ],
};

const n = (v) => v.toFixed(1);

function corpo({ x, y, w, h }) {
  // superelipse com a mão um pouco trêmula, para não parecer botão arredondado
  let d = '';
  const N = 56, e = 2 / 2.7;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const k = 1 + 0.012 * Math.sin(a * 3 + x) + 0.008 * Math.sin(a * 7 + y);
    d += `${i ? 'L' : 'M'}${n(x + Math.sign(c) * Math.abs(c) ** e * (w / 2) * k)} ${n(y + Math.sign(s) * Math.abs(s) ** e * (h / 2) * k)}`;
  }
  return d + 'Z';
}

function rabicho({ x, y, w, h, para: [px, py] }) {
  const dx = px - x, dy = py - y, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
  const k = 0.55 / Math.max(Math.abs(dx) / (w / 2), Math.abs(dy) / (h / 2)), bx = x + dx * k, by = y + dy * k, r = 21;
  const cx = (bx + px) / 2 + nx * 16, cy = (by + py) / 2 + ny * 16;
  return `M${n(bx + nx * r)} ${n(by + ny * r)}Q${n(cx + nx * 9)} ${n(cy + ny * 9)} ${px} ${py}Q${n(cx - nx * 9)} ${n(cy - ny * 9)} ${n(bx - nx * r)} ${n(by - ny * r)}Z`;
}

const texto = (b, extra = '') => b.t.map((l, i) =>
  `<text x="${b.x}" y="${n(b.y + (i - (b.t.length - 1) / 2) * b.f * 1.06 + b.f * 0.33)}" font-size="${b.f}" text-anchor="middle" ${extra}>${l.toUpperCase()}</text>`).join('');

export function desenharBalao(b) {
  if (b.tipo === 'som') {
    return `<g transform="rotate(${b.giro} ${b.x} ${b.y})" font-family="Dela Gothic One">${texto(b, `fill="${b.cor}" stroke="#0b0b10" stroke-width="${b.f * 0.2}" stroke-linejoin="round" paint-order="stroke"`)}</g>`;
  }
  const letra = `<g font-family="Comic Neue" font-weight="700" fill="#0b0b10">${texto(b)}</g>`;
  if (b.tipo === 'legenda') {
    return `<rect x="${b.x - b.w / 2}" y="${b.y - b.h / 2}" width="${b.w}" height="${b.h}" fill="#ffd23f" stroke="#0b0b10" stroke-width="5"/>${letra}`;
  }
  const c = corpo(b), r = rabicho(b);
  return `<g stroke="#0b0b10" stroke-width="11" stroke-linejoin="round"><path d="${r}"/><path d="${c}"/></g><g fill="#fff"><path d="${r}"/><path d="${c}"/></g>${letra}`;
}
