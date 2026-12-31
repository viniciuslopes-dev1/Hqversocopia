import { useMemo } from 'react';
import { go } from '../App.jsx';
import { newsOf, storyPath } from '../lib/stories.js';
import { PUBLISHERS, publisherOfAll } from '../lib/topics.js';
import { Poster, Shelf } from './Shelf.jsx';

const nextOf = (items) => items.find((c) => !c.finished) || items[0];

// Saga ou série
export function StoryPoster({ story, cover, note, onHold }) {
  const open = storyPath(story);
  return <Poster name={story.name} items={story.items} cover={cover} note={note} onOpen={() => go(open)}
    onHold={() => onHold({ name: story.name, label: story.saga ? 'a saga inteira' : 'a série inteira', items: story.items, open })} />;
}

// O que chegou de uma saga ou série num dia. Sem "day", o dia já está no título da página
export function NewsPoster({ group, day, covers, onHold }) {
  const { story, set, items } = group;
  const open = storyPath(story, set), n = items.length;
  return <Poster name={story.name} items={items} cover={covers[items[0].id]} fresh={items.some((c) => !c.last_read_at && !c.finished)}
    note={`${n} ${n === 1 ? 'HQ' : 'HQs'}${day ? ', ' + (/\d/.test(day) ? day : day.toLowerCase()) : ''}`} onOpen={() => go(open)}
    onHold={() => onHold({ name: story.name, label: `${n} ${n === 1 ? 'HQ' : 'HQs'}`, items, open })} />;
}

// Sugestão do dia: saga abre a saga; HQ abre os detalhes dela
export function SuggestionPoster({ tip: { story, comic }, cover, onMenu, onHold }) {
  if (story.saga) return <StoryPoster story={story} cover={cover} note={`Saga, ${story.items.length} ${story.items.length === 1 ? 'HQ' : 'HQs'}`} onHold={onHold} />;
  return <Poster name={comic.title} items={[comic]} cover={cover} note={`HQ, ${comic.page_count || '?'} páginas`} onOpen={() => onMenu(comic)} onHold={() => onMenu(comic)} />;
}

// Coleção, personagem ou equipe
export function FolderPoster({ group, cover, path, label, onHold }) {
  const open = path + encodeURIComponent(group.name);
  return <Poster name={group.name} items={group.items} cover={cover} onOpen={() => go(open)} onHold={() => onHold({ name: group.name, label, items: group.items, open })} />;
}

// "Ver todos" de Personagens e equipes e de Coleções
export function FoldersPage({ title, groups, path, label, filter, covers, onHold }) {
  const sorted = useMemo(() => groups.map((g) => ({ ...g, publisher: g.publisher || publisherOfAll(g.items) })), [groups]);
  const wall = (name, list) => list.length > 0 && (
    <Shelf key={name} title={name} className="posters open">
      {list.map((g) => <FolderPoster key={g.name} group={g} cover={covers[nextOf(g.sets ? g.sets[0].items : g.items).id]} path={path} label={label} onHold={onHold} />)}
    </Shelf>
  );
  return (
    <div className="page">
      <h1>{title}</h1>
      {filter}
      {groups.length === 0 && <p className="count">Nada por aqui.</p>}
      {PUBLISHERS.map((p) => wall(p, sorted.filter((g) => g.publisher === p)))}
      {wall('Outras editoras', sorted.filter((g) => !g.publisher))}
    </div>
  );
}

export function SagasPage({ stories, filter, covers, onHold }) {
  const sagas = stories.filter((s) => s.saga);
  const last = (s) => s.items.reduce((m, c) => (c.last_read_at > m ? c.last_read_at : m), '');
  const reading = sagas.filter((s) => last(s) && s.items.some((c) => !c.finished)).sort((a, b) => last(b).localeCompare(last(a)));
  const rest = sagas.filter((s) => !reading.includes(s));
  const wall = (title, list) => list.length > 0 && (
    <Shelf key={title} title={title} className="posters open">
      {list.map((s) => <StoryPoster key={s.name} story={s} cover={covers[nextOf(s.items).id]} onHold={onHold} />)}
    </Shelf>
  );
  return (
    <div className="page">
      <h1>Sagas</h1>
      {filter}
      {sagas.length === 0 && <p className="count">Nenhuma saga aqui.</p>}
      {wall('Já comecei', reading)}
      {PUBLISHERS.map((p) => wall(p, rest.filter((s) => s.publisher === p)))}
      {wall('Outras editoras', rest.filter((s) => !s.publisher))}
    </div>
  );
}

export function NewsPage({ stories, filter, covers, onHold }) {
  const days = useMemo(() => newsOf(stories), [stories]);
  return (
    <div className="page">
      <h1>Novidades</h1>
      {filter}
      {days.length === 0 && <p className="count">Nenhuma HQ adicionada nos últimos 30 dias.</p>}
      {days.map((d) => (
        <Shelf key={d.day} title={d.day} className="posters open">
          {d.groups.map((g) => <NewsPoster key={g.story.name} group={g} covers={covers} onHold={onHold} />)}
        </Shelf>
      ))}
    </div>
  );
}
