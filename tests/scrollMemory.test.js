import test from 'node:test';
import assert from 'node:assert/strict';
import { forgetSpots, keepSpot, parentOf, rootOf, setShowsRead, showsRead, spotFor } from '../src/lib/scrollMemory.js';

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
test('lidas à mostra continuam ao voltar da leitura e recolhem ao entrar de novo', () => {
  forgetSpots();
  spotFor('/'); spotFor('/c/GS/Fase'); setShowsRead('/c/GS/Fase', true);
  spotFor('/c/GS/Fase');
  assert.equal(showsRead('/c/GS/Fase'), true);
  spotFor('/'); spotFor('/c/GS/Fase');
  assert.equal(showsRead('/c/GS/Fase'), false);
});
test('a seta volta para a tela de onde se entrou', () => {
  forgetSpots();
  spotFor('/sagas'); spotFor('/s/Crise'); spotFor('/s/Crise/Fase'); spotFor('/s/Crise');
  assert.deepEqual([parentOf('/s/Crise/Fase'), parentOf('/s/Crise'), parentOf('/s/Outra')], ['/s/Crise', '/sagas', null]);
});
test('fase aberta pelas novidades volta para as novidades', () => {
  forgetSpots();
  spotFor('/sagas'); spotFor('/s/Crise'); spotFor('/sagas'); spotFor('/'); spotFor('/novidades'); spotFor('/s/Crise/Fase');
  assert.deepEqual([parentOf('/s/Crise/Fase'), rootOf('/s/Crise/Fase'), rootOf('/s/Crise')], ['/novidades', '/', '/sagas']);
});
