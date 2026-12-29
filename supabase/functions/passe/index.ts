// Pagamento único que libera a leitura, no ambiente de testes do Asaas.
// Segredo: ASAAS_SANDBOX_KEY ou, sem ele, ASAAS_API_KEY; só vale chave de testes ($aact_hmlg_…).
// O cartão nunca passa por aqui: ele é digitado na página do Asaas.
import { serve, caller, rateLimit, Refused, type Admin, type Caller } from '../_shared/http.ts';
import { PassError, createPass, createSandbox } from '../_shared/passe.js';

const key = [Deno.env.get('ASAAS_SANDBOX_KEY'), Deno.env.get('ASAAS_API_KEY')].map((k) => k?.trim()).find((k) => k?.startsWith('$aact_hmlg_'));
const asaas = createSandbox({ key });

function createRepo(sb: Admin) {
  // deno-lint-ignore no-explicit-any
  const ok = ({ data, error }: any) => { if (error) throw error; return data; };
  const table = () => sb.from('pass_purchases');
  return {
    locked: async (uid: string) => ok(await sb.rpc('pass_locked', { p_user: uid })),
    price: async () => ok(await sb.rpc('pass_price_cents')),
    pending: async (uid: string) => ok(await table().select('*').eq('user_id', uid).eq('status', 'pending').maybeSingle()),
    customer: async (uid: string) => ok(await table().select('customer_id').eq('user_id', uid).not('customer_id', 'is', null).order('created_at', { ascending: false }).limit(1).maybeSingle())?.customer_id,
    // nulo se já existe um pagamento em aberto (índice único do banco)
    insert: async (row: Record<string, unknown>) => {
      const res = await table().insert(row).select().single();
      return res.error?.code === '23505' ? null : ok(res);
    },
    attach: async (id: string, patch: Record<string, unknown>) => ok(await table().update(patch).eq('id', id).select().single()),
    // só fecha o que está em aberto: se o administrador recomeçou o teste no meio, vale o que ele fez
    close: async (id: string, patch: Record<string, unknown>) =>
      ok(await table().update(patch).eq('id', id).eq('status', 'pending').select().maybeSingle()) || ok(await table().select('*').eq('id', id).single()),
  };
}

const LIMITS: Record<string, number> = { criar: 20, conferir: 600, simular: 20 };

serve('passe', async (body, req) => {
  const action = String(body.action || '');
  if (!Object.hasOwn(LIMITS, action)) throw new Refused('Ação inválida');
  const c: Caller = await caller(req);
  await rateLimit(c, 'passe_' + action, LIMITS[action], 3600, action !== 'conferir');
  const pass = createPass({ asaas, repo: createRepo(c.sb) });
  try {
    if (action === 'criar') return await pass.create(c, body);
    if (action === 'simular') return await pass.simulate(c);
    return await pass.check(c);
  } catch (e) {
    if (e instanceof PassError) throw new Refused(e.message, e.status, e.code);
    throw e;
  }
});
