import { useState } from 'react';
import { go } from '../App.jsx';
import { OFFLINE_DAYS } from '../lib/access.js';

// Tempo demais sem falar com o servidor: a leitura espera a conta ser conferida. Nada é apagado.
export default function CheckAccess({ onRetry }) {
  const [busy, setBusy] = useState(false);
  const retry = async () => { setBusy(true); try { await onRetry(); } catch { /* segue fechado */ } setBusy(false); };
  return (
    <main className="library settings-page">
      <div className="settings-body">
        <section className="card-box">
          <h1 className="topbar-title">Conecte-se à internet</h1>
          <p className="muted">Faz mais de {OFFLINE_DAYS} dias que este aparelho não se conecta. Para voltar a ler, conecte-se: as HQs baixadas continuam aqui e abrem de novo assim que a conta for conferida.</p>
          <button className="btn primary block" disabled={busy} onClick={retry}>{busy ? 'Conferindo…' : 'Tentar de novo'}</button>
          <button className="btn block" onClick={() => go('/settings')}>Configurações</button>
        </section>
      </div>
    </main>
  );
}
