// Gera as imagens de site/src/arte a partir das artes originais (PNG 1024 x 1536).
// Uso: node site/arte-fonte/gerar.mjs <pasta com os PNGs>
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { PAGINAS, desenharBalao } from '../src/baloes.js';
import { HQS } from '../src/hqs.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const pasta = process.argv[2];
const raiz = new URL('../../', import.meta.url);
const destino = new URL('../src/arte/', import.meta.url);
const b64 = (u) => readFileSync(u).toString('base64');
const fonte = (nome, arq, peso) => `@font-face{font-family:"${nome}";font-weight:${peso};src:url(data:font/woff2;base64,${b64(new URL(`node_modules/@fontsource/${arq}`, raiz))})}`;
const css = fonte('Dela Gothic One', 'dela-gothic-one/files/dela-gothic-one-latin-400-normal.woff2', 400)
  + fonte('Comic Neue', 'comic-neue/files/comic-neue-latin-700-normal.woff2', 700)
  + fonte('Lexend', 'lexend/files/lexend-latin-400-normal.woff2', 400);
const arte = (nome) => `<img src="data:image/png;base64,${b64(`${pasta}/${nome}.png`)}" style="position:absolute;inset:0;width:1024px;height:1536px">`;
const logo = readFileSync(new URL('public/logo.svg', raiz), 'utf8').replace(/<\?xml.*?\?>/, '');

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1024, height: 1536 } });
async function salvar(nome, html, w = 768, q = 0.8) {
  await p.setContent(`<style>${css}*{margin:0;box-sizing:border-box}body{width:1024px;height:1536px;position:relative;overflow:hidden}</style>${html}`);
  await p.evaluate(() => Promise.all([...['400 20px "Dela Gothic One"', '700 20px "Comic Neue"', '400 20px Lexend'].map((f) => document.fonts.load(f)), ...[...document.images].map((i) => i.decode())]));
  const png = (await p.screenshot()).toString('base64');
  const url = await p.evaluate(async ([png, w, q]) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + png; await im.decode();
    const c = document.createElement('canvas'); c.width = w; c.height = w * 1.5;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL('image/webp', q);
  }, [png, w, q]);
  writeFileSync(new URL(`${nome}.webp`, destino), Buffer.from(url.split(',')[1], 'base64'));
}

for (const [nome, baloes] of Object.entries(PAGINAS)) {
  await salvar(nome, `${arte(nome)}<svg viewBox="0 0 1024 1536" style="position:absolute;inset:0">${baloes.map(desenharBalao).join('')}</svg>`);
}
await salvar('p2-arte', arte('p2'), 1024, 0.8);
for (const h of HQS) {
  await salvar(h.id, arte(h.id), 640, 0.78);
  await salvar(`${h.id}-verso`, `<div style="position:absolute;inset:0;background:${h.cor};color:${h.tinta};padding:88px 76px;display:flex;flex-direction:column">
    <p style="font:400 112px/1.02 'Dela Gothic One'">${h.gancho}</p>
    <p style="font:400 54px/1.4 Lexend;margin-top:56px">${h.sinopse}</p>
    <p style="font:400 38px/1.3 Lexend;margin-top:auto;padding-bottom:18px">${h.titulo}, número ${h.numero}</p>
    <div style="height:470px;margin:0 -76px -88px;border-top:12px solid #0b0b10;overflow:hidden;position:relative"><img src="data:image/png;base64,${b64(`${pasta}/${h.id}.png`)}" style="position:absolute;width:1500px;left:-240px;top:${h.recorte}px"></div></div>`, 512, 0.85);
}
await salvar('contracapa', `<div style="position:absolute;inset:0;background:#2c1345;display:grid;place-items:center"><div style="width:660px">${logo.replace('<svg', '<svg width="660"')}</div></div>`, 512, 0.9);
await b.close();
