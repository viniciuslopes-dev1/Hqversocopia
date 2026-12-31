import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

// Se uma versão nova do pdf.js trocar ou criar um decodificador de imagem, as páginas
// que usam esse formato voltam a sair em branco sem nenhum erro na tela.
test('o app inclui todos os decodificadores de imagem que o pdf.js pede', () => {
  const worker = read('../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs');
  const asked = [...worker.matchAll(/\b_filename = "([^"]+\.wasm)"/g)].map((m) => m[1]);
  const formats = read('../src/lib/formats.js');
  assert.ok(asked.length >= 2, 'o pdf.js mudou a forma de pedir os decodificadores');
  for (const name of asked) assert.ok(formats.includes(`'${name}':`), 'falta ' + name);
});
