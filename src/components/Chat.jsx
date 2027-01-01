import { useEffect, useRef, useState } from 'react';
import { go } from '../App.jsx';
import { ask, catalogOf, MAX_QUESTION, readReply } from '../lib/chat.js';
import { storyPath } from '../lib/stories.js';
import { sb } from '../lib/supabase.js';
import Cover from './Cover.jsx';
import Sheet from './Sheet.jsx';
import { IconBubble, IconClose, IconUp } from './icons.jsx';

const IDEAS = ['O que eu leio hoje?', 'Uma saga curta para o fim de semana', 'Por onde começo com o Batman?'];
let saved = []; // a conversa continua ao voltar de uma HQ e some ao fechar o app

// Botão flutuante do início e a janelinha em que a IA sugere o que ler
export default function Chat({ stories, covers, online }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="chat-fab" onClick={() => setOpen(true)} aria-label="Perguntar o que ler" aria-haspopup="dialog"><IconBubble size={26} /></button>
      {open && <Sheet className="chat-sheet" label="O que ler?" onClose={() => setOpen(false)}>{(close) => <Talk stories={stories} covers={covers} online={online} close={close} />}</Sheet>}
    </>
  );
}

function Talk({ stories, covers, online, close }) {
  const [list, setList] = useState(saved); // { role, text, picks: [nome] }
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const alive = useRef(true), last = useRef(null), box = useRef(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { last.current?.scrollIntoView({ block: 'start' }); }, [list, busy, error]);

  // teclado aberto: a janelinha sobe junto
  useEffect(() => {
    const view = window.visualViewport, back = box.current.closest('.sheet-backdrop');
    if (!view) return;
    const fit = () => {
      back.style.setProperty('--kb', Math.max(0, innerHeight - view.height - view.offsetTop) + 'px');
      back.style.setProperty('--room', view.height + 'px');
    };
    fit();
    view.addEventListener('resize', fit); view.addEventListener('scroll', fit);
    return () => { view.removeEventListener('resize', fit); view.removeEventListener('scroll', fit); };
  }, []);

  const send = async (question) => {
    question = question.trim();
    if (!question || busy) return;
    const before = list, asked = [...before, { role: 'user', text: question }];
    setList(asked); setDraft(''); setError(null); setBusy(true);
    try {
      const raw = await ask(sb(), { question, history: before.map(({ role, text }) => ({ role, text })), catalog: catalogOf(stories) });
      const { text, picks } = readReply(raw, stories);
      saved = [...asked, { role: 'assistant', text, picks: picks.map((s) => s.name) }];
      if (alive.current) setList(saved);
    } catch (e) {
      if (alive.current) { setList(before); setDraft(question); setError(e.message); } // a pergunta volta para o campo
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const mark = list.findLastIndex((m) => m.role === 'user');
  return (
    <div className="chat" ref={box}>
      <div className="sheet-head chat-head">
        <h2>O que ler?</h2>
        <button className="icon-btn" onClick={close} aria-label="Fechar"><IconClose /></button>
      </div>
      <div className="chat-list" role="log" aria-live="polite">
        <p className="chat-msg">Me conta o que você quer ler, e eu procuro na sua estante.</p>
        <p className="chat-note">As perguntas e a lista da estante, com o que você já leu, vão para a IA do Google, que pode usá-las para melhorar os produtos dela. Não escreva dados pessoais.</p>
        {list.map((m, i) => (
          <div key={i} className="chat-turn" ref={i === mark ? last : null}>
            <p className={'chat-msg' + (m.role === 'user' ? ' mine' : '')}>{m.text}</p>
            {m.picks?.map((name) => stories.find((s) => s.name === name)).filter(Boolean).map((s) => <Pick key={s.name} story={s} covers={covers} />)}
          </div>
        ))}
        {busy && <p className="chat-msg chat-wait" aria-label="Procurando na estante"><i /><i /><i /></p>}
      </div>
      {!list.length && !busy && (
        <div className="chat-ideas">{IDEAS.map((q) => <button key={q} onClick={() => send(q)} disabled={!online}>{q}</button>)}</div>
      )}
      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
        {(error || !online) && <p className="err small" role="alert">{error || 'O chat precisa de internet.'}</p>}
        <div>
          <input className="field" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={MAX_QUESTION} placeholder="Ex.: algo sombrio da DC" aria-label="Sua pergunta" enterKeyHint="send" autoComplete="off" />
          <button className="icon-btn solid" disabled={busy || !online || !draft.trim()} aria-label="Enviar"><IconUp /></button>
        </div>
      </form>
    </div>
  );
}

function Pick({ story, covers }) {
  const next = story.items.find((c) => !c.finished) || story.items[0], n = story.items.length;
  return (
    <button className="chat-pick" onClick={() => go(storyPath(story))}>
      <span className="cover"><Cover src={covers[next.id]} /></span>
      <span className="card-text">
        <span className="card-title">{story.name}</span>
        <span className="card-sub">{story.saga ? 'Saga' : 'Série'}, {n} {n === 1 ? 'HQ' : 'HQs'}</span>
      </span>
    </button>
  );
}
