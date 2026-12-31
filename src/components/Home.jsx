import { useEffect, useMemo, useState } from 'react';
import { go } from '../App.jsx';
import { resumeOf } from '../lib/resume.js';
import { newsOf, storyPath } from '../lib/stories.js';
import { publisherOf } from '../lib/topics.js';
import Hero from './Hero.jsx';
import ComicCard from './ComicCard.jsx';
import { NewsPoster, StoryPoster } from './Stories.jsx';
import { Poster, Shelf } from './Shelf.jsx';

const enc = encodeURIComponent;
const byLast = (a, b) => b.last_read_at.localeCompare(a.last_read_at);
const started = (s) => s.items.some((c) => c.finished);

// Início: o que estou lendo, o que chegou, e as três portas do acervo (sagas, personagens e coleções)
export default function Home({ all: everything, only, filter, stories, topics, collections, covers, cardProps, onMenu, onHold }) {
  const [open, setOpen] = useState(() => sessionStorage.getItem('lib.open')); // fileira aberta em "Ver todos"
  useEffect(() => { open ? sessionStorage.setItem('lib.open', open) : sessionStorage.removeItem('lib.open'); }, [open]);
  const all = useMemo(() => (only ? everything.filter((c) => publisherOf(c) === only) : everything), [everything, only]);

  // a saga em leitura abre os destaques; as que só foram abertas ficam em "Também em andamento"
  const resume = useMemo(() => resumeOf(all)?.comic, [all]);
  const reading = all.filter((c) => c.last_read_at && !c.finished && c.id !== resume?.id).sort(byLast).slice(0, 12);
  const nextOf = (items) => items.find((c) => c.id === resume?.id) || items.find((c) => !c.finished);
  const cover = (items) => covers[(nextOf(items) || items[0]).id];

  // sagas: a que está em leitura, as outras começadas e o resto
  const mine = (s) => (s.items.some((c) => c.id === resume?.id) ? 2 : started(s) ? 1 : 0);
  const sagas = stories.filter((s) => s.saga).sort((a, b) => mine(b) - mine(a));
  const slides = [
    ...(resume?.last_read_at ? [{ kind: 'resume', comic: resume }] : []),
    ...sagas.map((s) => ({ kind: 'next', name: s.name, comic: nextOf(s.items), read: started(s), path: storyPath(s) }))
      .filter((s) => s.comic && s.comic.id !== (resume?.last_read_at && resume.id)).slice(0, 3),
  ];
  const news = useMemo(() => newsOf(stories).flatMap((d) => d.groups.map((g) => ({ ...g, day: d.day }))).slice(0, 12), [stories]);

  const wall = (title, groups, path, label) => groups.length > 0 && (
    <Shelf key={title + only + (open === title)} id={open === title ? null : title + only} title={title} className={'posters' + (open === title ? ' open' : '')}
      action={groups.length > 4 ? (open === title ? 'Ver menos' : path === '/p/' ? 'Ver todos' : 'Ver todas') : null} onAction={() => setOpen(open === title ? null : title)}>
      {groups.map((g) => (
        <Poster key={g.name} name={g.name} items={g.items} cover={cover(g.sets ? g.sets[0].items : g.items)} onOpen={() => go(path + enc(g.name))}
          onHold={() => onHold({ name: g.name, label, items: g.items, open: path + enc(g.name) })} />
      ))}
    </Shelf>
  );

  return (
    <>
      {filter}
      {slides.length > 0 && <Hero key={'destaques ' + only} slides={slides} covers={covers} onMenu={onMenu} />}

      {news.length > 0 && (
        <Shelf key={'novidades ' + only} id={'novidades ' + only} title="Novidades" className="posters" action="Ver todas" onAction={() => go('/novidades')}>
          {news.map((g) => <NewsPoster key={g.day + g.story.name} group={g} day={g.day} covers={covers} onHold={onHold} />)}
        </Shelf>
      )}

      {sagas.length > 0 && (
        <Shelf key={'sagas ' + only} id={'sagas ' + only} title="Sagas" className="posters" action="Ver todas" onAction={() => go('/sagas')}>
          {sagas.map((s) => <StoryPoster key={s.name} story={s} cover={cover(s.items)} onHold={onHold} />)}
        </Shelf>
      )}

      {wall('Personagens e equipes', topics, '/p/', 'a lista inteira')}

      {reading.length > 0 && (
        <Shelf title="Também em andamento">
          {reading.map((c) => <ComicCard key={c.id} {...cardProps(c)} caption />)}
        </Shelf>
      )}

      {wall('Coleções', collections, '/c/', 'a coleção inteira')}
    </>
  );
}
