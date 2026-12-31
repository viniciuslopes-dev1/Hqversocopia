import { useEffect, useMemo, useState } from 'react';
import { go } from '../App.jsx';
import { arcOf } from '../lib/groups.js';
import { resumeOf } from '../lib/resume.js';
import { PUBLISHERS, publisherOf, publisherOfAll } from '../lib/topics.js';
import Hero from './Hero.jsx';
import ComicCard from './ComicCard.jsx';
import { Poster, Shelf } from './Shelf.jsx';

const enc = encodeURIComponent;
const FRESH = 14 * 86400e3; // "Nova" por duas semanas
const byLast = (a, b) => b.last_read_at.localeCompare(a.last_read_at);
const byAdded = (a, b) => b.created_at.localeCompare(a.created_at);

// Lembrado até fechar o app
function useKept(key) {
  const [value, set] = useState(() => sessionStorage.getItem(key));
  useEffect(() => { value ? sessionStorage.setItem(key, value) : sessionStorage.removeItem(key); }, [key, value]);
  return [value, set];
}

export default function Home({ all: everything, collections: allCollections, topics: allTopics, covers, cardProps, onMenu, onHold }) {
  // Só DC ou só Marvel: vale para a página inteira
  const [chosen, setChosen] = useKept('lib.publisher');
  const [open, setOpen] = useKept('lib.open'); // fileira aberta em "Ver todas"
  const present = useMemo(() => { const has = new Set(everything.map(publisherOf)); return PUBLISHERS.filter((p) => has.has(p)); }, [everything]);
  const only = present.length > 1 && present.includes(chosen) ? chosen : null;
  const labeled = useMemo(() => allCollections.map((c) => ({ ...c, publisher: publisherOfAll(c.items) })), [allCollections]);
  const all = useMemo(() => (only ? everything.filter((c) => publisherOf(c) === only) : everything), [everything, only]);
  const collections = only ? labeled.filter((c) => c.publisher === only) : labeled;
  const topics = only ? allTopics.filter((t) => t.publisher === only) : allTopics;

  // a saga em leitura abre os destaques; as que só foram abertas ficam na fileira de baixo
  const resume = useMemo(() => resumeOf(all)?.comic, [all]);
  const reading = all.filter((c) => c.last_read_at && !c.finished && c.id !== resume?.id).sort(byLast).slice(0, 12);
  const loose = all.filter((c) => !c.collection).sort(byAdded);

  // a coleção em leitura vem primeiro
  const last = resume?.collection;
  const ordered = [...collections].sort((a, b) => (b.name === last) - (a.name === last));
  const nextOf = (items) => items.find((c) => c.id === resume?.id) || items.find((c) => !c.finished);

  const slides = [
    ...(resume?.last_read_at ? [{ kind: 'resume', comic: resume }] : []),
    ...ordered.map((c) => ({ kind: 'next', name: c.name, comic: nextOf(c.items), read: c.items.some((x) => x.finished) }))
      .filter((s) => s.comic && s.comic.id !== (resume?.last_read_at && resume.id)).slice(0, 3),
  ];

  // próximas na ordem de leitura, com a posição de cada uma na fase
  const main = ordered[0];
  const next = main && nextOf(main.items);
  const phase = next ? main.items.filter((c) => arcOf(c) === arcOf(next)) : [];
  const upcoming = phase.map((c, i) => ({ c, n: i + 1 })).filter(({ c }) => !c.finished && c.id !== resume?.id).slice(0, 10);

  const recent = [...all].sort(byAdded).slice(0, 15);
  const now = Date.now();
  const cover = (items) => covers[(nextOf(items) || items[0]).id];
  const posters = [
    { title: 'Personagens e equipes', label: 'a lista inteira', path: '/p/', all: 'Ver todos', groups: topics.map((t) => ({ name: t.name, items: t.items, face: t.sets[0].items })) },
    ...[...PUBLISHERS, null].map((p) => ({ title: p ? `Coleções ${p}` : present.length ? 'Outras coleções' : 'Coleções', label: 'a coleção inteira', path: '/c/', all: 'Ver todas', groups: ordered.filter((c) => c.publisher === p) })),
  ].filter((s) => s.groups.length);

  const poster = (s) => {
    const wide = open === s.title;
    return (
      <Shelf key={s.title + only + wide} id={wide ? null : s.title + only} title={s.title} className={'posters' + (wide ? ' open' : '')}
        action={s.groups.length > 4 ? (wide ? 'Ver menos' : s.all) : null} onAction={() => setOpen(wide ? null : s.title)}>
        {s.groups.map((g) => (
          <Poster key={g.name} name={g.name} items={g.items} cover={cover(g.face || g.items)}
            onOpen={() => go(s.path + enc(g.name))}
            onHold={() => onHold({ name: g.name, label: s.label, items: g.items, open: s.path + enc(g.name) })} />
        ))}
      </Shelf>
    );
  };

  return (
    <>
      {present.length > 1 && (
        <div className="filters publishers" role="group" aria-label="Editora">
          {[null, ...present].map((p) => <button key={p || 'tudo'} className={only === p ? 'on' : ''} aria-pressed={only === p} onClick={() => setChosen(p)}>{p || 'Tudo'}</button>)}
        </div>
      )}

      {slides.length > 0 && <Hero key={'destaques ' + only} slides={slides} covers={covers} onMenu={onMenu} />}

      {posters.filter((s) => s.path === '/p/').map(poster)}

      {reading.length > 0 && (
        <Shelf title="Também em andamento">
          {reading.map((c) => <ComicCard key={c.id} {...cardProps(c)} caption />)}
        </Shelf>
      )}

      {upcoming.length > 1 && (
        <Shelf title={`A seguir em ${arcOf(next)}`} action="Ver fase" onAction={() => go('/c/' + enc(main.name) + '/' + enc(arcOf(next)))} className="numbered">
          {upcoming.map(({ c, n }) => (
            <div key={c.id} className="numbered-item"><span className="numeral" aria-hidden="true">{n}</span><ComicCard {...cardProps(c)} caption /></div>
          ))}
        </Shelf>
      )}

      {posters.filter((s) => s.path === '/c/').map(poster)}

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
