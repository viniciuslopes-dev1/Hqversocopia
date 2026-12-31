import test from 'node:test';
import assert from 'node:assert/strict';
import { forgetSpots, keepSpot, spotFor } from '../src/lib/scrollMemory.js';

test('voltar cai no mesmo ponto; entrar começa do topo', () => {
  forgetSpots();
  assert.equal(spotFor('/'), 0);
  keepSpot('/', 900);
  assert.equal(spotFor('/p/Batman'), 0);
  keepSpot('/p/Batman', 300);
  assert.equal(spotFor('/p/Batman/Estufa'), 0);
  assert.equal(spotFor('/p/Batman'), 300);
  assert.equal(spotFor('/'), 900);
  assert.equal(spotFor('/p/Batman'), 0); // entrou de novo pelo início
});
test('sair para a leitura e voltar mantém o ponto', () => {
  forgetSpots();
  spotFor('/'); spotFor('/c/Batman/Estufa'); keepSpot('/c/Batman/Estufa', 450);
  assert.equal(spotFor('/c/Batman/Estufa'), 450);
});
