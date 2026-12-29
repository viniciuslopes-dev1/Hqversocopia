import { useRef, useState } from 'react';
import { go } from '../App.jsx';
import { comicPlace } from '../lib/order.js';
import { pagePct } from './ComicCard.jsx';
import Cover from './Cover.jsx';

// Destaques do início: a HQ em andamento e a próxima de cada coleção
export default function Hero({ slides, covers, onMenu }) {
  const track = useRef(null);
  const [at, setAt] = useState(0);
  const show = (i) => track.current.scrollTo({ left: i * track.current.clientWidth, behavior: 'smooth' });
  return (
    <section className="hero" aria-label="Destaques">
      <div className="hero-frame">
        <div className="hero-track" ref={track} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
          {slides.map((s, i) => (s.kind === 'resume'
            ? <Resume key="resume" comic={s.comic} cover={covers[s.comic.id]} onMenu={() => onMenu(s.comic)} hidden={i !== at} />
            : <Next key={s.name} {...s} cover={covers[s.comic.id]} hidden={i !== at} />))}
        </div>
      </div>
      {slides.length > 1 && (
        <div className="hero-dots">
          {slides.map((s, i) => <button key={i} className={i === at ? 'on' : ''} aria-label={`Destaque ${i + 1} de ${slides.length}`} aria-current={i === at} onClick={() => show(i)} />)}
        </div>
      )}
    </section>
  );
}

function Resume({ comic, cover, onMenu, hidden }) {
  const place = comicPlace(comic);
  return (
    <article className="slide resume" inert={hidden}>
      <div className="slide-text">
        <span className="balloon">Continue lendo</span>
        <h2>{comic.title}</h2>
        {place && <p>{place}</p>}
        <div className="slide-page"><div className="bar"><i style={{ width: pagePct(comic) + '%' }} /></div>Página {comic.current_page + 1} de {comic.page_count || '?'}</div>
        <button className="btn primary" onClick={() => go('/read/' + comic.id)}>Continuar</button>
      </div>
      <button className="slide-cover" onClick={onMenu} aria-label={`Detalhes de ${comic.title}`}><Cover src={cover} title={comic.title} /></button>
    </article>
  );
}

function Next({ name, comic, read, cover, hidden }) {
  return (
    <article className="slide" inert={hidden}>
      <div className="slide-art"><Cover src={cover} /></div>
      <div className="slide-text">
        <span className="balloon">{read ? 'Próxima da coleção' : 'Comece por aqui'}</span>
        <h2>{name}</h2>
        <p>{comic.title}</p>
        <div className="slide-btns">
          <button className="btn primary" onClick={() => go('/read/' + comic.id)}>{read ? 'Ler a próxima' : 'Começar a ler'}</button>
          <button className="btn" onClick={() => go('/c/' + encodeURIComponent(name))}>Ver coleção</button>
        </div>
      </div>
    </article>
  );
}
