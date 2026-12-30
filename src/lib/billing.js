// Mensalidade: o que a tela precisa saber e fazer. As regras ficam no servidor (Edge Function "assinatura").
import { sb } from './supabase.js';

export async function getBilling() {
  const { data, error } = await sb().rpc('my_billing');
  if (error) throw error;
  return data;
}

export async function billingAction(action, extra = {}) {
  const { data, error } = await sb().functions.invoke('assinatura', { body: { action, ...extra } });
  if (error) {
    const body = await error.context?.json?.().catch(() => null);
    throw Object.assign(new Error(body?.error || 'Sem conexão. Tente de novo.'), { code: body?.code });
  }
  return data;
}

export const money = (cents) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const day = (iso) => new Date(iso.length === 10 ? iso + 'T12:00:00-03:00' : iso)
  .toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: 'numeric', month: 'long', year: 'numeric' });

export function maskCpf(v) {
  const d = v.replace(/\D/g, '').slice(0, 11);
  return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3}\.\d{3})(\d)/, '$1.$2').replace(/^([\d.]{11})(\d)/, '$1-$2');
}

// Qual mensagem mostrar, a partir de my_billing()
export function billingView(b, now = new Date()) {
  const s = b.subscription;
  if (b.exempt) return 'liberada';
  if (!s) return 'nenhuma';
  if (s.refund_requested_at) return s.status === 'refunded' ? 'reembolsada' : 'reembolso';
  if (s.status === 'pending') return 'aguardando';
  if (s.status === 'active') return 'ativa';
  if (s.status === 'past_due') return b.current ? 'atrasada' : 'bloqueada';
  return s.current_period_end && new Date(s.current_period_end) > now ? 'cancelada' : 'encerrada';
}
// Cobrança em aberto que a pessoa precisa pagar à mão, ou null. No cartão e no Pix Automático o mês
// seguinte é cobrado sozinho; no Pix comum, sem este aviso ninguém pagaria antes de atrasar.
export const PIX_AHEAD = 7; // dias antes do vencimento em que o Pix do mês seguinte aparece
const brToday = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(now);
export function toPay(b, auto = false, now = new Date()) {
  const s = b.subscription;
  if (!s || s.refund_requested_at || !['pending', 'active', 'past_due'].includes(s.status)) return null;
  const due = b.payments.filter((p) => p.status === 'PENDING' || p.status === 'OVERDUE').sort((x, y) => x.due_date.localeCompare(y.due_date))[0];
  if (!due) return null;
  if (s.status === 'active') {
    const days = Math.round((new Date(due.due_date) - new Date(brToday(now))) / 86400e3);
    if (s.method !== 'PIX' || auto || days > PIX_AHEAD) return null;
  }
  return due;
}

// Faixa no topo da estante. A situação da assinatura só aparecia dentro de Minha conta, onde quase ninguém entra.
export function billingNotice(b, auto = false, now = new Date()) {
  if (!b?.visible) return null;
  const view = billingView(b, now), due = toPay(b, auto, now);
  if (view === 'bloqueada') return { urgent: true, text: 'Assinatura em atraso: o envio de HQs está parado.', action: 'Pagar' };
  if (view === 'atrasada') return { urgent: true, text: 'O pagamento deste mês não caiu.', action: 'Pagar' };
  if (view === 'aguardando' && due) return { text: 'Falta pagar a sua assinatura.', action: 'Pagar' };
  if (view === 'ativa' && due) return { text: `Seu próximo Pix vence em ${day(due.due_date)}.`, action: 'Pagar' };
  return null;
}
export const canRefund = (b, now = new Date()) => {
  const s = b.subscription;
  return !!s?.refund_until && s.status !== 'refunded' && (!!s.refund_requested_at || new Date(s.refund_until) > now);
};
