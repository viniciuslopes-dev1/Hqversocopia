// Mensalidade: assinar, cancelar, pedir reembolso, conferir o pagamento, mostrar o Pix e encerrar junto com a conta.
// Segredo: ASAAS_API_KEY. O cartão nunca passa por aqui; ele é digitado na página do Asaas.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createAsaas } from '../_shared/asaas.js';
import { BillingError, createBilling } from '../_shared/billing.js';
import { createRepo } from '../_shared/repo.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const billing = createBilling({
  asaas: createAsaas({ key: Deno.env.get('ASAAS_API_KEY') }),
  repo: createRepo(db),
});

// Pedidos por hora. Cancelar, reembolsar e encerrar ficam de fora: são direitos da pessoa.
const LIMITS: Record<string, number> = { assinar: 20, pix: 60, atualizar: 600 };
async function limit(uid: string, action: unknown) {
  if (typeof action !== 'string' || !Object.hasOwn(LIMITS, action)) return;
  const { data, error } = await db.rpc('rate_limit_hit', { p_user: uid, p_action: 'assinatura_' + action, p_max: LIMITS[action], p_window_seconds: 3600 });
  if (error) console.error('rate_limit_hit', error); // o contador falhar não pode impedir um pagamento
  else if (data !== true) throw new BillingError(429, 'Muitas tentativas. Espere um pouco e tente de novo.');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: { user } } = await db.auth.getUser(token);
    if (!user) return json({ error: 'Entre na sua conta de novo.' }, 401);
    const input = await req.json().catch(() => ({}));
    await limit(user.id, input?.action);
    switch (input?.action) {
      case 'assinar': return json(await billing.subscribe(user, input));
      case 'cancelar': return json(await billing.cancel(user));
      case 'reembolsar': return json(await billing.refund(user));
      case 'atualizar': return json(await billing.refresh(user));
      case 'pix': return json(await billing.pix(user));
      case 'encerrar_conta': return json(await billing.closeAccount(user));
      default: return json({ error: 'Ação inválida' }, 400);
    }
  } catch (e) {
    if (e instanceof BillingError) return json({ error: e.message, code: e.code }, e.status);
    console.error(e);
    return json({ error: 'O pagamento não respondeu. Tente de novo em alguns minutos.' }, 502);
  }
});
