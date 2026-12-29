// Regras do passe com um Asaas e um banco de mentira
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPass, createSandbox, validCpf } from '../supabase/functions/_shared/passe.js';

const U = { id: 'u1', email: 'a@b.c' };
const DADOS = { nome: 'Pessoa de Teste', cpf: '249.715.637-92' };
function world() {
  const rows = [], bills = new Map(), calls = [];
  let n = 0, wall = true;
  const asaas = {
    createCustomer: async () => { calls.push('cliente'); return { id: 'cus' }; },
    updateCustomer: async () => ({ id: 'cus' }),
    createPayment: async (p) => { const b = { ...p, id: 'pay' + ++n, status: 'PENDING', invoiceUrl: 'https://x/' + n }; bills.set(b.id, b); return b; },
    getPayment: async (id) => { if (!bills.has(id)) throw Object.assign(new Error(), { status: 404 }); return bills.get(id); },
    deletePayment: async (id) => { bills.get(id).deleted = true; },
    pixQrCode: async () => ({ encodedImage: 'aaa', payload: '000201' }),
    confirmPayment: async (id) => { bills.get(id).status = 'RECEIVED'; },
  };
  const repo = {
    locked: async () => wall && !rows.some((r) => r.status === 'paid'),
    price: async () => 2490,
    pending: async () => { const r = rows.find((x) => x.status === 'pending'); return r ? { ...r } : null; },
    customer: async () => rows.findLast((r) => r.customer_id)?.customer_id,
    insert: async (r) => { if (rows.some((x) => x.status === 'pending')) return null; const row = { ...r, id: 'p' + (rows.length + 1), status: 'pending', created_at: new Date().toISOString() }; rows.push(row); return { ...row }; },
    attach: async (id, p) => ({ ...Object.assign(rows.find((r) => r.id === id), p) }),
    close: async (id, p) => { const r = rows.find((x) => x.id === id); if (r.status === 'pending') Object.assign(r, p); return { ...r }; },
  };
  return { rows, bills, calls, asaas, repo, pass: createPass({ asaas, repo }), free: () => { wall = false; } };
}

test('Pix: cria a cobrança de R$ 24,90, espera e libera quando o Asaas confirma', async () => {
  const w = world();
  const r = await w.pass.create(U, { metodo: 'PIX', ...DADOS });
  assert.equal(r.status, 'pending');
  assert.equal(r.pix.payload, '000201');
  assert.equal(w.bills.get('pay1').value, 24.9);
  assert.equal((await w.pass.check(U)).status, 'pending');
  w.bills.get('pay1').status = 'RECEIVED';
  assert.equal((await w.pass.check(U)).status, 'paid');
  assert.equal(await w.repo.locked(), false);
});
test('cartão: devolve a página do Asaas, e simular libera', async () => {
  const w = world();
  const r = await w.pass.create(U, { metodo: 'CREDIT_CARD', ...DADOS });
  assert.equal(r.url, 'https://x/1');
  assert.equal(r.pix, null);
  assert.equal((await w.pass.simulate(U)).status, 'paid');
});
test('repetir usa a mesma cobrança; trocar a forma apaga a anterior', async () => {
  const w = world();
  await w.pass.create(U, { metodo: 'PIX', ...DADOS });
  await w.pass.create(U, { metodo: 'PIX', continuar: true });
  assert.equal(w.bills.size, 1);
  await w.pass.create(U, { metodo: 'CREDIT_CARD', ...DADOS });
  assert.equal(w.bills.get('pay1').deleted, true);
  assert.deepEqual(w.rows.map((r) => r.status), ['canceled', 'pending']);
});
test('continuar uma cobrança que venceu pede os dados de novo', async () => {
  const w = world();
  await w.pass.create(U, { metodo: 'PIX', ...DADOS });
  w.bills.get('pay1').status = 'OVERDUE';
  await assert.rejects(w.pass.create(U, { metodo: 'PIX', continuar: true }), { code: 'sem_cobranca' });
  assert.equal(w.rows[0].status, 'canceled');
});
test('recusa dados errados e conta já liberada sem criar cobrança', async () => {
  const w = world();
  await assert.rejects(w.pass.create(U, { metodo: 'BOLETO', ...DADOS }), /Pix ou cartão/);
  await assert.rejects(w.pass.create(U, { metodo: 'PIX', nome: 'Ana', cpf: DADOS.cpf }), /nome completo/);
  await assert.rejects(w.pass.create(U, { metodo: 'PIX', nome: DADOS.nome, cpf: '111.111.111-11' }), /CPF/);
  w.free();
  await assert.rejects(w.pass.create(U, { metodo: 'PIX', ...DADOS }), { code: 'ja_liberada' });
  assert.equal(w.rows.length, 0);
});
test('cobrança de outro pedido ou de valor menor não libera', async () => {
  const w = world();
  await w.pass.create(U, { metodo: 'PIX', ...DADOS });
  Object.assign(w.bills.get('pay1'), { status: 'RECEIVED', value: 1 });
  await assert.rejects(w.pass.check(U), /não confere/);
  assert.equal(await w.repo.locked(), true);
});
test('falha no Asaas não prende a pessoa numa cobrança pela metade', async () => {
  const w = world();
  const real = w.asaas.createPayment;
  w.asaas.createPayment = async () => { throw Object.assign(new Error('CPF recusado'), { status: 400, asaas: true }); };
  await assert.rejects(w.pass.create(U, { metodo: 'PIX', ...DADOS }), /CPF recusado/);
  w.asaas.createPayment = real;
  assert.equal((await w.pass.create(U, { metodo: 'PIX', ...DADOS })).status, 'pending');
});
test('sem QR Code, sobra a página do Asaas', async () => {
  const w = world();
  w.asaas.pixQrCode = async () => { throw new Error('sem chave Pix'); };
  const r = await w.pass.create(U, { metodo: 'PIX', ...DADOS });
  assert.equal(r.pix, null);
  assert.ok(r.url);
});
test('chave de produção é recusada antes de qualquer chamada; a de testes só vai ao sandbox', async () => {
  const urls = [];
  const fetch = async (u) => { urls.push(u); return new Response('{"id":"c"}'); };
  await assert.rejects(createSandbox({ key: '$aact_prod_x', fetch }).createCustomer({}), { code: 'sem_chave' });
  assert.equal(urls.length, 0);
  await createSandbox({ key: '$aact_hmlg_x', fetch }).createCustomer({});
  assert.match(urls[0], /^https:\/\/api-sandbox\.asaas\.com\//);
});
test('validCpf', () => { assert.equal(validCpf(DADOS.cpf), '24971563792'); assert.equal(validCpf('24971563793'), null); });
