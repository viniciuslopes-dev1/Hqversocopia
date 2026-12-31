import { useEffect, useMemo, useState } from 'react';
import { go } from '../App.jsx';
import { arcOf } from '../lib/groups.js';
import { PUBLISHERS, publisherOf, publisherOfAll } from '../lib/topics.js';
import Hero from './Hero.jsx';
import ComicCard from './ComicCard.jsx';
import { Poster, Shelf, Topic } from './Shelf.jsx';

const enc = encodeURIComponent;
const FRESH = 14 * 86400e3; // "Nova" por duas semanas
const byLast = (a, b) => b.last_read_at.localeCompare(a.last_read_at);
const byAdded = (a, b) => b.created_at.localeCompare(a.created_at);

export default function Home({ all: everything, collections: allCollections, topics: allTopics, covers, cardProps, onMenu, onHold }) {
  // Só DC ou só Marvel: vale para a página inteira, até fechar o app
  const [chosen, setChosen] = useState(() => sessionStorage.getItem('lib.publisher'));
  useEffect(() => { chosen ? sessionStorage.setItem('lib.publisher', chosen) : sessionStorage.removeItem('lib.publisher'); }, [chosen]);
  const present = useMemo(() => { const has = new Set(everything.map(publisherOf)); return PUBLISHERS.filter((p) => has.has(p)); }, [everything]);
  const only = present.length > 1 && present.includes(chosen) ? chosen : null;
  const all = useMemo(() => (only ? everything.filter((c) => publisherOf(c) === only) : everything), [everything, only]);
  const labeled = useMemo(() => allCollections.map((c) => ({ ...c, publisher: publisherOfAll(c.items) })), [allCollections]);
  const collections = only ? labeled.filter((c) => c.publisher === only) : labeled;
  const topics = only ? allTopics.filter((t) => t.publisher === only) : allTopics;

  const reading = all.filter((c) => c.last_read_at && !c.finished).sort(byLast).slice(0, 13);
  const loose = all.filter((c) => !c.collection).sort(byAdded);

  // a coleção lida por último vem primeiro
  const last = all.filter((c) => c.last_read_at && c.collection).sort(byLast)[0]?.collection;
  const ordered = [...collections].sort((a, b) => (b.name === last) - (a.name === last));
  const nextOf = (items) => items.find((c) => !c.finished);

  const slides = [
    ...(reading[0] ? [{ kind: 'resume', comic: reading[0] }] : []),
    ...ordered.map((c) => ({ kind: 'next', name: c.name, comic: nextOf(c.items), read: c.items.some((x) => x.finished) }))
      .filter((s) => s.comic && s.comic.id !== reading[0]?.id).slice(0, 3),
  ];

  // próximas na ordem de leitura, com a posição de cada uma na fase
  const main = ordered[0];
  const next = main && nextOf(main.items);
  const phase = next ? main.items.filter((c) => arcOf(c) === arcOf(next)) : [];
  const upcoming = phase.map((c, i) => ({ c, n: i + 1 })).filter(({ c }) => !c.finished && c.id !== reading[0]?.id).slice(0, 10);

  const recent = [...all].sort(byAdded).slice(0, 15);
  const now = Date.now();
  const shelves = [...PUBLISHERS, null]
    .map((p) => ({ name: p ? `Coleções ${p}` : present.length ? 'Outras coleções' : 'Coleções', items: ordered.filter((c) => c.publisher === p) }))
    .filter((s) => s.items.length);

  return (
    <>
      {present.length > 1 && (
        <div className="publishers" role="group" aria-label="Editora">
          {[null, ...present].map((p) => <button key={p || 'tudo'} className={only === p ? 'on' : ''} aria-pressed={only === p} onClick={() => setChosen(p)}>{p || 'Tudo'}</button>)}
        </div>
      )}

      {slides.length > 0 && <Hero slides={slides} covers={covers} onMenu={onMenu} key={only || 'tudo'} />}

      {topics.length > 0 && (
        <Shelf title="Personagens e equipes" className="topics" key={'topicos ' + only}>
          {topics.map((t) => <Topic key={t.name} name={t.name} count={t.items.length} cover={covers[(nextOf(t.sets[0].items) || t.items[0]).id]} onOpen={() => go('/p/' + enc(t.name))} />)}
        </Shelf>
      )}

      {reading.length > 1 && (
        <Shelf title="Também em andamento">
          {reading.slice(1).map((c) => <ComicCard key={c.id} {...cardProps(c)} caption />)}
        </Shelf>
      )}

      {upcoming.length > 1 && (
        <Shelf title={`A seguir em ${arcOf(next)}`} action="Ver fase" onAction={() => go('/c/' + enc(main.name) + '/' + enc(arcOf(next)))} className="numbered">
          {upcoming.map(({ c, n }) => (
            <div key={c.id} className="numbered-item"><span className="numeral" aria-hidden="true">{n}</span><ComicCard {...cardProps(c)} caption /></div>
          ))}
        </Shelf>
      )}

      {shelves.map((s) => (
        <Shelf key={s.name + only} title={s.name} className="posters">
          {s.items.map((col) => (
            <Poster key={col.name} name={col.name} items={col.items} cover={covers[(nextOf(col.items) || col.items[0]).id]}
              onOpen={() => go('/c/' + enc(col.name))}
              onHold={() => onHold({ name: col.name, label: 'a coleção inteira', items: col.items, open: '/c/' + enc(col.name) })} />
          ))}
        </Shelf>
      ))}

      {all.length > 6 && (
        <Shelf title="Adicionadas recentemente">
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
    </>
  );
}
