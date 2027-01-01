import { useEffect, useLayoutEffect, useMemo, useState, useCallback } from 'react';
import { listComics, localComics, coverUrls, canUpload } from '../lib/library.js';
import { refreshSaved, useSaved } from '../lib/downloads.js';
import { arcOf, seriesItems } from '../lib/groups.js';
import { byDay } from '../lib/history.js';
import { IS_COPY } from '../lib/appId.js';
import { useOnline } from '../lib/online.js';
import { naturalCompare } from '../lib/natural.js';
import { byReadingOrder, comicPlace } from '../lib/order.js';
import { storiesOf, storyPath } from '../lib/stories.js';
import { matches, PUBLISHERS, publisherOf, publisherOfAll, topicsOf } from '../lib/topics.js';
import { keepSpot, parentOf, rootOf, setShowsRead, showsRead, spotFor } from '../lib/scrollMemory.js';
import { go } from '../App.jsx';
import ComicCard from './ComicCard.jsx';
import UploadSheet from './UploadSheet.jsx';
import ComicSheet from './ComicSheet.jsx';
import Cover from './Cover.jsx';
import Home from './Home.jsx';
import Chat from './Chat.jsx';
import TabBar, { TABS } from './TabBar.jsx';
import { FoldersPage, NewsPage, SagasPage } from './Stories.jsx';
import { ArtHeader, Backdrop, Poster, ReadCount, Shelf, Stack } from './Shelf.jsx';
import { DownloadBar, DownloadRow, FolderSheet } from './Downloads.jsx';
import { IconPlus, IconSearch, IconGear, IconBack, IconBook } from './icons.jsx';

// Índice adicional para a estante. Os registros e os IDs originais continuam intactos.
const ULTIMATE = 'Universo Ultimate';
const MIDNIGHT = 'Universo Meia-Noite';
function universeOf(c) {
  const label = [c.series, c.title, c.collection, c.arc].filter(Boolean).join(' ');
  if (/\b(?:ultimate|ultimato)\b|^Os Supremos 3\b/i.test(label)) return ULTIMATE;
  if (/meia[- ]noite|midnight (?:sons|suns|massacre)/i.test(label)) return MIDNIGHT;
  return null;
}

function shelfGroups(all) {
  const groups = new Map();
  function add(name, item) {
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(item);
  }
  for (const c of all) {
    if (c.collection) add(c.collection, c);
    const name = universeOf(c);
    if (!name || name === c.collection) continue;
    const miles = /^Miles Morales: Ultimate Homem-Aranha$/i.test(c.series || '');
    const arc = miles ? 'Miles Morales – Ultimate Homem-Aranha (2014)' : c.series || arcOf(c);
    const order = miles ? 5 : name === MIDNIGHT ? c.arc_order : 99;
    add(name, { ...c, arc, arc_order: order, reading_order: Number(c.issue) * 10 || c.reading_order });
  }
  return [...groups].map(([name, items]) => ({ name, items: items.sort(byReadingOrder) }))
    .sort((a, b) => naturalCompare(a.name, b.name));
}

const FILTERS = [
  { id: 'all', label: 'Por série' },
  { id: 'unread', label: 'Não lidas' },
  { id: 'reading', label: 'Lendo' },
  { id: 'done', label: 'Lidas' },
  { id: 'fav', label: 'Favoritas' },
];
const EMPTY = {
  reading: 'Nenhuma HQ em andamento. Abra uma HQ e ela aparece aqui.',
  unread: 'Você já começou todas as HQs da estante.',
  done: 'Nenhuma HQ lida até o fim ainda.',
  fav: 'Nenhuma favorita. Abra os detalhes de uma HQ e toque na estrela.',
  all: 'Nenhuma HQ.',
};
const SORTS = { recent: 'Recentes', title: 'Título', series: 'Série e número', last: 'Lidas por último' };
const OWN_PAGES = ['novidades', 'personagens', 'colecoes', 'favoritas']; // telas próprias, com seta de voltar
const enc = encodeURIComponent;

export default function Library({ route, session }) {
  const [comics, setComics] = useState(null);
  const [covers, setCovers] = useState({});
  const offline = useSaved();
  const online = useOnline();
  const [cut, setCut] = useState(false); // tem rede, mas o servidor não respondeu
  const away = !online || cut;
  const [error, setError] = useState(null);
  const [query, setQuery] = useState(() => sessionStorage.getItem('lib.query') || '');
  const [filter, setFilter] = useState(() => { const f = sessionStorage.getItem('lib.filter'); return FILTERS.some((x) => x.id === f) ? f : 'all'; });
  const [chosen, setChosen] = useState(() => sessionStorage.getItem('lib.publisher')); // só DC ou só Marvel, igual em todas as telas
  useEffect(() => { chosen ? sessionStorage.setItem('lib.publisher', chosen) : sessionStorage.removeItem('lib.publisher'); }, [chosen]);
  const [sort, setSort] = useState(() => localStorage.getItem('lib.sort') || 'recent');
  const [showUpload, setShowUpload] = useState(false);
  const [canAdd, setCanAdd] = useState(false);
  useEffect(() => { canUpload().then(setCanAdd); }, [online]);
  const [sheet, setSheet] = useState(null);
  const [, redraw] = useState(0);
  const showRead = showsRead(route); // fase e série começam na próxima, com as lidas recolhidas
  const [folder, setFolder] = useState(null); // pasta segurada: {name, label, items, open}

  // rotas: /c/<coleção>, /c/<coleção>/<fase>, /series/<série>, /p/<personagem>, /p/<personagem>/<série>,
  // /s/<saga ou série>, /s/<saga>/<fase>, /novidades, /personagens, /colecoes, /favoritas e as abas (TabBar.jsx)
  const parts = route.split('/').filter(Boolean).map(decodeURIComponent);
  const view = parts[0] === 'c' ? (parts.length >= 3 ? 'arc' : 'collection') : parts[0] === 'series' ? 'series' : (parts[0] === 'p' || parts[0] === 's') && parts[1] ? (parts[2] ? 'set' : parts[0] === 'p' ? 'topic' : 'story') : TABS.some((t) => t.id === parts[0]) || OWN_PAGES.includes(parts[0]) ? parts[0] : 'home';
  const inside = view === 'collection' || view === 'arc' || view === 'series' || view === 'topic' || view === 'story' || view === 'set';
  const own = OWN_PAGES.includes(view);
  const colName = view === 'collection' || view === 'arc' ? parts[1] : null;
  const arcName = view === 'arc' ? parts[2] : null;
  const seriesName = view === 'series' ? parts[1] : null;

  const load = useCallback(async () => {
    refreshSaved();
    // primeiro a estante guardada no aparelho, depois a do servidor por cima
    const saved = await localComics().catch(() => null);
    if (saved) {
      setComics(saved);
      coverUrls(saved, { local: true }).then((u) => setCovers((o) => ({ ...u, ...o })));
    }
    try {
      const list = await listComics();
      setComics(list);
      setError(null);
      setCut(false);
      coverUrls(list).then(setCovers).catch(() => {});
    } catch (e) {
      const network = e.offline || /fetch|network|load failed/i.test(e.message || '');
      setCut(network);
      setError(network ? null : e.message);
      setComics((c) => c || []);
    }
  }, []);
  useEffect(() => { load(); }, [load, online]);
  // voltou para o app depois de um tempo: busca as HQs que chegaram por fora (outro aparelho)
  useEffect(() => {
    let left = 0;
    const on = () => {
      if (document.visibilityState === 'hidden') left = Date.now();
      else if (left && Date.now() - left > 60_000) load();
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [load]);
  // servidor sem resposta: tenta de novo ao voltar para o app
  useEffect(() => {
    if (!cut) return;
    const on = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', on);
    const t = setInterval(on, 30_000);
    return () => { document.removeEventListener('visibilitychange', on); clearInterval(t); };
  }, [cut, load]);
  useEffect(() => { sessionStorage.setItem('lib.filter', filter); }, [filter]);
  useEffect(() => { sessionStorage.setItem('lib.query', query); }, [query]);
  useEffect(() => { localStorage.setItem('lib.sort', sort); }, [sort]);
  useEffect(() => { setSheet(null); setFolder(null); }, [route]);
  // cada tela volta ao ponto em que estava (scrollMemory.js); só dá para rolar com a estante carregada
  const loaded = comics !== null;
  useLayoutEffect(() => {
    if (!loaded) return;
    history.scrollRestoration = 'manual';
    window.scrollTo(0, spotFor(route));
    redraw((n) => n + 1); // entrar de novo numa fase recolhe as lidas
    const on = () => keepSpot(route, window.scrollY);
    addEventListener('scroll', on, { passive: true });
    return () => removeEventListener('scroll', on);
  }, [route, loaded]);
  // o título da barra aparece quando o título grande chega nela
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => {
      const h1 = document.querySelector('.art h1');
      setScrolled(!!h1 && h1.getBoundingClientRect().top < document.querySelector('.topbar').offsetHeight);
    };
    on();
    addEventListener('scroll', on, { passive: true });
    return () => removeEventListener('scroll', on);
  }, [route, comics === null]);

  const onChanged = (c, removed) => {
    setComics((list) => removed ? list.filter((x) => x.id !== c.id) : list.map((x) => (x.id === c.id ? c : x)));
    if (removed) setSheet(null); else setSheet((s) => (s ? c : s));
  };

  const all = comics || [];
  const cardProps = (c, extra = {}) => ({ comic: c, cover: covers[c.id], offline: offline.has(c.id), away: away && !offline.has(c.id), onMenu: () => setSheet(all.find((item) => item.id === c.id) || c), ...extra });

  // ---------- coleções e fases ----------
  const collections = useMemo(() => shelfGroups(all), [all]);
  const topics = useMemo(() => topicsOf(all), [all]);
  const stories = useMemo(() => storiesOf(all), [all]);
  const topic = parts[0] === 'p' ? topics.find((t) => t.name === parts[1]) : parts[0] === 's' ? stories.find((s) => s.name === parts[1]) : null;

  // ---------- editora ----------
  const present = useMemo(() => { const has = new Set(all.map(publisherOf)); return PUBLISHERS.filter((p) => has.has(p)); }, [all]);
  const only = present.length > 1 && present.includes(chosen) ? chosen : null;
  const shown = useMemo(() => ({
    stories: only ? stories.filter((s) => s.publisher === only) : stories,
    topics: only ? topics.filter((t) => t.publisher === only) : topics,
    collections: only ? collections.filter((c) => publisherOfAll(c.items) === only) : collections,
  }), [only, stories, topics, collections]);
  const publishers = present.length > 1 && (
    <div className="filters publishers" role="group" aria-label="Editora">
      {[null, ...present].map((p) => <button key={p || 'tudo'} className={only === p ? 'on' : ''} aria-pressed={only === p} onClick={() => setChosen(p)}>{p || 'Tudo'}</button>)}
    </div>
  );

  const arcsOf = (items) => {
    const m = new Map();
    for (const c of items) {
      const k = arcOf(c);
      if (!m.has(k)) m.set(k, { name: k, order: c.arc_order ?? 1e9, items: [] });
      m.get(k).items.push(c);
    }
    return [...m.values()].sort((a, b) => a.order - b.order || naturalCompare(a.name, b.name));
  };

  // ---------- listas planas (filtros e busca) ----------
  const flat = useMemo(() => {
    const q = query.trim();
    let l = all.filter((c) => (!only || publisherOf(c) === only) && (!q || matches(q, c.title, c.series, c.collection, c.arc, universeOf(c))));
    if (filter === 'reading') l = l.filter((c) => c.current_page > 0 && !c.finished);
    else if (filter === 'unread') l = l.filter((c) => !c.current_page && !c.finished);
    else if (filter === 'done') l = l.filter((c) => c.finished);
    else if (filter === 'fav') l = l.filter((c) => c.favorite);
    const by = {
      recent: (a, b) => b.created_at.localeCompare(a.created_at),
      title: (a, b) => naturalCompare(a.title, b.title),
      series: (a, b) => naturalCompare(a.series || a.title, b.series || b.title) || naturalCompare(a.issue || '', b.issue || ''),
      last: (a, b) => (b.last_read_at || '').localeCompare(a.last_read_at || ''),
    }[sort];
    return [...l].sort(by);
  }, [all, only, query, filter, sort]);

  // HQs da pasta aberta
  const insideItems = !inside ? [] : view === 'series' ? seriesItems(all, seriesName)
    : view === 'topic' || view === 'story' ? topic?.items || []
    : view === 'set' ? topic?.sets.find((s) => s.name === parts[2])?.items || []
    : (collections.find((c) => c.name === colName)?.items || []).filter((c) => view === 'collection' || arcOf(c) === arcName);

  // ---------- cabeçalho ----------
  const back = parentOf(route) || (view === 'arc' ? '/c/' + enc(colName) : view === 'series' ? '/busca' : view === 'set' ? '/' + parts[0] + '/' + enc(parts[1]) : view === 'story' ? (topic?.saga ? '/sagas' : '/busca') : view === 'favoritas' ? '/busca' : '/');
  // a aba acesa é a da tela de onde se entrou
  const first = rootOf(route).split('/')[1];
  const root = first === 's' ? (topic?.saga ? 'sagas' : 'busca') : first === 'favoritas' ? 'busca' : first; // "s": link direto
  const heading = view === 'arc' ? arcName : view === 'collection' ? colName : view === 'series' ? seriesName : view === 'topic' || view === 'story' ? parts[1] : view === 'set' ? parts[2] : null;

  const header = (
    <header className={'topbar' + (inside && !scrolled ? ' clear' : '')}>
      {inside || own
        ? <button className="icon-btn" onClick={() => go(back)} aria-label="Voltar"><IconBack /></button>
        : <button className="brand" onClick={() => go('/')} aria-label="HQverso, ir para o início"><img src="logo.svg" alt="" /></button>}
      {inside && <span className="topbar-title" aria-hidden="true">{heading}</span>}
      <TabBar active={view === 'series' ? 'busca' : inside || own ? (TABS.some((t) => t.id === root) ? root : view === 'favoritas' ? 'busca' : 'home') : view} />
      <div className="spacer" />
      {!inside && canAdd && <button className="icon-btn solid" onClick={() => setShowUpload(true)} aria-label="Adicionar HQs"><IconPlus /></button>}
      {!inside && <button className="icon-btn" onClick={() => go('/settings')} aria-label="Configurações"><IconGear /></button>}
    </header>
  );
  const grid = (items, extra) => <div className="grid">{items.map((c, i) => <ComicCard key={c.id} {...cardProps(c, extra?.(i))} />)}</div>;
  const readButton = (next, items) => next && (
    <button className="btn primary" onClick={() => go('/read/' + next.id)}>
      {next.current_page > 0 ? 'Continuar' : items.some((c) => c.finished) ? 'Ler a próxima' : 'Começar a ler'}
    </button>
  );
  const page = (title, content) => <div className="page"><h1>{title}</h1>{content}</div>;
  const empty = (title, text) => <div className="empty"><h2>{title}</h2><p>{text}</p></div>;

  let body;
  if (comics === null) {
    body = <div className="grid">{Array.from({ length: 9 }, (_, i) => <div key={i} className="card skeleton"><div className="cover" /></div>)}</div>;
  } else if (comics.length === 0 && away) {
    body = (
      <div className="empty">
        <IconBook size={56} />
        <h2>Sem internet</h2>
        <p className="muted">Conecte-se uma vez para carregar a estante. Depois ela abre sem internet, com as HQs que você baixar.</p>
      </div>
    );
  } else if (comics.length === 0) {
    body = (
      <div className="empty">
        <IconBook size={56} />
        <h2>Sua estante está vazia</h2>
        <p className="muted">{canAdd ? 'Adicione HQs em CBZ, CBR, CB7, CBT ou PDF. A capa e as páginas são lidas automaticamente.' : 'As HQs aparecem aqui quando o administrador as adicionar.'}</p>
        {canAdd && <button className="btn primary" onClick={() => setShowUpload(true)}><IconPlus size={18} /> Adicionar HQs</button>}
      </div>
    );
  } else if (inside && !insideItems.length) {
    body = <div className="page">{empty('Nada por aqui', 'Estas HQs mudaram de lugar ou saíram da estante.')}</div>;
  } else if (view === 'collection' && colName === ULTIMATE) {
    const groups = arcsOf(insideItems);
    const modern = groups.filter(a => a.name.startsWith('6160 · '));
    const classic = groups.filter(a => !modern.includes(a));
    const books = modern.length ? modern.flatMap(a => a.items) : insideItems;
    const resume = books.filter(c => c.last_read_at && !c.finished)
      .sort((a,b) => b.last_read_at.localeCompare(a.last_read_at))[0];
    const next = resume || books.find(c => !c.finished) || books[0];
    const section = (title, arcs) => arcs.length > 0 && (
      <section className="shelf">
        <div className="shelf-head"><h2>{title}</h2></div>
        <div className="grid stacks-grid">
          {arcs.map(a => {
            const open = '/c/' + enc(ULTIMATE) + '/' + enc(a.name);
            const name = a.name.replace(/^6160 · /, '');
            return <Stack key={a.name} name={name} items={a.items} covers={covers}
              onOpen={() => go(open)} onHold={() => setFolder({name, items:a.items, label:'a série inteira', open})} />;
          })}
        </div>
      </section>
    );
    body = <>
      <Backdrop cover={covers[next.id]} />
      <div className="art">
        <span style={{fontWeight:800,letterSpacing:'0.18em',fontSize:12,color:'#ffcf60'}}>
          MARVEL　 /　 {modern.length ? 'TERRA-6160' : 'CLÁSSICOS'}
        </span>
        <h1 style={{lineHeight:0.96,letterSpacing:'-.04em',fontStyle:'italic',textTransform:'uppercase'}}>
          Universo<br/><span style={{color:'#ffcf60'}}>Ultimate</span>
        </h1>
        {modern.length > 0 && <p style={{maxWidth:440,lineHeight:1.45}}>O Criador mudou a história. E se Peter Parker só ganhasse seus poderes depois de adulto?</p>}
        <ReadCount items={books} />
        <p className="art-next">{next.title}</p>
        <button className="btn primary" onClick={() => go('/read/' + next.id)}>
          {resume ? 'Continuar lendo' : books.every(c => c.finished) ? 'Reler' : next === books[0] ? 'Começar a ler' : 'Ler a próxima'}
        </button>
      </div>
      {section('Novo Universo Ultimate', modern)}
      {section('Clássicos e outras histórias', classic)}
    </>;
  } else if (inside) {
    const items = insideItems;
    // no personagem, vale a HQ que já está em andamento; nas outras listas, a ordem de leitura
    const reading = view === 'topic' && items.filter((c) => c.last_read_at && !c.finished).sort((a, b) => b.last_read_at.localeCompare(a.last_read_at))[0];
    const next = reading || items.find((c) => !c.finished);
    // uma fase só: mostra as HQs direto
    const inner = view === 'collection' ? arcsOf(items) : view === 'topic' || view === 'story' ? topic?.sets || [] : [];
    const stacks = inner.length > 1 ? inner : null;
    const ordered = view === 'arc' || (!stacks && view === 'collection') || (parts[0] === 's' && !stacks && (topic?.saga || view === 'set'));
    const before = stacks ? 0 : items.indexOf(next); // lidas antes da próxima
    const skip = before >= 3 && !showRead ? before : 0;
    body = (
      <>
        <Backdrop cover={covers[(next || items[0])?.id]} />
        <ArtHeader title={heading} place={view === 'arc' ? colName : view === 'set' ? parts[1] : null}>
          <ReadCount items={items} />
          {next && <p className="art-next">{next.current_page > 0 ? 'Você parou em' : 'A próxima é'} <b>{next.title}</b></p>}
          {readButton(next, items)}
        </ArtHeader>
        {items.length > 1 && <div className="dl-page"><DownloadRow label={{ collection: 'a coleção inteira', arc: 'a fase inteira', series: 'a série inteira', topic: 'a lista inteira', story: topic?.saga ? 'a saga inteira' : 'a série inteira', set: parts[0] === 's' ? 'a fase inteira' : 'a série inteira' }[view]} items={items} /></div>}
        <section className="shelf">
          <div className="shelf-head">
            <h2>{stacks ? (view === 'topic' ? 'Séries e sagas' : 'Fases') : ordered ? 'Na ordem de leitura' : 'Edições'}</h2>
            {before >= 3 && <button className="more" aria-expanded={showRead} onClick={() => { setShowsRead(route, !showRead); redraw((n) => n + 1); }}>{showRead ? 'Esconder lidas' : `Ver ${before} lidas`}</button>}
          </div>
          {stacks ? (
            <div className="grid stacks-grid">
              {stacks.map((a, i) => {
                const open = '/' + parts[0] + '/' + enc(parts[1]) + '/' + enc(a.name);
                return <Stack key={a.name} position={view === 'topic' ? undefined : i + 1} name={a.name} items={a.items} covers={covers} onOpen={() => go(open)}
                  onHold={() => setFolder({ name: a.name, label: view === 'topic' ? 'a série inteira' : 'a fase inteira', items: a.items, open })} />;
              })}
            </div>
          ) : grid(items.slice(skip), ordered ? (i) => ({ position: skip + i + 1 }) : undefined)}
        </section>
      </>
    );
  } else if (view === 'busca') {
    const q = query.trim();
    const has = (name) => matches(q, name);
    const mine = shown.stories.filter((s) => !s.extra);
    // por série: a lista inteira; com busca, o que tem o nome procurado, e embaixo as HQs
    const people = q ? shown.topics.filter((t) => has(t.name)) : [];
    const found = filter !== 'all' ? [] : q ? shown.stories.filter((s) => has(s.name)) : mine;
    const stack = (s) => {
      const open = storyPath(s);
      return <Stack key={s.name} name={s.name} items={s.items} covers={covers} onOpen={() => go(open)}
        onHold={() => setFolder({ name: s.name, label: s.saga ? 'a saga inteira' : 'a série inteira', items: s.items, open })} />;
    };
    const plural = (n, one, many) => `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`;
    body = page('Todas as HQs', (
      <>
        <label className="search">
          <IconSearch size={20} />
          <input type="search" enterKeyHint="search" placeholder="Saga, personagem ou título" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {publishers}
        <div className="list-head">
          <select className="sort" aria-label="Mostrar" value={filter} onChange={(e) => setFilter(e.target.value)}>
            {FILTERS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
          {filter === 'all' && !q
            ? <span>{plural(mine.length, 'série', 'séries')}, {plural(flat.length, 'HQ', 'HQs')}</span>
            : (
              <select className="sort" aria-label="Ordenar por" value={sort} onChange={(e) => setSort(e.target.value)}>
                {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            )}
        </div>
        {filter === 'all' && !q ? <div className="grid all-stories">{found.map(stack)}</div> : (
          <>
            {filter === 'all' && people.length > 0 && (
              <Shelf title="Personagens e equipes" className="posters open">
                {people.map((t) => {
                  const open = '/p/' + enc(t.name);
                  return <Poster key={t.name} name={t.name} items={t.items} cover={covers[(t.items.find((c) => !c.finished) || t.items[0]).id]} onOpen={() => go(open)}
                    onHold={() => setFolder({ name: t.name, label: 'a lista inteira', items: t.items, open })} />;
                })}
              </Shelf>
            )}
            {found.length > 0 && <section className="shelf"><div className="shelf-head"><h2>Sagas e séries</h2></div><div className="grid stacks-grid">{found.map(stack)}</div></section>}
            {flat.length ? (
              <section className="shelf"><div className="shelf-head"><h2>{plural(flat.length, 'HQ', 'HQs')}</h2></div>{grid(flat, () => ({ showPlace: true }))}</section>
            ) : <p className="muted">{q ? `Nenhuma HQ com "${q}" no título, série ou coleção.` : EMPTY[filter]}</p>}
          </>
        )}
      </>
    ));
  } else if (view === 'sagas') {
    body = <SagasPage stories={shown.stories} filter={publishers} covers={covers} onHold={setFolder} />;
  } else if (view === 'novidades') {
    body = <NewsPage stories={shown.stories} filter={publishers} covers={covers} onHold={setFolder} />;
  } else if (view === 'personagens') {
    body = <FoldersPage title="Personagens e equipes" groups={shown.topics} path="/p/" label="a lista inteira" filter={publishers} covers={covers} onHold={setFolder} />;
  } else if (view === 'colecoes') {
    body = <FoldersPage title="Coleções" groups={shown.collections} path="/c/" label="a coleção inteira" filter={publishers} covers={covers} onHold={setFolder} />;
  } else if (view === 'historico') {
    const days = byDay(all);
    body = page('Histórico', days.length ? days.map((d) => (
      <section key={d.name} className="day">
        <h2>{d.name}</h2>
        {d.items.map((c) => <HistoryRow key={c.id} comic={c} cover={covers[c.id]} onOpen={() => setSheet(c)} />)}
      </section>
    )) : empty('Nada lido ainda', 'As HQs que você abrir ficam aqui, da mais recente para a mais antiga.'));
  } else if (view === 'baixadas') {
    const items = all.filter((c) => offline.has(c.id)).sort((a, b) => naturalCompare(a.title, b.title));
    body = page('Baixadas', items.length ? (
      <>
        <div className="dl-list"><DownloadRow label={items.length === 1 ? 'a HQ' : `${items.length} HQs`} items={items} /></div>
        {grid(items)}
      </>
    ) : empty('Nenhuma HQ neste aparelho', 'Abra uma HQ, fase ou coleção e toque em baixar para ler sem internet.'));
  } else if (view === 'favoritas') {
    const items = all.filter((c) => c.favorite).sort((a, b) => naturalCompare(a.title, b.title));
    body = page('Favoritas', items.length ? grid(items, () => ({ showPlace: true })) : empty('Nenhuma favorita', 'Abra os detalhes de uma HQ e toque na estrela.'));
  } else {
    body = <Home all={all} only={only} filter={publishers} {...shown} covers={covers} cardProps={cardProps} onMenu={setSheet} onHold={setFolder} />;
  }

  return (
    <main className={'library view-' + view}>
      {header}
      {error && <div className="banner err">Não consegui atualizar a estante: {error}</div>}
      {away && all.length > 0 && <div className="banner info">Você está sem internet. {offline.size ? 'As HQs baixadas abrem normalmente.' : 'Nenhuma HQ foi baixada neste aparelho.'}</div>}
      {body}
      {showUpload && <UploadSheet onClose={() => setShowUpload(false)} onUploaded={(c) => { setComics((l) => [c, ...(l || [])]); coverUrls([c]).then((u) => setCovers((o) => ({ ...o, ...u }))); }} />}
      {sheet && <ComicSheet comic={sheet} all={all} covers={covers} cardProps={cardProps} away={away && !offline.has(sheet.id)} onClose={() => setSheet(null)} onChanged={onChanged} />}
      {folder && <FolderSheet folder={folder} covers={covers} onClose={() => setFolder(null)} />}
      {IS_COPY && session?.user?.id && view === 'home' && all.length > 0 && <Chat key={session.user.id} userId={session.user.id} stories={stories} covers={covers} online={!away} />}
      <DownloadBar comics={all} />
    </main>
  );
}

function HistoryRow({ comic, cover, onOpen }) {
  const place = comicPlace(comic);
  return (
    <div className="history">
      <button className="history-open" onClick={onOpen}>
        <span className="cover"><Cover src={cover} lazy /></span>
        <span className="card-text">
          <span className="card-title">{comic.title}</span>
          {place && <span className="card-sub">{place}</span>}
          <span className="card-sub">{comic.finished ? 'Lida' : `Página ${comic.current_page + 1} de ${comic.page_count || '?'}`}</span>
        </span>
      </button>
      {!comic.finished && <button className="btn small" onClick={() => go('/read/' + comic.id)}>Continuar</button>}
    </div>
  );
}
