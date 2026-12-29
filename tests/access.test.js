import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccess, OFFLINE_DAYS } from '../src/lib/access.js';

const DAY = 86_400_000;
const START = Date.UTC(2026, 11, 29);

// aparelho de mentira: o que fica guardado e o relógio
function setup() {
  const disk = new Map();
  const s = { clock: START, disk };
  s.access = createAccess({
    store: { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, String(v)), removeItem: (k) => disk.delete(k) },
    key: 'x.conferido',
    now: () => s.clock,
  });
  return s;
}

test('dentro do prazo, lê offline', () => {
  const s = setup();
  s.access.confirm('ana');
  s.clock += OFFLINE_DAYS * DAY - 1;
  assert.equal(s.access.expired('ana'), false);
});

test('passado o prazo sem conferir a conta, precisa de internet', () => {
  const s = setup();
  s.access.confirm('ana');
  s.clock += OFFLINE_DAYS * DAY + 1;
  assert.equal(s.access.expired('ana'), true);
});

test('conferir de novo recomeça o prazo', () => {
  const s = setup();
  s.access.confirm('ana');
  s.clock += (OFFLINE_DAYS + 1) * DAY;
  s.access.confirm('ana');
  assert.equal(s.access.expired('ana'), false);
});

test('aparelho que nunca conferiu ganha o prazo a partir de agora, uma vez só', () => {
  const s = setup();
  assert.equal(s.access.expired('ana'), false);
  s.clock += OFFLINE_DAYS * DAY + 1;
  assert.equal(s.access.expired('ana'), true);
});

test('atrasar o relógio do aparelho não estica o prazo', () => {
  const s = setup();
  s.access.confirm('ana');
  s.clock -= 2 * DAY;
  assert.equal(s.access.expired('ana'), true);
});

test('acerto pequeno do relógio não fecha a leitura', () => {
  const s = setup();
  s.access.confirm('ana');
  s.clock -= 3_600_000;
  assert.equal(s.access.expired('ana'), false);
});

test('registro estragado conta como vencido', () => {
  const s = setup();
  s.disk.set('x.conferido', '{quebrado');
  assert.equal(s.access.expired('ana'), true);
});
