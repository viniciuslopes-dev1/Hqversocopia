// Pessoas com acesso à cópia pessoal
import { useCallback, useEffect, useState } from 'react';
import * as api from '../../lib/admin.js';
import { byDay } from '../../lib/history.js';
import { go } from '../../App.jsx';
import { Change, Failed, List, Log, Rows, Tags, newPassword, usePages } from './parts.jsx';

const { fmtDay, fmtTime } = api;
const FILTERS = { todos: 'Todas', bloqueados: 'Bloqueadas', admins: 'Administradores' };
const MANY = 8; // com poucas contas, buscar e filtrar só atrapalha

// "hoje", "ontem" ou "em 12/12/2026"
export function ago(date) {
  const day = byDay([{ last_read_at: date }])[0].name;
  return day === 'Hoje' || day === 'Ontem' ? day.toLowerCase() : `em ${fmtDay(date)}`;
}
const readText = (r) => (r && (r.lidas || r.lendo)
  ? [r.lidas && `${r.lidas} ${r.lidas === 1 ? 'lida' : 'lidas'}`, r.lendo && `${r.lendo} em andamento`].filter(Boolean).join(' e ') + (r.ultima ? `, leu ${ago(r.ultima)}` : '')
  : 'Ainda não leu nada');

export function People({ email, reading }) {
  const [sum, setSum] = useState(null);
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('todos');
  const loadSum = () => { api.summary().then(setSum).catch(() => {}); };
  useEffect(loadSum, []);
  useEffect(() => { const t = setTimeout(() => setSearch(text), 300); return () => clearTimeout(t); }, [text]);
  const pages = usePages(async (prev) => {
    const r = await api.clients(search, filter, prev.length);
    return { rows: r.rows, more: prev.length + r.rows.length < r.total };
  }, [search, filter]);
  return (
    <>
      <h1>Pessoas</h1>
      <p className="muted">Quem tem conta lê o seu acervo inteiro. Só administradores adicionam, editam ou apagam HQs.</p>
      {reading && <NewAccount email={email} onDone={() => { pages.reload(); loadSum(); }} />}
      {sum?.clients > MANY && (
        <>
          <input className="field" type="search" aria-label="Buscar por e-mail" placeholder="Buscar por e-mail" autoCapitalize="none" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="filters">{Object.entries(FILTERS).map(([k, v]) => <button key={k} className={filter === k ? 'on' : ''} aria-pressed={filter === k} onClick={() => setFilter(k)}>{v}</button>)}</div>
        </>
      )}
      <List pages={pages} empty="Nenhuma conta encontrada.">
        {(c) => (
          <li key={c.user_id}>
            <button onClick={() => go('/admin/cliente/' + c.user_id)}>
              <strong>{c.email}</strong>
              {reading && <span className="small">{readText(reading[c.user_id])}</span>}
              <span className="muted small">{c.last_sign_in_at ? `Último login ${ago(c.last_sign_in_at)}` : 'Nunca entrou'}</span>
              <Tags c={c} />
            </button>
          </li>
        )}
      </List>
      {sum?.pending.length > 0 && (
        <section className="block">
          <h2>Ainda sem conta</h2>
          <p className="muted">E-mails liberados que ainda não criaram a conta:</p>
          <ul className="admin-list plain">{sum.pending.map((e) => <li key={e} className="admin-text">{e}</li>)}</ul>
        </section>
      )}
    </>
  );
}

// Acesso pronto para mandar à pessoa. A senha não aparece de novo depois de sair da tela.
function Access({ title, email, password }) {
  const [copied, setCopied] = useState(false);
  const text = `Seu acesso ao HQverso\n${location.origin}${location.pathname}\nE-mail: ${email}\nSenha: ${password}\nDepois de entrar, troque a senha em Configurações, Minha conta.`;
  const send = async () => {
    if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { /* o texto está na tela para copiar */ }
  };
  return (
    <div className="access" role="status">
      <strong>{title}</strong>
      <p className="admin-text">{email}{'\n'}{password}</p>
      <p className="small">Mande agora: a senha não aparece de novo.</p>
      <button type="button" className="btn primary" onClick={send}>{copied ? 'Copiado' : 'Mandar acesso'}</button>
    </div>
  );
}

function Password({ value, onChange }) {
  return (
    <>
      <label htmlFor="senha-prov">Senha provisória</label>
      <input id="senha-prov" className="field" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" minLength={10} value={value} onChange={(e) => onChange(e.target.value)} required />
    </>
  );
}

function NewAccount({ email, onDone }) {
  const [to, setTo] = useState('');
  const [pw, setPw] = useState(newPassword);
  const [made, setMade] = useState(null);
  return (
    <section className="new-account">
      {made && <Access title="Conta criada" {...made} />}
      <Change email={email} label="Criar conta" confirmLabel="Criar conta" act={() => api.createCopyAccount(to, pw)}
        onDone={() => { setMade({ email: to.trim().toLowerCase(), password: pw }); setTo(''); setPw(newPassword()); onDone(); }}>
        <label htmlFor="nova-email">E-mail da pessoa</label>
        <input id="nova-email" className="field" type="email" autoCapitalize="none" autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} required />
        <Password value={pw} onChange={setPw} />
      </Change>
    </section>
  );
}

export function Person({ id, email, reading }) {
  const [c, setC] = useState(null);
  const [err, setErr] = useState(null);
  const [version, setVersion] = useState(0);
  const [reason, setReason] = useState('');
  const [pw, setPw] = useState(newPassword);
  const [made, setMade] = useState(null);
  const load = useCallback(() => {
    setErr(null);
    api.client(id).then((r) => { setC(r); setVersion((v) => v + 1); }).catch((e) => setErr(e.message));
  }, [id]);
  useEffect(load, [load]);
  if (err) return <Failed text={err} onRetry={load} />;
  if (!c) return <p className="muted">Carregando…</p>;
  const r = reading?.[id];
  return (
    <>
      <h1 className="admin-email">{c.email}</h1>
      <Tags c={c} />
      {c.blocked_at && <p>Bloqueada em {fmtTime(c.blocked_at)}. Motivo: {c.blocked_reason}</p>}
      <Rows items={[
        reading && ['HQs lidas', r?.lidas || 0],
        reading && ['Em andamento', r?.lendo || 0],
        reading && ['Última leitura', r?.ultima ? fmtTime(r.ultima) : 'Nenhuma'],
        ['Último login', c.last_sign_in_at ? fmtTime(c.last_sign_in_at) : 'Nunca entrou'],
        ['Conta criada', fmtDay(c.created_at)],
      ]} />

      {c.is_admin && <p className="muted">Conta de administrador não pode ser bloqueada nem receber senha nova por aqui.</p>}
      {!c.is_admin && reading && (
        <section className="block">
          <h2>Senha</h2>
          {made && <Access title="Senha trocada" email={c.email} password={made} />}
          <Change email={email} label="Dar uma senha nova" confirmLabel="Trocar senha" act={() => api.setNewPassword(id, pw)}
            text="Para quando a pessoa esquecer a dela. A senha atual para de funcionar."
            onDone={() => { setMade(pw); setPw(newPassword()); setVersion((v) => v + 1); }}>
            <Password value={pw} onChange={setPw} />
          </Change>
        </section>
      )}
      {!c.is_admin && (
        <section className="block">
          <h2>Acesso</h2>
          {c.blocked_at ? (
            <Change email={email} label="Desbloquear a conta" confirmLabel="Desbloquear" text="A pessoa volta a abrir a estante e a ler." act={() => api.setBlock(id, false)} onDone={load} />
          ) : (
            <Change email={email} danger label="Bloquear a conta" confirmLabel="Bloquear" act={() => api.setBlock(id, true, reason)} onDone={() => { setReason(''); load(); }}
              text="A pessoa deixa de abrir a estante, ler e baixar HQs. Nada é apagado. Ela ainda consegue baixar os próprios dados e apagar a conta.">
              <label htmlFor="reason">Motivo (a pessoa vai ler)</label>
              <textarea id="reason" className="field" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} required />
            </Change>
          )}
        </section>
      )}
      <section className="block">
        <h2>Registro desta conta</h2>
        <Log key={version} target={id} />
      </section>
    </>
  );
}
