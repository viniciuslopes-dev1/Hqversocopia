import { useMemo } from 'react';
import { go } from '../App.jsx';
import { resumeOf } from '../lib/resume.js';
import { newsOf, storyPath } from '../lib/stories.js';
import { suggestionsOf } from '../lib/suggestions.js';
import { publisherOf } from '../lib/topics.js';
import Hero from './Hero.jsx';
import ComicCard from './ComicCard.jsx';
import { FolderPoster, NewsPoster, StoryPoster, SuggestionPoster } from './Stories.jsx';
import { Shelf, Poster } from './Shelf.jsx';

const byLast = (a, b) => b.last_read_at.localeCompare(a.last_read_at);
const started = (s) => s.items.some((c) => c.finished);

// Início: o que estou lendo, o que chegou, e as três portas do acervo (sagas, personagens e coleções)
export default function Home({ all: everything, only, filter, stories, topics, collections, covers, cardProps, onMenu, onHold }) {
  const all = useMemo(() => (only ? everything.filter((c) => publisherOf(c) === only) : everything), [everything, only]);

  // a saga em leitura abre os destaques; as que só foram abertas ficam em "Também em andamento"
  const resume = useMemo(() => resumeOf(all)?.comic, [all]);
  const reading = all.filter((c) => c.last_read_at && !c.finished && c.id !== resume?.id).sort(byLast).slice(0, 12);
  const nextOf = (items) => items.find((c) => c.id === resume?.id) || items.find((c) => !c.finished);
  const ultimate = collections.find(g => g.name === 'Universo Ultimate');
  const arcs = new Map();
  for (const c of ultimate?.items || []) {
    if (!arcs.has(c.arc)) arcs.set(c.arc, []);
    arcs.get(c.arc).push(c);
  }
  const ultimatePath = '/c/' + encodeURIComponent('Universo Ultimate');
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

  const today = new Date().toDateString(); // virou o dia com o app aberto: sorteia de novo
  const tips = useMemo(() => suggestionsOf(stories), [stories, today]);

  const wall = (title, groups, path, label, page) => groups.length > 0 && (
    <Shelf key={title + only} id={title + only} title={title} className="posters" action={groups.length > 2 ? (path === '/p/' ? 'Ver todos' : 'Ver todas') : null} onAction={() => go(page)}>
      {groups.map((g) => <FolderPoster key={g.name} group={g} cover={cover(g.sets ? g.sets[0].items : g.items)} path={path} label={label} onHold={onHold} />)}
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

      {ultimate && (
        <Shelf title="Universo Ultimate" id="ultimate" className="posters" action="Ver mais" onAction={() => go(ultimatePath)}>
          {[...arcs].sort(([a],[b]) => Number(b?.startsWith('6160 · ')) - Number(a?.startsWith('6160 · '))).map(([arc, items]) => {
            const name = arc?.replace(/^6160 · /, '') || 'Universo Ultimate';
            const open = arc ? ultimatePath + '/' + encodeURIComponent(arc) : ultimatePath;
            return <Poster key={name + arc} name={name} items={items} cover={cover(items)}
              onOpen={() => go(open)} onHold={() => onHold({ name, items, open, label: 'a série inteira' })} />;
          })}
        </Shelf>
      )}

      {sagas.length > 0 && (
        <Shelf key={'sagas ' + only} id={'sagas ' + only} title="Sagas" className="posters" action="Ver todas" onAction={() => go('/sagas')}>
          {sagas.map((s) => <StoryPoster key={s.name} story={s} cover={cover(s.items)} onHold={onHold} />)}
        </Shelf>
      )}

      {wall('Personagens e equipes', topics, '/p/', 'a lista inteira', '/personagens')}

      {reading.length > 0 && (
        <Shelf title="Também em andamento">
          {reading.map((c) => <ComicCard key={c.id} {...cardProps(c)} caption />)}
        </Shelf>
      )}

      {tips.length > 0 && (
        <Shelf key={'sugestões ' + only} id={'sugestões ' + only} title="Sugestões de hoje" className="posters">
          {tips.map((t) => <SuggestionPoster key={t.story.name} tip={t} cover={covers[t.comic.id]} onMenu={onMenu} onHold={onHold} />)}
        </Shelf>
      )}

      {wall('Coleções', collections, '/c/', 'a coleção inteira', '/colecoes')}
    </>
  );
}
