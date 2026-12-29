import { useEffect, useRef, useState } from 'react';
import { updateComic, deleteComic, downloadComic, canEdit } from '../lib/library.js';
import { getCachedFile } from '../lib/cache.js';
import { saveFile } from '../lib/saveFile.js';
import { formatBytes } from '../lib/meta.js';
import { groupsOf } from '../lib/groups.js';
import { comicPlace } from '../lib/order.js';
import { DownloadRow } from './Downloads.jsx';
import ComicCard from './ComicCard.jsx';
import { ArtHeader, Shelf } from './Shelf.jsx';
import { go } from '../App.jsx';
import { IconClose, IconStar, IconTrash, IconCheck, IconDownload, IconRefresh, IconEdit } from './icons.jsx';

export default function ComicSheet({ comic, all = [], covers = {}, cardProps, away, onClose, onChanged }) {
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState({ title: comic.title, series: comic.series || '', issue: comic.issue || '', year: comic.year || '', collection: comic.collection || '', arc: comic.arc || '', reading_order: comic.reading_order ?? '' });
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState(null);
  const [owner, setOwner] = useState(false);
  const [original, setOriginal] = useState(null); // baixa num toque e salva em outro: o iPhone exige um toque recente
  useEffect(() => { canEdit(comic).then(setOwner); }, [comic]);

  const run = async (label, fn) => {
    setBusy(label); setErr(null);
    try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(null); }
  };
  const groups = groupsOf(comic, all);
  const near = cardProps && groups[0]; // a fase; sem ela, a série
  // a fileira começa na HQ aberta
  const body = useRef(null);
  useEffect(() => {
    const el = body.current?.querySelector('.current');
    if (el) el.parentElement.scrollLeft = el.offsetLeft - 60;
  }, []);
  const patch = (p) => run('save', async () => onChanged(await updateComic(comic.id, p, comic)));

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet comic-sheet" role="dialog" aria-label={comic.title} ref={body} onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn sheet-close" onClick={onClose} aria-label="Fechar"><IconClose /></button>
        <ArtHeader cover={covers[comic.id]} title={comic.title} place={comicPlace(comic)}>
          <ul className="facts">
            <li>{comic.page_count || '?'} páginas</li>
            {comic.year && <li>{comic.year}</li>}
            <li>{formatBytes(comic.file_size)}</li>
            {(comic.finished || comic.current_page > 0) && <li className="on">{comic.finished ? 'Lida' : `Parou na página ${comic.current_page + 1}`}</li>}
          </ul>
          <div className="art-actions">
            <button className="btn primary" disabled={away} onClick={() => go('/read/' + comic.id)}>{comic.current_page > 0 && !comic.finished ? 'Continuar' : 'Ler agora'}</button>
            <button className={'icon-btn boxed' + (comic.favorite ? ' active' : '')} aria-pressed={!!comic.favorite} aria-label="Favorita" onClick={() => patch({ favorite: !comic.favorite })}><IconStar filled={comic.favorite} /></button>
            <button className={'icon-btn boxed' + (comic.finished ? ' active' : '')} aria-pressed={!!comic.finished} aria-label="Marcar como lida" onClick={() => patch(comic.finished ? { finished: false } : { finished: true, current_page: Math.max(0, (comic.page_count || 1) - 1) })}><IconCheck /></button>
          </div>
          {away && <p className="muted small">Esta HQ não foi baixada. Conecte-se à internet para ler.</p>}
        </ArtHeader>

        {edit ? (
          <form className="edit-form" onSubmit={(e) => { e.preventDefault(); patch({ title: form.title.trim() || comic.title, series: form.series.trim() || null, issue: form.issue.trim() || null, year: form.year ? Number(form.year) : null, collection: form.collection.trim() || null, arc: form.arc.trim() || null, reading_order: form.reading_order === '' ? null : Number(form.reading_order) }).then(() => setEdit(false)); }}>
            <label>Título<input className="field" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
            <div className="row2">
              <label>Série<input className="field" value={form.series} onChange={(e) => setForm({ ...form, series: e.target.value })} /></label>
              <label>Número<input className="field" value={form.issue} onChange={(e) => setForm({ ...form, issue: e.target.value })} /></label>
              <label>Ano<input className="field" inputMode="numeric" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></label>
            </div>
            <label>Coleção (pasta)<input className="field" placeholder="ex.: Guerras Secretas" value={form.collection} onChange={(e) => setForm({ ...form, collection: e.target.value })} /></label>
            <div className="row2">
              <label>Fase (subpasta)<input className="field" value={form.arc} onChange={(e) => setForm({ ...form, arc: e.target.value })} /></label>
              <label>Ordem<input className="field" inputMode="numeric" value={form.reading_order} onChange={(e) => setForm({ ...form, reading_order: e.target.value.replace(/\D/g, '') })} /></label>
              <span />
            </div>
            <div className="row-btns">
              <button type="button" className="btn" onClick={() => setEdit(false)}>Cancelar</button>
              <button className="btn primary" disabled={!!busy}>Salvar</button>
            </div>
          </form>
        ) : (
          <>
            {near && (
              <Shelf title={near.name}>
                {near.items.map((c) => (
                  <div key={c.id} className={'near' + (c.id === comic.id ? ' current' : '')}><ComicCard {...cardProps(c)} caption /></div>
                ))}
              </Shelf>
            )}
            <div className="dl-list">
              <DownloadRow items={[comic]} />
              {groups.map((g) => <DownloadRow key={g.kind} label={`a ${g.kind} inteira`} name={g.name} items={g.items} />)}
            </div>
            <div className="act-list">
              {(comic.finished || comic.current_page > 0 || comic.last_read_at) && <button className="act" onClick={() => patch({ current_page: 0, finished: false, last_read_at: null })}><IconRefresh />Recomeçar do início</button>}
              {owner && <button className="act" onClick={() => setEdit(true)}><IconEdit />Editar dados</button>}
              {owner && (original
                ? <button className="act" onClick={() => run('save-file', () => saveFile(original, `${comic.title}.${comic.file_path.split('.').pop()}`))}><IconDownload />Salvar arquivo</button>
                : <button className="act" onClick={() => run('get-file', async () => { setOriginal((await getCachedFile(comic.id)) || (await downloadComic(comic))); })}><IconDownload />{busy === 'get-file' ? 'Baixando…' : `Pegar arquivo original (${comic.format.toUpperCase()})`}</button>)}
              {owner && <button className="act danger" onClick={() => { if (confirm(`Excluir "${comic.title}"? A HQ sai da estante e o arquivo é apagado da nuvem. Não dá para desfazer.`)) run('del', async () => { await deleteComic(comic); onChanged(comic, true); }); }}><IconTrash />Excluir</button>}
            </div>
          </>
        )}
        {err && <p className="err">{err}</p>}
      </div>
    </div>
  );
}
