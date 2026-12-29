// Regras do passe (pagamento único). Não conhece Deno nem Supabase: recebe `asaas` e `repo`,
// e por isso roda igual nos testes. Só fala com o ambiente de testes do Asaas.
export class PassError extends Error {
  constructor(status, message, code = 'recusado') { super(message); this.status = status; this.code = code; }
}

const PAID = new Set(['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH']);
const GONE = new Set(['OVERDUE', 'REFUNDED', 'CHARGEBACK_REQUESTED']);
const brDate = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);

export function validCpf(value) {
  const c = String(value || '').replace(/\D/g, '');
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return null;
  for (const n of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Number(c[i]) * (n + 1 - i);
    if (((sum * 10) % 11) % 10 !== Number(c[n])) return null;
  }
  return c;
}

// Cliente mínimo do Asaas. A chave de produção é recusada e o endereço é sempre o de testes.
export function createSandbox({ key, fetch = globalThis.fetch }) {
  const ready = !!key?.startsWith('$aact_hmlg_');
  async function call(method, path, body) {
    if (!ready) throw new PassError(503, 'Falta a chave de testes do Asaas no servidor.', 'sem_chave');
    const res = await fetch('https://api-sandbox.asaas.com/v3' + path, {
      method,
      headers: { access_token: key, 'User-Agent': 'HQverso', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.errors?.[0]?.description || `Asaas respondeu ${res.status}`), { status: res.status, asaas: true });
    return data;
  }
  const id = encodeURIComponent;
  return {
    ready,
    createCustomer: (c) => call('POST', '/customers', c),
    updateCustomer: (cid, c) => call('PUT', `/customers/${id(cid)}`, c),
    createPayment: (p) => call('POST', '/payments', p),
    getPayment: (pid) => call('GET', `/payments/${id(pid)}`),
    deletePayment: (pid) => call('DELETE', `/payments/${id(pid)}`),
    pixQrCode: (pid) => call('GET', `/payments/${id(pid)}/pixQrCode`),
    confirmPayment: (pid) => call('POST', `/sandbox/payment/${id(pid)}/confirm`),
  };
}

export function createPass({ asaas, repo, now = () => new Date() }) {
  const missing = (e) => { if (e.status === 404) return null; throw e; };

  // O que a tela precisa para mostrar a cobrança. Sem QR Code, a página do Asaas ainda serve.
  async function view(p) {
    if (p.status !== 'pending') return { status: p.status, method: p.method };
    let pix = null;
    if (p.method === 'PIX') {
      try {
        const q = await asaas.pixQrCode(p.payment_id);
        if (q.encodedImage && q.payload) pix = { image: q.encodedImage, payload: q.payload };
      } catch (e) { console.error('pixQrCode', e.message); }
    }
    return { status: 'pending', method: p.method, url: p.pay_url, pix };
  }

  // A situação vem sempre do Asaas, nunca do que o navegador diz
  async function sync(p) {
    if (p.status !== 'pending' || !p.payment_id) return p;
    const remote = await asaas.getPayment(p.payment_id).catch(missing);
    if (remote && !remote.deleted && PAID.has(remote.status)) {
      const right = remote.externalReference === p.id && Math.round(remote.value * 100) >= p.price_cents;
      if (!right) throw new Error(`Cobrança ${p.payment_id} não confere com o pedido`);
      return repo.close(p.id, { status: 'paid', paid_at: now().toISOString() });
    }
    if (!remote || remote.deleted || GONE.has(remote.status)) return repo.close(p.id, { status: 'canceled' });
    return p;
  }

  async function discard(p) {
    if (p.payment_id) await asaas.deletePayment(p.payment_id).catch(missing);
    await repo.close(p.id, { status: 'canceled' });
  }

  async function create(user, input) {
    if (!(await repo.locked(user.id))) throw new PassError(409, 'Sua conta já está liberada.', 'ja_liberada');
    const method = input.metodo;
    if (method !== 'PIX' && method !== 'CREDIT_CARD') throw new PassError(400, 'Escolha Pix ou cartão.');

    let open = await repo.pending(user.id);
    if (open?.payment_id) open = await sync(open);
    if (open?.status === 'paid') return view(open);
    const reuse = open?.status === 'pending' && open.payment_id && open.method === method;
    if (input.continuar === true) {
      if (reuse) return view(open);
      throw new PassError(409, 'Esta cobrança não vale mais. Preencha os dados para gerar outra.', 'sem_cobranca');
    }

    const name = String(input.nome || '').trim().replace(/\s+/g, ' ');
    if (name.length < 5 || name.length > 100 || !name.includes(' ')) throw new PassError(400, 'Escreva seu nome completo.');
    const cpf = validCpf(input.cpf);
    if (!cpf) throw new PassError(400, 'Confira o CPF.');
    if (reuse) return view(open);
    if (open?.status === 'pending') {
      if (!open.payment_id && now() - new Date(open.created_at) < 60e3) throw new PassError(409, 'Seu pagamento já está sendo criado. Espere um instante.');
      await discard(open);
    }

    const price = await repo.price();
    const row = await repo.insert({ user_id: user.id, method, price_cents: price });
    if (!row) throw new PassError(409, 'Seu pagamento já está sendo criado. Espere um instante.');
    let payment;
    try {
      const customer = { name, cpfCnpj: cpf, email: user.email, externalReference: user.id, notificationDisabled: true };
      const known = await repo.customer(user.id);
      const { id: customerId } = known ? await asaas.updateCustomer(known, customer) : await asaas.createCustomer(customer);
      payment = await asaas.createPayment({
        customer: customerId, billingType: method, value: price / 100, dueDate: brDate(now()),
        description: 'HQverso, pagamento único (teste)', externalReference: row.id,
      });
      const saved = await repo.attach(row.id, { customer_id: customerId, payment_id: payment.id, pay_url: payment.invoiceUrl });
      return await view(saved);
    } catch (e) {
      await discard({ ...row, payment_id: payment?.id }).catch((x) => console.error('discard', x));
      if (e.asaas && e.status === 400) throw new PassError(400, `O Asaas recusou: ${e.message}`);
      if (e.asaas && e.status === 401) throw new PassError(503, 'O Asaas não aceitou a chave de testes.', 'sem_chave');
      throw e;
    }
  }

  async function check(user) {
    const open = await repo.pending(user.id);
    if (open?.payment_id) return { status: (await sync(open)).status };
    return { status: (await repo.locked(user.id)) ? 'none' : 'paid' };
  }

  // Faz o papel de quem paga. Só existe no ambiente de testes.
  async function simulate(user) {
    const open = await repo.pending(user.id);
    if (!open?.payment_id) throw new PassError(404, 'Não há pagamento em aberto.');
    try { await asaas.confirmPayment(open.payment_id); } catch (e) {
      if (e.asaas && e.status === 400) throw new PassError(400, `O Asaas recusou: ${e.message}`);
      throw e;
    }
    return { status: (await sync(open)).status };
  }

  return { create, check, simulate };
}
