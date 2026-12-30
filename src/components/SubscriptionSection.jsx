import { useCallback, useEffect, useState } from 'react';
import { getBilling, billingAction, billingView, canRefund, toPay, money, day, maskCpf } from '../lib/billing.js';
import { IS_COPY } from '../lib/appId.js';
import Sheet from './Sheet.jsx';
import PixPay from './PixPay.jsx';
import ResumoContratacao from './legal/ResumoContratacao.jsx';
import { IconClose } from './icons.jsx';

const METHOD = { PIX: 'Pix', CREDIT_CARD: 'cartão de crédito' };
const PAY_STATUS = {
  PENDING: 'Em aberto', OVERDUE: 'Vencida', RECEIVED: 'Paga', CONFIRMED: 'Paga', RECEIVED_IN_CASH: 'Paga',
  REFUNDED: 'Devolvida', REFUND_REQUESTED: 'Devolução em andamento', REFUND_IN_PROGRESS: 'Devolução em andamento',
  AWAITING_RISK_ANALYSIS: 'Em análise', DELETED: 'Cancelada',
};

// Seção "Assinatura" da conta. Some sozinha enquanto a cobrança está desligada, e não existe na cópia pessoal.
export default function SubscriptionSection() {
  return IS_COPY ? null : <Subscription />;
}

function Subscription() {
  const [b, setB] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [form, setForm] = useState(false);
  const [paying, setPaying] = useState(false); // folha com o QR Code
  const [auto, setAuto] = useState(null); // Pix Automático autorizado? null = ainda não se sabe

  const load = useCallback(() => getBilling().then(setB).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  const status = b?.visible ? b.subscription?.status : null;
  // ao voltar da página de pagamento, confere na hora se já foi pago
  useEffect(() => {
    const look = () => billingAction('atualizar').then((r) => { setAuto(r.pix_automatico); return load(); }).catch(() => {});
    // assinatura em dia: confere uma vez, para o caso de um aviso do Asaas ter se perdido
    if (status === 'active') { look(); return; }
    if (status !== 'pending' && status !== 'past_due') return;
    const check = () => { if (!document.hidden) look(); };
    check();
    document.addEventListener('visibilitychange', check);
    const t = setInterval(check, 15000);
    return () => { document.removeEventListener('visibilitychange', check); clearInterval(t); };
  }, [status, load]);

  if (!b?.visible) return null;
  const s = b.subscription;
  const view = billingView(b);

  const run = async (action, question, done) => {
    if (!confirm(question)) return;
    setBusy(true); setMsg(null);
    try {
      const r = await billingAction(action);
      setMsg({ ok: true, text: done(r) });
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    await load();
    setBusy(false);
  };
  const cancel = () => run('cancelar',
    view === 'aguardando' ? 'Desistir desta assinatura? Nada foi cobrado.'
      : s.current_period_end && new Date(s.current_period_end) > new Date()
        ? `Cancelar a assinatura? Não haverá novas cobranças, e você continua como assinante até ${day(s.current_period_end)}.`
        : 'Cancelar a assinatura? Não haverá novas cobranças.',
    () => 'Assinatura cancelada. Você não será mais cobrado.');
  const refund = () => run('reembolsar',
    'Cancelar e receber o dinheiro de volta? A assinatura termina agora, e o valor volta inteiro para a forma de pagamento que você usou.',
    (r) => (r.pendente ? 'Pedido registrado. A devolução ainda está sendo processada.'
      : 'Assinatura cancelada. O dinheiro está voltando para você. No cartão, pode levar até 10 dias úteis para aparecer na fatura.'));

  const due = toPay(b, auto);
  const payLink = s?.method === 'PIX' && due
    ? <button className="btn primary block" onClick={() => setPaying(true)}>Pagar com Pix</button>
    : s?.pay_url && <a className="btn primary block" href={s.pay_url} target="_blank" rel="noreferrer">{view === 'aguardando' ? 'Ir para o pagamento' : 'Pagar agora'}</a>;
  const subscribeBtn = b.can_subscribe && <button className="btn primary block" onClick={() => { setMsg(null); setForm(true); }}>Assinar por {money(b.price_cents)} por mês</button>;

  return (
    <section className="card-box billing">
      <h3>Assinatura</h3>
      {b.mode === 'test' && b.can_subscribe && <p className="billing-test">Modo de teste: nenhum dinheiro é cobrado.</p>}

      {view === 'liberada' && <p className="muted">Sua conta é liberada. Você usa o HQverso sem pagar.</p>}
      {view === 'nenhuma' && <><p className="muted">Assine para guardar suas HQs no HQverso e ler em qualquer aparelho.</p>{subscribeBtn}</>}
      {view === 'aguardando' && <><p className="muted">Falta pagar {money(s.price_cents)} por {METHOD[s.method]}. Assim que o pagamento cair, esta tela muda sozinha.</p>{payLink}</>}
      {view === 'ativa' && <p className="muted">Ativa: {money(s.price_cents)} por mês, por {METHOD[s.method]}. Renova em {day(s.current_period_end)}.{s.method === 'PIX' && auto && ' O Pix Automático está ligado: o banco paga sozinho.'}</p>}
      {view === 'ativa' && due && <><p>O próximo Pix vence em {day(due.due_date)}.</p>{payLink}</>}
      {view === 'atrasada' && <><p className="err">O pagamento deste mês não caiu. Pague até {day(addDays(s.current_period_end, b.grace_days))} para continuar enviando HQs.</p>{payLink}</>}
      {view === 'bloqueada' && <><p className="err">Assinatura em atraso. Você continua lendo o que já está na estante, mas não pode enviar HQs novas até pagar.</p>{payLink}</>}
      {view === 'cancelada' && <><p className="muted">Cancelada. Você continua como assinante até {day(s.current_period_end)}, sem novas cobranças.</p>{subscribeBtn}</>}
      {view === 'encerrada' && <><p className="muted">Sua assinatura terminou. Você continua lendo o que já está na estante; para enviar HQs novas, assine de novo.</p>{subscribeBtn}</>}
      {view === 'reembolso' && <><p className="muted">Seu pedido de reembolso está registrado e em andamento.</p><button className="btn block" disabled={busy} onClick={refund}>Tentar de novo</button></>}
      {view === 'reembolsada' && <><p className="muted">Assinatura cancelada e pagamento devolvido.</p>{subscribeBtn}</>}

      {b.payments.length > 0 && (
        <ul className="billing-list">
          {b.payments.map((p, i) => (
            <li key={i}><span>{day(p.paid_on || p.due_date)}</span><span className="muted">{PAY_STATUS[p.status] || 'Em análise'}</span><strong>{money(p.amount_cents)}</strong></li>
          ))}
        </ul>
      )}

      {canRefund(b) && view !== 'reembolso' && (
        <button className="btn block" disabled={busy} onClick={refund}>Cancelar e receber o dinheiro de volta (até {day(s.refund_until)})</button>
      )}
      {['aguardando', 'ativa', 'atrasada', 'bloqueada'].includes(view) && (
        <button className="btn ghost block" disabled={busy} onClick={cancel}>{busy ? 'Aguarde…' : view === 'aguardando' ? 'Desistir' : 'Cancelar assinatura'}</button>
      )}
      {msg && <p className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</p>}
      {form && <SubscribeSheet billing={b} onStarted={load} onClose={() => { setForm(false); load(); }} />}
      {paying && (
        <Sheet onClose={() => { setPaying(false); load(); }} label="Pagar com Pix">
          {(close) => <><SheetHead title="Pagar com Pix" onClose={close} /><PixPay payUrl={s?.pay_url} paid={!due} onPaid={load} onClose={close} /></>}
        </Sheet>
      )}
    </section>
  );
}

const addDays = (iso, n) => new Date(new Date(iso).getTime() + n * 86400e3).toISOString();

function SheetHead({ title, onClose, disabled }) {
  return (
    <div className="sheet-head">
      <h2>{title}</h2>
      <button className="icon-btn" type="button" onClick={onClose} disabled={disabled} aria-label="Fechar"><IconClose /></button>
    </div>
  );
}

function SubscribeSheet({ billing, onStarted, onClose }) {
  const [price, setPrice] = useState(billing.price_cents);
  const [metodo, setMetodo] = useState('PIX');
  const [nome, setNome] = useState('');
  const [cpf, setCpf] = useState('');
  const [aceite, setAceite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [url, setUrl] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      setUrl((await billingAction('assinar', { metodo, nome, cpf, aceite, preco_centavos: price })).url);
      onStarted(); // a seção passa a conferir o pagamento, e "billing" muda quando ele cair
    } catch (ex) {
      setErr(ex.message);
      if (ex.code === 'preco_mudou') { setAceite(false); getBilling().then((n) => setPrice(n.price_cents)).catch(() => {}); }
    } finally { setBusy(false); }
  }

  return (
    <Sheet onClose={onClose} label="Assinar o HQverso" locked={busy}>
        <SheetHead title="Assinar o HQverso" onClose={onClose} disabled={busy} />
        {url && metodo === 'PIX' ? (
          <PixPay payUrl={url} paid={billing.subscription?.status === 'active'} onPaid={onStarted} onClose={onClose} />
        ) : url ? (
          <>
            <p>Tudo pronto. Falta digitar o cartão na página do Asaas, que processa os pagamentos do HQverso.</p>
            {/* link de verdade: o iPhone bloqueia janelas abertas depois de uma espera */}
            <a className="btn primary block" href={url} target="_blank" rel="noreferrer" onClick={onClose}>Ir para o pagamento</a>
          </>
        ) : (
          <form onSubmit={submit} className="billing-form">
            <div className="billing-price"><strong>{money(price)}</strong> por mês</div>
            <div className="seg" role="group" aria-label="Forma de pagamento">
              <button type="button" aria-pressed={metodo === 'PIX'} className={metodo === 'PIX' ? 'on' : ''} onClick={() => setMetodo('PIX')}>Pix</button>
              <button type="button" aria-pressed={metodo === 'CREDIT_CARD'} className={metodo === 'CREDIT_CARD' ? 'on' : ''} onClick={() => setMetodo('CREDIT_CARD')}>Cartão</button>
            </div>
            <label>Nome completo<input className="field" autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} required /></label>
            <label>CPF<input className="field" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={cpf} onChange={(e) => setCpf(maskCpf(e.target.value))} required /></label>
            <p className="muted small">Nome, CPF e e-mail vão para o Asaas fazer a cobrança. O HQverso não guarda seu CPF nem vê os dados do cartão.</p>
            <ResumoContratacao preco={money(price)} tolerancia={billing.grace_days} arrependimento={billing.refund_days} />
            <label className="billing-check"><input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} required /> Li e aceito as condições acima e os Termos de Uso.</label>
            {err && <p className="err" role="alert">{err}</p>}
            <button className="btn primary block" disabled={busy || !aceite}>{busy ? 'Preparando…' : metodo === 'PIX' ? 'Gerar o Pix' : 'Continuar para o pagamento'}</button>
          </form>
        )}
    </Sheet>
  );
}
