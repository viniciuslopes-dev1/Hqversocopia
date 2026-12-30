import { useEffect, useRef, useState } from 'react';
import { checkPayment, closePaywall, openPaywall, payAfterLogin, simulatePayment, startPayment, usePass } from '../lib/pass.js';
import { maskCpf, money } from '../lib/passRules.js';
import { coverUrls, localComics } from '../lib/library.js';
import { go } from '../App.jsx';
import Cover from './Cover.jsx';
import Sheet from './Sheet.jsx';
import ResumoContratacao from './legal/ResumoContratacao.jsx';
import { IconCheck, IconClose } from './icons.jsx';

const FIRST = 5_000;   // depois de abrir a estante
const AGAIN = 60_000;  // depois de fechar a janela
const CHECK = 8_000;   // confere o pagamento com a janela aberta
const SAMPLE = { nome: 'Pessoa de Teste', cpf: '249.715.637-92' }; // CPF fictício, só passa na conta dos dígitos

// Mora ao lado da estante. "nag": volta de tempos em tempos enquanto a pessoa navega.
export default function Paywall({ nag }) {
  const { locked, open } = usePass();
  const closedAt = useRef(0);
  useEffect(() => {
    if (!locked || open || !nag) return;
    let timer;
    const show = () => {
      // não atropela outra folha, quem está digitando, nem o app em segundo plano
      const busy = document.visibilityState !== 'visible' || document.querySelector('.sheet-backdrop') || document.activeElement?.matches('input, textarea, select');
      if (busy) timer = setTimeout(show, 5000); else openPaywall();
    };
    timer = setTimeout(show, closedAt.current ? AGAIN : FIRST);
    return () => clearTimeout(timer);
  }, [locked, open, nag]);
  if (!open) return null;
  return <PaywallSheet onClose={() => { closedAt.current = Date.now(); closePaywall(); }} />;
}

function PaywallSheet({ onClose }) {
  const { uid, mode, price, refundDays, pending } = usePass();
  const [method, setMethod] = useState(pending || 'PIX');
  const [form, setForm] = useState({ nome: '', cpf: '' });
  const [aceite, setAceite] = useState(false);
  const [bill, setBill] = useState(null); // cobrança em aberto
  const [paid, setPaid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const take = (r) => {
    if (r.status === 'paid') setPaid(true);
    else if (r.status !== 'pending') { setBill(null); setErr('Esta cobrança não vale mais. Gere outra.'); }
    else if (r.method) setBill(r);
  };
  const run = async (fn) => {
    setBusy(true); setErr(null);
    try { take(await fn()); } catch (e) { if (e.code === 'ja_liberada') checkPayment().then(take).catch(() => {}); else setErr(e.message); } finally { setBusy(false); }
  };

  // confere sozinho enquanto espera, e na hora em que a pessoa volta do banco ou da página do cartão
  const waiting = !!bill && !paid;
  useEffect(() => {
    if (!waiting) return;
    let on = true;
    const look = () => { if (document.visibilityState === 'visible') checkPayment().then((r) => on && take(r)).catch(() => {}); };
    const timer = setInterval(look, CHECK);
    document.addEventListener('visibilitychange', look);
    return () => { on = false; clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, [waiting]);
  const enter = (to) => { payAfterLogin(); go(to); };

  return (
    <Sheet onClose={onClose} label="Liberar o HQverso" className="paywall">
      {(close) => (
        <>
          <button className="icon-btn paywall-close" onClick={close} aria-label="Fechar"><IconClose /></button>
          {(!bill || paid) && <Fan />}
          {paid ? (
            <div className="paywall-done" role="status">
              <span className="paywall-ok"><IconCheck size={30} sw={3} /></span>
              <h2>Tudo liberado</h2>
              <p>O pagamento caiu. Já dá para ler o catálogo e enviar suas HQs.</p>
              <button className="btn primary block" onClick={close}>Ir para a estante</button>
            </div>
          ) : (
            <>
              <h2>Pague uma vez e leia no HQverso</h2>
              <p className="paywall-price"><b>{price ? money(price) : '…'}</b><span>pagamento único,<br />sem mensalidade</span></p>
              {!bill && <p>Libera a leitura do catálogo e o envio das suas próprias HQs. Você tem {refundDays} dias para desistir e receber tudo de volta.</p>}
              {mode === 'test' && <p className="paywall-test">Modo de teste: nenhum dinheiro é cobrado.</p>}
              {!uid ? (
                <>
                  <button className="btn primary block" onClick={() => enter('/criar-conta')}>Criar conta e pagar</button>
                  <button className="btn block" onClick={() => enter('/entrar')}>Já tenho conta</button>
                </>
              ) : bill ? (
                <Bill bill={bill} busy={busy} onCheck={() => run(checkPayment)} onSimulate={() => run(simulatePayment)} onBack={() => { setErr(null); setBill(null); }} />
              ) : (
                <form onSubmit={(e) => { e.preventDefault(); run(() => startPayment({ metodo: method, ...form, aceite, preco_centavos: price })); }}>
                  <div className="seg" role="group" aria-label="Forma de pagamento">
                    {[['PIX', 'Pix'], ['CREDIT_CARD', 'Cartão de crédito']].map(([k, v]) => <button key={k} type="button" className={method === k ? 'on' : ''} aria-pressed={method === k} onClick={() => setMethod(k)}>{v}</button>)}
                  </div>
                  {pending === method ? (
                    <button type="button" className="btn primary block" disabled={busy} onClick={() => run(() => startPayment({ metodo: method, continuar: true }))}>{busy ? 'Aguarde…' : 'Continuar o pagamento'}</button>
                  ) : (
                    <>
                      <label>Nome completo<input className="field" autoComplete="name" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} required /></label>
                      <label>CPF<input className="field" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={form.cpf} onChange={(e) => setForm({ ...form, cpf: maskCpf(e.target.value) })} required /></label>
                      {mode === 'test' && <button type="button" className="paywall-link" onClick={() => setForm(SAMPLE)}>Preencher com dados de teste</button>}
                      {price && <ResumoContratacao preco={money(price)} arrependimento={refundDays} />}
                      <label className="paywall-check"><input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} required /> Li o resumo e aceito os Termos de Uso</label>
                      <button className="btn primary block" disabled={busy || !price}>{busy ? 'Aguarde…' : method === 'PIX' ? 'Gerar o Pix' : 'Ir para o cartão'}</button>
                    </>
                  )}
                </form>
              )}
              <div role="alert">{err && <p className="err">{err}</p>}</div>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}

function Bill({ bill, busy, onCheck, onSimulate, onBack }) {
  const [copied, setCopied] = useState(false);
  const code = useRef(null);
  const copy = async () => {
    try { await navigator.clipboard.writeText(bill.pix.payload); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { code.current?.select(); }
  };
  const pix = bill.method === 'PIX' && bill.pix;
  return (
    <div className="bill">
      {pix ? (
        <>
          {pix.image && <img className="bill-qr" src={'data:image/png;base64,' + pix.image} alt="QR Code do Pix" />}
          <p className="center">{bill.test ? 'Este Pix é de teste e o seu banco não paga. Para concluir, toque em Simular pagamento.' : 'Aponte a câmera do banco, ou copie o código e cole em Pix copia e cola.'}</p>
          <input ref={code} className="field" readOnly value={pix.payload} aria-label="Código Pix copia e cola" onFocus={(e) => e.target.select()} />
          <button className="btn primary block" onClick={copy}>{copied ? 'Código copiado' : 'Copiar código Pix'}</button>
        </>
      ) : (
        <>
          <p>{bill.method === 'PIX' ? 'O QR Code abre na página do Asaas.' : 'Você digita o cartão na página do Asaas. O HQverso não vê nem guarda o número.'}</p>
          <a className="btn primary block" href={bill.url} target="_blank" rel="noreferrer">{bill.method === 'PIX' ? 'Abrir a página do Pix' : 'Abrir a página do cartão'}</a>
        </>
      )}
      <p className="bill-wait" role="status"><span className="spinner" />Esperando o pagamento. O app libera sozinho.</p>
      {bill.test && <button className="btn block" disabled={busy} onClick={onSimulate}>Simular pagamento (teste)</button>}
      <div className="bill-more">
        <button className="paywall-link" disabled={busy} onClick={onCheck}>Já paguei, conferir</button>
        <button className="paywall-link" disabled={busy} onClick={onBack}>Trocar forma de pagamento</button>
      </div>
    </div>
  );
}

// Três capas da estante, em leque
function Fan() {
  const [srcs, setSrcs] = useState([]);
  useEffect(() => {
    let on = true;
    (async () => {
      const all = (await localComics())?.filter((c) => c.cover_path) || [];
      const picks = [0, 1, 2].map((i) => all[Math.floor((i * all.length) / 3)]).filter((c, i, l) => c && l.indexOf(c) === i);
      const urls = await coverUrls(picks);
      if (on) setSrcs(picks.map((c) => urls[c.id]).filter(Boolean));
    })().catch(() => {});
    return () => { on = false; };
  }, []);
  return <div className="fan" aria-hidden="true">{srcs.length === 3 && srcs.map((s) => <span key={s} className="cover"><Cover src={s} /></span>)}</div>;
}
