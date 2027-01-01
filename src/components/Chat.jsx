import { useEffect, useRef, useState } from 'react';
import { go } from '../App.jsx';
import { ask, MAX_QUESTION } from '../lib/chat.js';
import { storyPath } from '../lib/stories.js';
import { sb } from '../lib/supabase.js';
import Sheet from './Sheet.jsx';
import { Poster } from './Shelf.jsx';
import { IconBubble, IconClose, IconUp } from './icons.jsx';

const IDEAS = ['O que eu leio hoje?', 'Uma saga curta para o fim de semana', 'Por onde começo com o Batman?'];
const saved = new Map(); // a conversa continua por conta ao voltar de uma HQ e some ao fechar o app

// Botão flutuante do início e a janelinha em que a IA sugere o que ler
export default function Chat({ userId, stories, covers, online }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="chat-fab" onClick={() => setOpen(true)} aria-label="Perguntar o que ler" aria-haspopup="dialog"><IconBubble size={26} /></button>
      {open && <Sheet className="chat-sheet" label="O que ler?" onClose={() => setOpen(false)}>{(close) => <Talk userId={userId} stories={stories} covers={covers} online={online} close={close} />}</Sheet>}
    </>
  );
}

function Talk({ userId, stories, covers, online, close }) {
  const [list, setList] = useState(() => saved.get(userId) || []); // { role, text, picks: [nome] }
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
      const turns = before.flatMap((m, i) => (m.role === 'user' ? [{ question: m.text, picks: before[i + 1]?.picks }] : []));
      const { text, picks } = await ask(sb(), { question, before: turns });
      const next = [...asked, { role: 'assistant', text, picks }];
      saved.set(userId, next);
      if (alive.current) setList(next);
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
        {list.map((m, i) => (
          <div key={i} className="chat-turn" ref={i === mark ? last : null}>
            <p className={'chat-msg' + (m.role === 'user' ? ' mine' : '')}>{m.text}</p>
            {m.picks?.length > 0 && (
              <div className="chat-picks">
                {m.picks.map((name) => stories.find((s) => s.name === name)).filter(Boolean).map((s) => <Pick key={s.name} story={s} covers={covers} />)}
              </div>
            )}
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

// Capa grande, igual às do início. Tocar abre a página da saga ou série
function Pick({ story, covers }) {
  const open = () => go(storyPath(story)), next = story.items.find((c) => !c.finished && covers[c.id]) || story.items.find((c) => covers[c.id]);
  return <Poster name={story.name} items={story.items} cover={covers[next?.id]} onOpen={open} onHold={open} />;
}
