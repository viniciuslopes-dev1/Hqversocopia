import { useEffect, useState } from 'react';
import { billingAction, billingNotice, getBilling } from '../lib/billing.js';
import { IS_COPY } from '../lib/appId.js';
import { go } from '../App.jsx';

// Avisa na estante quando há algo para pagar. Não existe na cópia pessoal.
export default function BillingBanner() {
  return IS_COPY ? null : <Banner />;
}

function Banner() {
  const [notice, setNotice] = useState(null);
  useEffect(() => {
    let on = true;
    const look = async () => {
      if (document.visibilityState !== 'visible') return;
      const b = await getBilling();
      let n = billingNotice(b);
      // antes de pedir o Pix do mês, confere se o banco já vai pagar sozinho. Sem certeza, não incomoda.
      if (n && b.subscription.status === 'active') {
        const { pix_automatico: auto } = await billingAction('atualizar');
        n = auto === false ? billingNotice(await getBilling()) : null;
      }
      if (on) setNotice(n);
    };
    const run = () => look().catch(() => {});
    run();
    document.addEventListener('visibilitychange', run);
    return () => { on = false; document.removeEventListener('visibilitychange', run); };
  }, []);
  if (!notice) return null;
  return (
    <div className={'banner billing-banner ' + (notice.urgent ? 'err' : 'info')} role="status">
      <span>{notice.text}</span>
      <button className="btn small" onClick={() => go('/conta')}>{notice.action}</button>
    </div>
  );
}
