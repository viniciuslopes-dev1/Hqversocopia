import { useCallback, useEffect, useRef, useState } from 'react';
import { billingAction, day, money } from '../lib/billing.js';
import { IconCheck } from './icons.jsx';

// QR Code e copia e cola da cobrança em aberto. Quem usa confere o pagamento e avisa por "paid".
export default function PixPay({ payUrl, paid, onPaid, onClose }) {
  const [pix, setPix] = useState(null);
  const [err, setErr] = useState(null);
  const [copied, setCopied] = useState(false);
  const code = useRef(null);
  const latest = useRef(onPaid);
  latest.current = onPaid;

  const ask = useCallback(() => {
    setErr(null);
    billingAction('pix').then((r) => { if (r.pago) latest.current(); else setPix(r); }).catch((e) => setErr(e.message));
  }, []);
  useEffect(() => { ask(); }, [ask]);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(pix.codigo); setCopied(true); } catch { code.current?.select(); }
  };

  if (paid) return (
    <div className="pix-done" role="status">
      <span><IconCheck size={30} /></span>
      <h3>Pagamento recebido</h3>
      <p className="muted">Sua assinatura está em dia.</p>
      <button className="btn primary block" onClick={onClose}>Fechar</button>
    </div>
  );
  if (err) return (
    <>
      <p className="err" role="alert">{err}</p>
      <button className="btn block" onClick={ask}>Tentar de novo</button>
      {payUrl && <a className="btn ghost block" href={payUrl} target="_blank" rel="noreferrer">Abrir a página de pagamento</a>}
    </>
  );
  if (!pix) return <div className="pix-wait"><span className="spinner" />Gerando o Pix…</div>;
  return (
    <div className="pix">
      <p><strong>{money(pix.valor_centavos)}</strong><span className="muted"> · vence em {day(pix.vence)}</span></p>
      {pix.imagem && <img className="pix-qr" src={'data:image/png;base64,' + pix.imagem} alt="QR Code do Pix" />}
      <button className="btn primary block" onClick={copy}>{copied ? 'Código copiado' : 'Copiar código Pix'}</button>
      <input ref={code} className="field" readOnly value={pix.codigo} aria-label="Pix copia e cola" onFocus={(e) => e.target.select()} />
      <p className="muted small">No app do banco, escolha Pix copia e cola. Se ele oferecer o Pix Automático, autorize para não precisar pagar à mão todo mês.</p>
      <p className="pix-wait" role="status"><span className="spinner" />Esperando o pagamento. Esta tela muda sozinha.</p>
    </div>
  );
}
