import { useEffect, useMemo, useRef, useState } from 'react';
import { go } from '../App.jsx';
import { arcOf, seriesOf } from '../lib/groups.js';
import { resumeOf } from '../lib/resume.js';
import { PUBLISHERS, publisherOf, publisherOfAll } from '../lib/topics.js';
import ComicCard, { pagePct } from './ComicCard.jsx';
import Cover from './Cover.jsx';
import { CollectionRow, Shelf, Topic } from './Shelf.jsx';

const enc = encodeURIComponent;
const FRESH = 14 * 86400e3; // "Nova" por duas semanas
const FIRST = 9; // personagens à vista em "Tudo"; o resto abre no "Ver todos"
const byAdded = (a, b) => b.created_at.localeCompare(a.created_at);
const nextOf = (items) => items.find((c) => !c.finished) || items[0];

// Lembrado até fechar o app
function useKept(key) {
  const [value, set] = useState(() => sessionStorage.getItem(key));
  useEffect(() => { value ? sessionStorage.setItem(key, value) : sessionStorage.removeItem(key); }, [key, value]);
  return [value, set];
}

export default function Home({ all: everything, collections: allCollections, topics: allTopics, covers, cardProps, onMenu, onHold }) {
  const resume = useMemo(() => resumeOf(everything), [everything]);

  // Só DC ou só Marvel: vale para tudo o que vem depois dos botões
  const [chosen, setChosen] = useKept('lib.publisher');
  const [open, setOpen] = useKept('lib.topics');
  const present = useMemo(() => { const has = new Set(everything.map(publisherOf)); return PUBLISHERS.filter((p) => has.has(p)); }, [everything]);
  const only = present.length > 1 && present.includes(chosen) ? chosen : null;
  const labeled = useMemo(() => allCollections.map((c) => ({ ...c, publisher: publisherOfAll(c.items) })), [allCollections]);
  const all = useMemo(() => (only ? everything.filter((c) => publisherOf(c) === only) : everything), [everything, only]);
  const collections = only ? labeled.filter((c) => c.publisher === only) : labeled;
  const topics = only ? allTopics.filter((t) => t.publisher === only) : allTopics;
  const shown = only || open || topics.length <= FIRST + 3 ? topics : topics.slice(0, FIRST);

  // trocar de editora com a página rolada volta ao começo da lista, com os botões à vista
  const lists = useRef(null);
  const choose = (p) => {
    setChosen(p);
    const bar = document.querySelector('.topbar').offsetHeight;
    const top = lists.current.getBoundingClientRect().top;
    if (top < bar) window.scrollBy(0, top - bar);
  };

  const shelves = [...PUBLISHERS, null]
    .map((p) => ({ name: p ? `Coleções ${p}` : present.length ? 'Outras coleções' : 'Coleções', items: collections.filter((c) => c.publisher === p) }))
    .filter((s) => s.items.length);
  const recent = [...all].sort(byAdded).slice(0, 15);
  const loose = all.filter((c) => !c.collection).sort(byAdded);
  const now = Date.now();

  return (
    <>
      {resume && <Resume {...resume} covers={covers} onMenu={onMenu} />}

      <div ref={lists}>
        {present.length > 1 && (
          <div className="publishers" role="group" aria-label="Editora">
            {[null, ...present].map((p) => <button key={p || 'tudo'} className={only === p ? 'on' : ''} aria-pressed={only === p} onClick={() => choose(p)}>{p || 'Tudo'}</button>)}
          </div>
        )}

        {topics.length > 0 && (
          <section className="shelf">
            <div className="shelf-head">
              <h2>Personagens e equipes</h2>
              {(shown.length < topics.length || (open && !only)) && <button className="more" aria-expanded={!!open} onClick={() => setOpen(open ? null : '1')}>{open ? 'Ver menos' : `Ver os ${topics.length}`}</button>}
            </div>
            <div className="topics">
              {shown.map((t) => (
                <Topic key={t.name} name={t.name} count={t.items.length} cover={covers[nextOf(t.sets[0].items).id]} onOpen={() => go('/p/' + enc(t.name))}
                  onHold={() => onHold({ name: t.name, label: 'a lista inteira', items: t.items, open: '/p/' + enc(t.name) })} />
              ))}
            </div>
          </section>
        )}

        {shelves.map((s) => (
          <section key={s.name} className="shelf">
            <div className="shelf-head"><h2>{s.name}</h2></div>
            <div className="collections">
              {s.items.map((col) => (
                <CollectionRow key={col.name} name={col.name} items={col.items} cover={covers[nextOf(col.items).id]}
                  onOpen={() => go('/c/' + enc(col.name))}
                  onHold={() => onHold({ name: col.name, label: 'a coleção inteira', items: col.items, open: '/c/' + enc(col.name) })} />
              ))}
            </div>
          </section>
        ))}

        {all.length > 6 && (
          <Shelf title="Adicionadas recentemente" key={'recentes ' + only}>
            {recent.map((c) => <ComicCard key={c.id} {...cardProps(c)} caption fresh={!c.last_read_at && !c.finished && now - new Date(c.created_at) < FRESH} />)}
          </Shelf>
        )}

        {loose.length > 0 && (collections.length > 0 ? (
          <Shelf title="Outras HQs" action={loose.length > 15 ? 'Ver na busca' : null} onAction={() => go('/busca')}>
            {loose.slice(0, 15).map((c) => <ComicCard key={c.id} {...cardProps(c)} caption />)}
          </Shelf>
        ) : (
          <section className="shelf">
            <div className="shelf-head"><h2>Todas as HQs</h2></div>
            <div className="grid">{loose.map((c) => <ComicCard key={c.id} {...cardProps(c)} />)}</div>
          </section>
        ))}
      </div>
    </>
  );
}

// A saga em leitura e, embaixo, a última HQ aberta quando é outra
function Resume({ comic, read, total, last, covers, onMenu }) {
  const list = comic.collection ? '/c/' + enc(comic.collection) + '/' + enc(arcOf(comic)) : '/series/' + enc(seriesOf(comic));
  const place = comic.collection ? (arcOf(comic) === comic.collection ? comic.collection : `${comic.collection} › ${arcOf(comic)}`) : '';
  return (
    <section className="resume-area" aria-label="Continuar lendo">
      <div className="resume">
        <button className="resume-cover" onClick={() => onMenu(comic)} aria-label={`Detalhes de ${comic.title}`}><Cover src={covers[comic.id]} title={comic.title} /></button>
        <div className="resume-text">
          <button className="resume-place" onClick={() => go(list)}>
            <strong>{comic.title}</strong>
            {place && <span>{place}</span>}
          </button>
          <div className="resume-count">
            <div className="bar"><i style={{ width: (total ? (read / total) * 100 : pagePct(comic)) + '%' }} /></div>
            {total ? `${read} de ${total} lidas` : `Página ${comic.current_page + 1} de ${comic.page_count || '?'}`}
          </div>
          <button className="btn primary" onClick={() => go('/read/' + comic.id)}>{comic.current_page > 0 ? 'Continuar' : 'Ler a próxima'}</button>
        </div>
      </div>
      {last && <button className="last-open" onClick={() => onMenu(last)}><span>Última aberta: <b>{last.title}</b></span></button>}
    </section>
  );
}
